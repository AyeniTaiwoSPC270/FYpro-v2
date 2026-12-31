import { supabaseAdmin } from './supabase-admin.js';
import { redis }         from './rate-limit.js';
import { guardedCheck } from './failure-policy.js';
import { sendTelegramAlertOnce } from './telegram.js';

// Per-model pricing (USD per token). Unknown or omitted models fall back to
// Sonnet rates — over-estimating spend is safe: a typo'd model ID can tighten
// the daily caps but never loosen them.
const MODEL_PRICING = {
  'claude-sonnet-4-6':         { in: 3 / 1_000_000, out: 15 / 1_000_000 },
  'claude-haiku-4-5-20251001': { in: 1 / 1_000_000, out: 5  / 1_000_000 },
  // Prompts over 100K tokens (long PDFs) are billed on a higher rate card.
  'claude-haiku-5-5': {
    in: 0.10 / 1_000_000, out: 0.50 / 1_000_000,
    longPrompt: { over: 100_000, in: 0.50 / 1_000_000, out: 2.50 / 1_000_000 },
  },
};
const DEFAULT_PRICING = MODEL_PRICING['claude-sonnet-4-6'];

export function pricingFor(model) {
  return MODEL_PRICING[model] || DEFAULT_PRICING;
}

// ── Per-user daily spend ceilings (USD) ────────────────────────────────────
// The global DAILY_CAP_USD protects the whole budget, but on its own a single
// free-tier abuser can drain it and deny service to PAYING users. These per-user
// ceilings cap how much any one account can spend per UTC day. Free users are
// held low (abuse defence); paid users get headroom well above legitimate usage
// (a full workflow + defense day runs ~$1–2).
const FREE_USER_DAILY_CAP_USD = 0.75;
const PAID_USER_DAILY_CAP_USD = 4;
// Free students share this much of the day's budget. The rest is kept for paying students, so a crowd of
// free accounts can't shut them out.
const FREE_SHARE_OF_DAY = 0.7;
const FREE_SHARE_USED = 'Free use is full for today. It opens again at 1am, Nigerian time. Students on a plan can carry on.';
// TTL comfortably past UTC midnight so the per-user counter self-expires; the key
// is date-stamped so a new day always starts from zero regardless of TTL timing.
const USER_COST_TTL_SECONDS   = 60 * 60 * 36; // 36h

function todayDate() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD UTC
}

function userCostKey(userId) {
  return `cost:user:${userId}:${todayDate()}`;
}

/** Estimated USD cost of one Anthropic call from its token usage and model. */
export function estimateCallCostUsd(tokensIn, tokensOut, model) {
  const base = pricingFor(model);
  const p = base.longPrompt && (tokensIn || 0) > base.longPrompt.over ? base.longPrompt : base;
  return (tokensIn || 0) * p.in + (tokensOut || 0) * p.out;
}

/**
 * Records token usage and estimated USD cost for a single Anthropic API call.
 * Must be awaited before sending the response — Vercel terminates the function after the response is sent.
 * Never throws; falls back from the atomic RPC to a direct table write if the RPC privilege is missing.
 * @param {number} tokensIn  - Input (prompt) token count from data.usage.input_tokens
 * @param {number} tokensOut - Output (completion) token count from data.usage.output_tokens
 * @param {string} model     - Model ID used for the call (e.g. 'claude-sonnet-4-6')
 * @returns {Promise<void>}
 */
export async function trackUsage(tokensIn, tokensOut, model) {
  const cost = estimateCallCostUsd(tokensIn, tokensOut, model);

  // ── Primary: RPC (atomic UPSERT inside the function) ──────────────────
  const { error: rpcError } = await supabaseAdmin.rpc('increment_daily_usage', {
    p_tokens_in:  tokensIn  || 0,
    p_tokens_out: tokensOut || 0,
    p_cost_usd:   cost,
    p_requests:   1,
  });

  if (!rpcError) return; // success — done

  // ── Fallback: direct table write ───────────────────────────────────────
  // The RPC failed (most likely a missing EXECUTE grant on service_role after
  // the security audit). Log loudly so it appears in Vercel function logs,
  // then fall back to a direct read-modify-write on daily_usage.
  // This is not atomic — concurrent requests may lose increments — but is
  // far better than silently dropping all usage data.
  console.error('[usage-tracker] RPC increment_daily_usage failed — falling back to direct write. Error:', rpcError.message, rpcError.code);

  try {
    const today = todayDate();
    const { data: existing, error: selectErr } = await supabaseAdmin
      .from('daily_usage')
      .select('total_tokens_in, total_tokens_out, total_cost_usd, request_count')
      .eq('date', today)
      .maybeSingle();

    if (selectErr) throw selectErr;

    if (existing) {
      const { error: updateErr } = await supabaseAdmin
        .from('daily_usage')
        .update({
          total_tokens_in:  (existing.total_tokens_in  || 0) + (tokensIn  || 0),
          total_tokens_out: (existing.total_tokens_out || 0) + (tokensOut || 0),
          total_cost_usd:   (parseFloat(existing.total_cost_usd) || 0) + cost,
          request_count:    (existing.request_count    || 0) + 1,
          updated_at:       new Date().toISOString(),
        })
        .eq('date', today);
      if (updateErr) throw updateErr;
    } else {
      const { error: insertErr } = await supabaseAdmin
        .from('daily_usage')
        .insert({
          date:             today,
          total_tokens_in:  tokensIn  || 0,
          total_tokens_out: tokensOut || 0,
          total_cost_usd:   cost,
          request_count:    1,
        });
      if (insertErr) throw insertErr;
    }
  } catch (fallbackErr) {
    console.error('[usage-tracker] fallback direct write also failed:', fallbackErr.message);
  }
}

