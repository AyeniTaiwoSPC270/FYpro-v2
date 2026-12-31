// FYPro — AI proxy
// ?action=defense → Defense Simulator (JWT + defense_pack required, no cache)
// ?action=workspace → the editor's AI Supervisor and section drafts (see _lib/workspace-ai.js)
// default         → General Claude proxy (cached, no auth required)

import { CLAUDE_MODEL, REFUSAL_MESSAGE, isRefusal } from './_lib/claude-model.js';
import { rateLimitCheck, extractUserId, redis, freeRunKey, leftToday } from './_lib/rate-limit.js';
import { checkDailyCap, checkUserCap } from './_lib/usage-tracker.js';
import { allowVoice } from './_lib/voice.js';
import { getCached, setCached, buildCacheKey } from './_lib/cache.js';
import { supabaseAdmin }  from './_lib/supabase-admin.js';
import { writeSystemLog } from './_lib/system-log.js';
import { setCorsHeaders }  from './_lib/cors.js';
import { escapeTgHtml, sendTelegramAlert, sendTelegramAlertOnce } from './_lib/telegram.js';
import { isAllowedGeneralStep, getGeneralSystemPrompt, getDefenseSystemPrompt } from './_lib/ai-prompts.js';
import { callAnthropic } from './_lib/anthropic-proxy.js';
import { logAiCall } from './_lib/ai-cost-log.js';
import { generateTraceId, traceLog } from './_lib/trace.js';
import { Sentry }                   from './_lib/sentry-server.js';
import { validate, AiMessagesSchema, DefencePanelSchema } from './_lib/validate.js';
import { reserveRun, syncRunCount } from './_lib/run-reservation.js';
import { answersIn, panelMessages, sealFits, sealTalk } from './_lib/defence-talk.js';
import { ANSWERS_FOR_A_SCORE, countWords, MAX_ANSWER_WORDS, nextQuestion, QUESTIONS_PER_DEFENCE } from './_lib/defence-rules.js';
import { DAILY_LIMITS, DEFENCES_A_DAY, FREE_STEP_LIMITS as SERVER_FREE_LIMITS } from './_lib/free-limits.js';
import { extractModelJson } from './_lib/parse-model-json.js';
import { logServerGenerationFailure } from './_lib/generation-failure.js';
import { handleWorkspace } from './_lib/workspace-ai.js';

export const config = { maxDuration: 100 };

const MAX_TOKENS_LIMIT = 4096;

const TTL_BY_STEP = {
  'topic-validator':     86400,
  'chapter-architect':   86400,
  'methodology-advisor': 43200,
};

// User-facing copy for the per-user daily spend ceiling (checkUserCap).
// Free users are nudged to upgrade; paid users are told it resets at 1am in Nigeria, which is midnight UTC.
function userCapMessage(isPaid) {
  return isPaid
    ? "You've reached today's usage limit. It resets at 1am, Nigerian time."
    : "You've reached today's free usage limit. Upgrade for more, or try again after 1am, Nigerian time.";
}

/**
 * General Claude proxy for all six workflow steps (topic-validator, chapter-architect, etc.).
 * Validates the JWT, checks rate limits and daily spend cap, resolves the system prompt
 * server-side, and returns a cached or fresh Anthropic response.
 * @param {object} req - Vercel request; expects Authorization header and JSON body with step, messages, max_tokens
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 */
async function handleGeneral(req, res) {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  const {
    messages,
    max_tokens: rawMaxTokens = 2000,
    step,
  } = req.body || {};

  const v = validate(AiMessagesSchema, { messages });
  if (!v.ok) return res.status(400).json({ error: v.error });

  // Reject unknown steps immediately — closes the prompt injection surface.
  // Client can no longer send an arbitrary system prompt; the server resolves one by step name.
  if (!isAllowedGeneralStep(step)) {
    return res.status(400).json({ error: 'Invalid or missing step.' });
  }

  const max_tokens = Math.min(Number(rawMaxTokens) || 2000, MAX_TOKENS_LIMIT);
  const userContent = messages?.find(m => m.role === 'user')?.content ?? '';
  const userPrompt  = typeof userContent === 'string' ? userContent : JSON.stringify(userContent);

  // Phase 1 — auth + rate limit + daily cap in parallel (none depend on each other)
  let authResult, rl, cap;
  try {
    [authResult, rl, cap] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: DAILY_LIMITS.claude, ipDay: 300, prefix: 'claude' }),
      checkDailyCap(),
    ]);
  } catch (authErr) {
    traceLog(traceId, 'error', '[ai/general] auth.getUser threw:', authErr.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }

  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });

  if (!rl.allowed) {
    const today = new Date().toISOString().slice(0, 10);
    sendTelegramAlertOnce(`⏱️ Rate limit: ${user.id.slice(0, 8)} blocked on general AI`, `tg:rl:general:${user.id}:${today}`);
    return res.status(429).json({ error: rl.reason });
  }

  const today = new Date().toISOString().slice(0, 10);
  if (!cap.allowed) {
    sendTelegramAlertOnce(`⚠️ Spend cap hit: $${cap.spent.toFixed(2)} spent today. Claude requests blocked.`, `tg:spend:cap:${today}`);
    return res.status(503).json({ error: 'FYPro is at capacity for today. Please try again tomorrow.' });
  }
  if (cap.spent / cap.cap >= 0.8) {
    sendTelegramAlertOnce(`🔶 Spend warning: 80% of daily cap used ($${cap.spent.toFixed(2)}/$${cap.cap.toFixed(2)})`, `tg:spend:warn:${today}`);
  }

  // Phase 2 — fetch entitlements (sequential: needs verified user.id from phase 1)
  let entData = null;
  try {
    const { data } = await supabaseAdmin
      .from('user_entitlements')
      .select('paid_features, run_counts')
      .eq('user_id', user.id)
      .maybeSingle();
    entData = data;
  } catch (e) {
    traceLog(traceId, 'error', '[ai/general] entitlements fetch error:', e.message);
  }

  const paidFeatures = Array.isArray(entData?.paid_features) ? entData.paid_features : [];
  const isPaid = ['student_pack', 'defense_pack', 'express_defense'].some(f => paidFeatures.includes(f));

  // Server-side run limit gate — only applies to free (unpaid) users.
  // DB stores keys as snake_case (topic_validator); step param uses kebab-case
  // (topic-validator), so normalise to the snake_case key before looking up limits.
  const dbKey = step.replace(/-/g, '_');
  const isLimitedStep = !isPaid && SERVER_FREE_LIMITS[dbKey] !== undefined;
  const dbRunCounts = (entData?.run_counts && typeof entData.run_counts === 'object')
    ? entData.run_counts
    : {};
  const serverCount = typeof dbRunCounts[dbKey] === 'number' ? dbRunCounts[dbKey] : 0;

  if (isLimitedStep && serverCount >= SERVER_FREE_LIMITS[dbKey]) {
    return res.status(429).json({
      error: 'Free tier limit reached for this feature. Upgrade to the Student Plan to continue.',
    });
  }

  // System prompt resolved server-side — client never controls this
  const system   = getGeneralSystemPrompt(step, { isPaid });
  const cacheKey = buildCacheKey(step, system, userPrompt);
  const ttl      = TTL_BY_STEP[step] ?? 21600;

  // Phase 3 — cache check (sequential: needs cache key from phase 2)
  const cached = await getCached(cacheKey).catch(() => null);

  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    await logAiCall({ userId: user.id, feature: step, model: CLAUDE_MODEL, cacheHit: true, traceId });
    return res.status(200).json(cached);
  }

  // Per-user daily spend ceiling — gate the actual Anthropic call (cache hits
  // above cost nothing and are never blocked). Stops one account draining the
  // global budget; free users are held lower than paid. Fails closed on
  // Redis/Supabase error — see
  // docs/architecture/2026-08-02-w2-failure-policy-decision-table.md.
  const userCap = await checkUserCap(user.id, isPaid, cap);
  if (userCap.message) return res.status(429).json({ error: userCap.message });
  if (!userCap.allowed) {
    sendTelegramAlertOnce(
      `🧢 Per-user cap hit: ${user.id.slice(0, 8)} ($${userCap.spent.toFixed(2)}/$${userCap.cap.toFixed(2)}, ${isPaid ? 'paid' : 'free'})`,
      `tg:usercap:${user.id}:${today}`
    );
    return res.status(429).json({ error: userCapMessage(isPaid) });
  }

  // Atomic run reservation — closes the concurrency race where N parallel
  // requests all pass the read-check above before any increment lands.
  // Counter is seeded from the DB count on first use (SET NX), then INCR
  // reserves a slot atomically. Refunded if the Anthropic call fails.
  // If Redis is unavailable we fail open to the DB read-check above.
  // admin.js reset-run-counts deletes these keys so admin resets take effect.
  let runKey = null;
  let reservedCount = null;
  if (isLimitedStep) {
    try {
      const key = freeRunKey(dbKey, user.id);
      await redis.set(key, serverCount, { nx: true });
      reservedCount = await redis.incr(key);
      runKey = key;
      if (reservedCount > SERVER_FREE_LIMITS[dbKey]) {
        // Over limit — no refund needed, the counter staying above the limit is harmless
        return res.status(429).json({
          error: 'Free tier limit reached for this feature. Upgrade to the Student Plan to continue.',
        });
      }
    } catch (redisErr) {
      traceLog(traceId, 'error', '[ai/general] run reservation failed (failing open):', redisErr?.message);
      runKey = null;
      reservedCount = null;
    }
  }
  // Refund the reserved run when the Anthropic call does not produce a result
  const refundRun = () => {
    if (runKey) redis.decr(runKey).catch(() => {});
  };

  try {
    const { response, data } = await callAnthropic({
      feature:    step,
      userId:     user.id,
      max_tokens,
      system,
      messages,
      traceId,
    });

    if (response.ok) {
      // Reject a "successful" Anthropic call whose output is truncated or not
      // valid JSON BEFORE it can charge a free-tier run or get cached — the
      // user never gets a usable result either way, so it must not count
      // against their free-run allowance. Only gated on isLimitedStep because
      // the other four steps handled by this function aren't run-limited.
      if (isLimitedStep) {
        const check = extractModelJson(data);
        if (!check.ok) {
          refundRun();
          await logServerGenerationFailure({
            userId: user.id,
            feature: dbKey,
            errorMessage: `validation failed (${check.reason})`,
          });
          res.setHeader('X-Cache', 'MISS');
          return res.status(422).json({
            error: "FYPro's AI returned an unusable response. This attempt didn't use one of your free generations — please try again.",
          });
        }
      }

      setCached(cacheKey, data, ttl); // intentional fire-and-forget: cache write failure does not affect response

      // Sync the DB run count for free users — fire-and-forget, display/fallback only.
      // The Redis reservation above is the enforcement source; the DB copy mirrors it
      // (or falls back to read+1 when Redis was unavailable).
      if (isLimitedStep) {
        const newCount = reservedCount ?? (serverCount + 1);
        const { error: syncErr } = await supabaseAdmin
          .from('user_entitlements')
          .upsert(
            { user_id: user.id, run_counts: { ...dbRunCounts, [dbKey]: newCount }, updated_at: new Date().toISOString() },
            { onConflict: 'user_id' }
          );
        if (syncErr) traceLog(traceId, 'error', '[ai/general] run count sync failed:', syncErr?.message);
      }
    } else {
      refundRun(); // Anthropic returned an error status — don't charge the run
    }

    res.setHeader('X-Cache', 'MISS');
    if (!response.ok) {
      // Sanitise Anthropic error responses — never expose raw API messages (org IDs, URLs) to the client
      const status = response.status === 429 ? 429 : response.status >= 500 ? 503 : response.status;
      const clientErr = isRefusal(data) ? REFUSAL_MESSAGE : response.status === 429
        ? 'FYPro is in high demand right now. Please try again in a moment.'
        : 'AI service error. Please try again.';
      return res.status(status).json({ error: clientErr });
    }
    return res.status(200).json(data);
  } catch (err) {
    refundRun(); // request never produced a result — don't charge the run
    const userId = extractUserId(req) || 'anonymous';
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      traceLog(traceId, 'error', '[ai/general] Anthropic request timed out after 50s');
      await sendTelegramAlert(`⏱️ Generation timed out: ${step} for ${userId}`);
      return res.status(504).json({ error: 'Request timed out. Please try again.' });
    }
    if (err.isConfig) {
      traceLog(traceId, 'error', '[ai/general] ANTHROPIC_API_KEY is not set');
      return res.status(500).json({ error: 'API key not configured on server.' });
    }
    traceLog(traceId, 'error', '[ai/general] error:', err.message);
    await sendTelegramAlert(`🔴 Generation failed: ${step} for ${userId} - ${escapeTgHtml(err.message)}`);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}