/**
 * Checks whether today's cumulative Claude spend is still under DAILY_CAP_USD.
 * Fails CLOSED (returns allowed: false) if the DB is unreachable — an infra
 * outage must never uncap spend. The trip is recorded via guardedCheck
 * (system_logs counter + deduplicated Sentry + Telegram alert).
 * @returns {Promise<{ allowed: boolean, spent: number, cap: number }>}
 */
export async function checkDailyCap() {
  const cap = parseFloat(process.env.DAILY_CAP_USD || '10');
  return guardedCheck(
    async () => {
      const { data, error } = await supabaseAdmin
        .from('daily_usage')
        .select('total_cost_usd')
        .eq('date', todayDate())
        .maybeSingle();

      if (error) throw error;
      if (!data) return { allowed: true, spent: 0, cap };

      const spent = parseFloat(data.total_cost_usd) || 0;
      return { allowed: spent < cap, spent, cap };
    },
    {
      policy:       'closed',
      name:         'checkDailyCap',
      openResult:   { allowed: true,  spent: 0, cap },
      closedResult: { allowed: false, spent: 0, cap },
    }
  );
}

/**
 * Adds one call's estimated USD cost to the caller's per-user daily Redis counter.
 * Shared across every Claude endpoint so the per-user cap reflects total spend,
 * not per-feature spend. Fire-and-forget safe: never throws; no-op without a userId.
 * Must be awaited before sending the response (Vercel freezes the function after).
 * @param {string} userId    - Verified Supabase user id
 * @param {number} tokensIn  - Input token count from data.usage.input_tokens
 * @param {number} tokensOut - Output token count from data.usage.output_tokens
 * @param {string} [model]   - Model ID used for the call; omitted → Sonnet rates
 * @returns {Promise<void>}
 */
export async function trackUserUsage(userId, tokensIn, tokensOut, model) {
  if (!userId) return;
  try {
    const key = userCostKey(userId);
    await redis.incrbyfloat(key, estimateCallCostUsd(tokensIn, tokensOut, model));
    // Refresh TTL on every write so an active user's key always outlives the day.
    await redis.expire(key, USER_COST_TTL_SECONDS);
  } catch (err) {
    console.error('[usage-tracker] trackUserUsage failed (non-fatal):', err.message);
  }
}

/**
 * Checks whether a single user is still under their per-user daily spend ceiling.
 * Free and paid users get different ceilings. Fails CLOSED (allowed: false) on
 * any Redis error — an infra outage must never uncap spend, matching checkDailyCap.
 * The trip is recorded via guardedCheck (system_logs counter + deduplicated
 * Sentry + Telegram alert).
 * @param {string}  userId - Verified Supabase user id
 * @param {boolean} isPaid - true if the user holds any paid entitlement
 * @param {{ spent?: number, cap?: number }} [day] - what checkDailyCap() gave. With it, a free student is also
 *   stopped once free students have used their share of the day, and `message` says so.
 * @returns {Promise<{ allowed: boolean, spent: number, cap: number, isPaid: boolean, message?: string }>}
 */
export async function checkUserCap(userId, isPaid, day) {
  if (!isPaid && day?.spent >= day?.cap * FREE_SHARE_OF_DAY) {
    await sendTelegramAlertOnce(`🔶 Free students are paused for today: $${day.spent.toFixed(2)} of $${day.cap.toFixed(2)} is used. Paying students can carry on.`, `tg:spend:free:${todayDate()}`);
    return { allowed: false, spent: day.spent, cap: day.cap, isPaid: false, message: FREE_SHARE_USED };
  }
  const cap = isPaid ? PAID_USER_DAILY_CAP_USD : FREE_USER_DAILY_CAP_USD;
  if (!userId) return { allowed: true, spent: 0, cap, isPaid: !!isPaid };

  return guardedCheck(
    async () => {
      const raw   = await redis.get(userCostKey(userId));
      const spent = parseFloat(raw) || 0;
      return { allowed: spent < cap, spent, cap, isPaid: !!isPaid };
    },
    {
      policy:       'closed',
      name:         'checkUserCap',
      openResult:   { allowed: true,  spent: 0, cap, isPaid: !!isPaid },
      closedResult: { allowed: false, spent: 0, cap, isPaid: !!isPaid },
    }
  );
}