// Never forward a raw Anthropic error body to the client — provider error
// messages can leak org IDs / internal URLs. Log the detail server-side, return
// a generic message. Mirrors the sanitiser already used in handleGeneral.
function sendSanitizedAiError(res, response, data, traceId, feature) {
  traceLog(traceId, 'error', `[ai/${feature}] Anthropic ${response.status}:`,
    String(data?.error?.message || data?.type || '').slice(0, 200));
  const status = response.status === 429 ? 429 : response.status >= 500 ? 503 : response.status;
  const clientErr = isRefusal(data) ? REFUSAL_MESSAGE : response.status === 429
    ? 'FYPro is in high demand right now. Please try again in a moment.'
    : 'AI service error. Please try again.';
  return res.status(status).json({ error: clientErr });
}

// Clamp an examiner score to an integer in [0, 10]. Non-numeric → 0.
function clampTurnScore(n) {
  const x = Math.round(Number(n));
  return Number.isFinite(x) ? Math.min(10, Math.max(0, x)) : 0;
}

// The four labels the panel prompt is allowed to return. Anything else is dropped
// so the stored value can be used directly as a CSS modifier by the transcript UI.
const TURN_SCORE_LABELS = ['Fail', 'Pass', 'Merit', 'Distinction'];

function normaliseScoreLabel(label) {
  if (typeof label !== 'string') return '';
  const match = TURN_SCORE_LABELS.find(l => l.toLowerCase() === label.trim().toLowerCase());
  return match || '';
}

// Null when the panel's reply is not the JSON we asked for.
function parsePanel(text) {
  try {
    const stripped = String(text ?? '').replace(/```json|```/g, '').trim();
    const match = stripped.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : stripped);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

// The examiners' scores for one answer. They feed total_score, so they are read here, from the model's own reply,
// and never taken from the browser.
function panelScores(parsed) {
  const arr = Array.isArray(parsed?.scores) ? parsed.scores : [];
  return arr
    .filter(s => s && typeof s === 'object')
    .slice(0, 5)
    .map(s => {
      // The panel prompt returns `score_reasoning`; accept `reasoning` too in case
      // the model shortens it. Field names match what the live simulator renders,
      // so Past Sessions can replay a turn exactly as it appeared during the defence.
      const reasoning = typeof s.score_reasoning === 'string' ? s.score_reasoning
                      : typeof s.reasoning === 'string'       ? s.reasoning
                      : '';
      return {
        examiner:        typeof s.examiner === 'string' ? s.examiner.slice(0, 60) : '',
        score:           clampTurnScore(s.score),
        score_label:     normaliseScoreLabel(s.score_label),
        score_reasoning: reasoning.slice(0, 500),
      };
    });
}

// Saves one answered turn. Only the server can write scores (migration 0037), and this is the only place that does.
// The session has to be the student's own and still open, and the first mark for a question is the one that counts,
// so sending an answer again can't replace it.
async function saveTurn({ userId, sessionId, turnNumber, question, answer, scores, traceId }) {
  if (!sessionId) return;
  try {
    const [{ data: session }, { data: saved }] = await Promise.all([
      supabaseAdmin.from('defense_sessions').select('id').eq('id', sessionId).eq('user_id', userId).eq('status', 'in_progress').maybeSingle(),
      supabaseAdmin.from('defense_turns').select('id').eq('session_id', sessionId).eq('turn_number', turnNumber).limit(1),
    ]);
    if (!session || saved?.length) return;
    const { error } = await supabaseAdmin.from('defense_turns').insert({
      session_id:        sessionId,
      user_id:           userId,
      turn_number:       turnNumber,
      examiner_question: question.slice(0, 2000),
      student_answer:    answer,
      scores,
    });
    if (error) traceLog(traceId, 'error', '[ai/defense] turn persist failed:', error.message);
  } catch (err) {
    traceLog(traceId, 'error', '[ai/defense] turn persist threw:', err?.message);
  }
}

/**
 * Finalizes a defense session server-side. The authoritative total_score is computed
 * ONLY from server-written defense_turns.scores (clients cannot write those columns —
 * migration 0037). Sets status='completed' + total_score via service role so the
 * certificate endpoint reads a score the user could not forge. Idempotent.
 * @param {object} req - Vercel request; expects Authorization header and { defense_session_id }
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 */
async function handleFinalizeDefense(req, res) {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  let authResult, rl;
  try {
    [authResult, rl] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: 20, ipDay: 200, prefix: 'finalize-defense' }),
    ]);
  } catch (authErr) {
    traceLog(traceId, 'error', '[ai/finalize-defense] auth threw:', authErr.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }
  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  const { defense_session_id } = req.body || {};
  if (!defense_session_id || typeof defense_session_id !== 'string') {
    return res.status(400).json({ error: 'defense_session_id is required.' });
  }

  try {
    // Ownership check — service role bypasses RLS, so filter by user_id explicitly.
    const { data: session, error: sessErr } = await supabaseAdmin
      .from('defense_sessions')
      .select('id, user_id, status, total_score')
      .eq('id', defense_session_id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (sessErr) {
      traceLog(traceId, 'error', '[ai/finalize-defense] session lookup failed:', sessErr.message);
      return res.status(503).json({ error: 'Service unavailable. Please try again.' });
    }
    if (!session) return res.status(404).json({ error: 'Defense session not found.' });

    // Idempotent: a session finalized already returns its stored server score.
    if (session.status === 'completed' && typeof session.total_score === 'number') {
      return res.status(200).json({ score: session.total_score, status: 'completed' });
    }

    // total_score is derived ONLY from server-written turn scores.
    const { data: turns, error: turnsErr } = await supabaseAdmin
      .from('defense_turns')
      .select('scores')
      .eq('session_id', defense_session_id)
      .eq('user_id', user.id);
    if (turnsErr) {
      traceLog(traceId, 'error', '[ai/finalize-defense] turns lookup failed:', turnsErr.message);
      return res.status(503).json({ error: 'Service unavailable. Please try again.' });
    }

    const marks = (turns || []).map(t => (Array.isArray(t.scores) ? t.scores : []).map(m => Number(m?.score)).filter(Number.isFinite)).filter(m => m.length);
    if (marks.length < ANSWERS_FOR_A_SCORE) {
      return res.status(409).json({ error: `Answer at least ${ANSWERS_FOR_A_SCORE} questions to get a score.` });
    }
    const allScores = marks.flat();
    const totalScore = Math.min(10, Math.max(0, Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length)));

    const { error: updErr } = await supabaseAdmin
      .from('defense_sessions')
      .update({
        status:       'completed',
        total_score:  totalScore,
        turns_count:  (turns || []).length,
        completed_at: new Date().toISOString(),
      })
      .eq('id', defense_session_id)
      .eq('user_id', user.id);
    if (updErr) {
      traceLog(traceId, 'error', '[ai/finalize-defense] update failed:', updErr.message);
      return res.status(500).json({ error: 'Failed to finalize defense session.' });
    }

    await sendTelegramAlertOnce(`🎓 Defense completed: ${escapeTgHtml(user.email || 'unknown')} scored <b>${totalScore}/10</b>`, `tg:defence:${defense_session_id}`);
    return res.status(200).json({ score: totalScore, status: 'completed' });
  } catch (err) {
    traceLog(traceId, 'error', '[ai/finalize-defense] error:', err.message);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}

// The plan promises 5 defences a day. One takes up to 8 requests: the weak spots, the start, five answers and the verdict.
// The rest is for retries on a bad connection.
const DEFENCE_REQUESTS_A_DAY = 50;

// What the Defence Plan sells is DEFENCES_A_DAY. A defence counts once its first answer is marked, so a failed start costs nothing.

const defencesKey = userId => `defences:${userId}:${new Date().toISOString().slice(0, 10)}`;

// Counted from the saved first answers, and from a list kept apart from them, because deleting a project deletes its defences.
async function defencesToday(userId) {
  const [{ count, error }, started] = await Promise.all([
    supabaseAdmin
      .from('defense_turns')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('turn_number', 1)
      .gte('created_at', `${new Date().toISOString().slice(0, 10)}T00:00:00Z`),
    redis.scard(defencesKey(userId)).catch(() => 0),
  ]);
  if (error) console.error('[ai/defense] could not count today\'s defences, letting it through:', error.message);
  return Math.max(count ?? 0, started ?? 0);
}

// The seal of the opening is different for every defence, so answering the first question twice counts once.
async function countDefence(userId, openingSeal) {
  try {
    await redis.sadd(defencesKey(userId), openingSeal);
    await redis.expire(defencesKey(userId), 26 * 3600);
  } catch (err) {
    console.error('[ai/defense] could not count a defence:', err?.message);
  }
}

// A free account gets one defence. It ends as a finished session, but someone could stop before the end every time, so the
// panel's replies are counted too. One defence takes 6 and the verdict. The extra ones let a student start again after a
// bad connection, and the verdict still comes when the count runs out half way.
const FREE_PANEL_REPLIES = 14;
const FREE_VERDICTS = 4;

/**
 * Defense Simulator. Requires defense_pack (or the free try), enforced here.
 * Not cached (each turn is unique). Enforces a 300-word answer limit.
 * The browser sends the project, the answer and what was said so far with its seal. The prompts, the question number, the
 * scores and what gets saved are all worked out here (see _lib/defence-talk.js).
 * @param {object} req - Vercel request; Authorization header, and { promptType: 'panel', stage, defenseContext, sessionId, said, seal, answer } or { promptType: 'red-flag', messages }
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 */
async function handleDefense(req, res) {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  // Parallelize auth + rate limit + daily cap
  let authResult, rl, cap;
  try {
    [authResult, rl, cap] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: DEFENCE_REQUESTS_A_DAY, ipDay: 500, prefix: 'defense' }),
      checkDailyCap(),
    ]);
  } catch (authErr) {
    traceLog(traceId, 'error', '[ai/defense] auth.getUser threw:', authErr.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }

  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });

  if (!rl.allowed) {
    const today = new Date().toISOString().slice(0, 10);
    sendTelegramAlertOnce(`⏱️ Rate limit: ${user.id.slice(0, 8)} blocked on Defense Simulator`, `tg:rl:defense:${user.id}:${today}`);
    return res.status(429).json({ error: rl.reason });
  }

  // Entitlements check requires user.id — runs after auth resolves
  const { data: entitlements, error: entError } = await supabaseAdmin
    .from('user_entitlements')
    .select('paid_features, run_counts')
    .eq('user_id', user.id)
    .maybeSingle();  // maybeSingle: returns null (not an error) when row doesn't exist

  if (entError) {
    traceLog(traceId, 'error', '[ai/defense] entitlements fetch error:', entError.message);
    return res.status(503).json({ error: 'Service unavailable. Please try again.' });
  }

  const paidFeatures = Array.isArray(entitlements?.paid_features) ? entitlements?.paid_features : [];
  const hasPaidAccess = paidFeatures.includes('defense_pack') || paidFeatures.includes('express_defense');

  if (!hasPaidAccess) {
    const { promptType } = req.body || {};

    // Red flag scan: no free trial — paid access required
    if (promptType === 'red-flag') {
      return res.status(403).json({ error: 'This needs the Defence Plan.' });
    }

    // Defense simulator (panel): allow if this is the user's first completed session
    const { count, error: countErr } = await supabaseAdmin
      .from('defense_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'completed');

    if (countErr) {
      traceLog(traceId, 'error', '[ai/defense] trial eligibility check failed:', countErr.message);
      return res.status(503).json({ error: 'Service unavailable. Please try again.' });
    }

    if (count > 0) {
      return res.status(403).json({ error: 'FREE_TRIAL_USED' });
    }
    // count === 0: allow — this is their free trial session
  }

  const today = new Date().toISOString().slice(0, 10);
  if (!cap.allowed) {
    sendTelegramAlertOnce(`⚠️ Spend cap hit: $${cap.spent.toFixed(2)} spent today. Claude requests blocked.`, `tg:spend:cap:${today}`)
    return res.status(503).json({ error: 'FYPro is at capacity for today. Please try again tomorrow.' });
  }
  if (cap.spent / cap.cap >= 0.8) {
    sendTelegramAlertOnce(`🔶 Spend warning: 80% of daily cap used ($${cap.spent.toFixed(2)}/$${cap.cap.toFixed(2)})`, `tg:spend:warn:${today}`)
  }

  // Per-user daily spend ceiling — applies to paid sessions and free-trial turns alike.
  // Someone on the Student Plan pays too, so the free share of the day is not for them.
  const userCap = await checkUserCap(user.id, hasPaidAccess, paidFeatures.includes('student_pack') ? undefined : cap);
  if (userCap.message) return res.status(429).json({ error: userCap.message });
  if (!userCap.allowed) {
    sendTelegramAlertOnce(
      `🧢 Per-user cap hit: ${user.id.slice(0, 8)} on defense ($${userCap.spent.toFixed(2)}/$${userCap.cap.toFixed(2)}, ${hasPaidAccess ? 'paid' : 'free'})`,
      `tg:usercap:${user.id}:${today}`
    );
    return res.status(429).json({ error: userCapMessage(hasPaidAccess) });
  }

  const { promptType } = req.body || {};
  const system = getDefenseSystemPrompt(promptType, req.body?.defenseContext || {});
  if (!system) return res.status(400).json({ error: 'Invalid or missing promptType.' });

  let messages, panel = null;
  if (promptType === 'panel') {
    // A tab opened before December 2026 sends the whole conversation and no stage.
    if (!req.body.stage) return res.status(409).json({ error: 'FYPro has been updated. Refresh the page and start your defence again.' });
    const v = validate(DefencePanelSchema, req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const { stage, sessionId = null, said, seal, answer = '' } = v.data;
    panel = { stage, sessionId, said, answer, answered: answersIn(said), talk: { userId: user.id, sessionId, context: req.body.defenseContext } };

    if (stage !== 'first') {
      if (said.length % 2 === 0 || !sealFits(seal, { ...panel.talk, said })) {
        return res.status(409).json({ error: 'This defence could not be continued. Start it again.' });
      }
      if (stage === 'answer' && !answer.trim()) return res.status(400).json({ error: 'Write your answer first.' });
      if (stage === 'answer' && panel.answered >= QUESTIONS_PER_DEFENCE) return res.status(400).json({ error: 'You have answered every question.' });
      if (stage === 'summary' && !panel.answered) return res.status(400).json({ error: 'Answer a question first.' });
      if (countWords(answer) > MAX_ANSWER_WORDS) return res.status(400).json({ error: 'Input too long. Please shorten your text to continue.' });
    }
    if (stage === 'first' && hasPaidAccess && await defencesToday(user.id) >= DEFENCES_A_DAY) {
      return res.status(429).json({ error: `You have done your ${DEFENCES_A_DAY} defences for today. You can start another one after 1am.` });
    }
    messages = panelMessages(stage === 'first' ? { stage } : { stage, said, answer });
  } else {
    const v = validate(AiMessagesSchema, { messages: req.body.messages });
    if (!v.ok) return res.status(400).json({ error: v.error });
    messages = v.data.messages.slice(0, 1);
  }

  let freeReply = null;
  if (!hasPaidAccess) {
    const dbRunCounts = entitlements?.run_counts ?? {};
    freeReply = await reserveRun({ dbKey: 'free_defence', userId: user.id, limit: FREE_PANEL_REPLIES + (panel.stage === 'summary' ? FREE_VERDICTS : 0), dbRunCounts });
    if (!freeReply.allowed) return res.status(403).json({ error: 'FREE_TRIAL_USED' });
  }

  try {
    const { response, data } = await callAnthropic({
      feature:    'defense-simulator',
      userId:     user.id,
      max_tokens: 2000,
      system,
      messages,
      traceId,
    });
    if (!response.ok) {
      await freeReply?.refund();
      return sendSanitizedAiError(res, response, data, traceId, 'defense');
    }
    if (!panel) return res.status(200).json(data);

    const text = data?.content?.[0]?.text ?? '';
    const parsed = parsePanel(text);
    const scores = panel.stage === 'answer' ? panelScores(parsed) : [];
    if (!parsed || (panel.stage === 'answer' && !scores.length)) {
      await freeReply?.refund();
      return res.status(502).json({ error: 'The panel did not reply properly. Please try again.' });
    }

    if (freeReply) await syncRunCount({ userId: user.id, dbKey: 'free_defence', newCount: freeReply.reservedCount, dbRunCounts: entitlements?.run_counts });
    if (panel.stage === 'summary') return res.status(200).json(data);

    const said = panel.stage === 'first' ? [text] : [...panel.said, panel.answer, text];
    if (panel.stage === 'answer') {
      const asked = parsePanel(panel.said.at(-1));
      if (!panel.answered) await countDefence(user.id, req.body.seal);
      await saveTurn({
        userId: user.id, sessionId: panel.sessionId, turnNumber: panel.answered + 1, answer: panel.answer, scores, traceId,
        question: nextQuestion(asked?.next_examiner_reaction, asked?.next_question ?? asked?.question),
      });
    }
    if (hasPaidAccess) await allowVoice(user.id, nextQuestion(parsed.next_examiner_reaction, parsed.next_question ?? parsed.question));
    return res.status(200).json({ ...data, seal: sealTalk({ ...panel.talk, said }) });
  } catch (err) {
    await freeReply?.refund();
    traceLog(traceId, 'error', '[ai/defense] error:', err.message);
    await Promise.all([
      sendTelegramAlert(`🔴 Generation failed: defense-simulator for user:${user.id.slice(0, 8)} - ${escapeTgHtml(err.message)}`),
      writeSystemLog({
        severity:      'error',
        feature:       'Defense Simulator',
        source:        'ai',
        plain_message: 'A defense session failed — the AI did not respond in time or hit the token limit',
        raw_detail:    { error: err.message, userId: user.id },
      }),
    ]);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}

// What is left of today's limits, for the plan card on the dashboard.
async function handleUsage(req, res) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  const [{ data: { user } = {}, error }, rl] = await Promise.all([
    supabaseAdmin.auth.getUser(token),
    rateLimitCheck(req, { userDay: 300, ipDay: 3000, prefix: 'usage' }),
  ]);
  if (error || !user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  const [counts, done] = await Promise.all([
    Promise.all(Object.entries(DAILY_LIMITS).map(async ([prefix, day]) => [prefix, await leftToday(user.id, prefix, day)])),
    defencesToday(user.id),
  ]);
  return res.status(200).json({ left: Object.fromEntries(counts), defences: Math.max(0, DEFENCES_A_DAY - done) });
}

export default async function handler(req, res) {
  try {
    setCorsHeaders(req, res);

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    if (req.query.action === 'defense')             return handleDefense(req, res);
    if (req.query.action === 'finalize-defense')    return handleFinalizeDefense(req, res);
    if (req.query.action === 'workspace')           return handleWorkspace(req, res);
    if (req.query.action === 'usage')               return handleUsage(req, res);
    return handleGeneral(req, res);
  } catch (err) {
    Sentry.captureException(err, { tags: { trace_id: res.getHeader('X-Trace-Id') } });
    console.error('[api/ai] unhandled error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
