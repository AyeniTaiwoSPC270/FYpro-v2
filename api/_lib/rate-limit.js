// Rate limiting via Upstash Redis — enforces per-user and per-IP daily caps.
// Both limiters use fixedWindow so counters reset at UTC midnight each calendar day.

import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { guardedCheck } from './failure-policy.js';
import { clientIp } from './client-ip.js';

export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

/**
 * Redis key for the atomic free-tier run counter of one step for one user.
 * Used by ai.js (reserve/refund) and admin.js (cleared on reset-run-counts).
 * @param {string} dbKey  - snake_case step key, e.g. 'chapter_architect'
 * @param {string} userId - Supabase user id
 */
export function freeRunKey(dbKey, userId) {
  return `runs:${dbKey}:${userId}`;
}

/**
 * Extracts the Supabase user ID from a Bearer JWT without verifying the signature.
 * Signature verification is done by supabaseAdmin.auth.getUser() in the calling handler.
 * Here we only need the sub claim to key the rate limiter — a forged sub would just
 * hit a different (attacker-controlled) bucket, which is the correct behavior.
 */
export function extractUserId(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  try {
    const parts = authHeader.slice(7).split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
    return payload.sub || null;
  } catch {
    return null;
  }
}

/**
 * Returns today's date as a UTC string — used to scope per-user rate limit keys
 * so the counter resets at midnight UTC each calendar day.
 */
function utcDateKey() {
  return new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
}

const userLimiter = (prefix, userDay) => new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(userDay, '1 d'), prefix: `rl:user:${prefix}` });

/**
 * How many requests a student has left today on one counter. Reading it uses none up.
 * Null when it could not be read.
 */
export async function leftToday(userId, prefix, userDay) {
  try {
    const { remaining } = await userLimiter(prefix, userDay).getRemaining(`${userId}:${utcDateKey()}`);
    return Math.max(0, Math.min(userDay, remaining));
  } catch (err) {
    console.error('[rate-limit] could not read what is left:', err?.message);
    return null;
  }
}

/**
 * Gives back one request of today's limit, for a try that failed through no fault of the student. Never throws.
 * A failed try still costs us money, so only so many are given back in a day.
 * @param {object} req
 * @param {{ userDay: number, prefix: string, giveBacks: number }} limits - the same userDay and prefix the request was counted with
 */
export async function giveBackRequest(req, { userDay, prefix, giveBacks }) {
  try {
    const userId = extractUserId(req);
    if (!userId) return;
    const dateKey = `${userId}:${utcDateKey()}`;
    const { success } = await userLimiter(`${prefix}:given-back`, giveBacks).limit(dateKey);
    if (success) await userLimiter(prefix, userDay).limit(dateKey, { rate: -1 });
  } catch (err) {
    console.error('[rate-limit] could not give a request back:', err?.message);
  }
}

/**
 * Enforces per-IP and per-user daily rate limits via Upstash Redis fixedWindow counters.
 * Call at the top of any serverless handler. Fails OPEN on any Redis error — a cache
 * outage must never lock out legitimate users; the trip is recorded via guardedCheck
 * (system_logs counter + deduplicated Sentry + Telegram alert). Never throws.
 * @param {object} req            - Vercel request object (reads the address and Authorization)
 * @param {object} limits         - Rate limit configuration
 * @param {number} limits.userDay - Max requests per authenticated user per UTC calendar day
 * @param {number} limits.ipDay   - Max requests per IP per UTC calendar day
 * @param {string} limits.prefix  - Redis key namespace (e.g. 'claude', 'defense')
 * @returns {Promise<{ allowed: boolean, reason: string }>}
 */
export async function rateLimitCheck(req, limits) {
  return guardedCheck(
    () => rateLimitCheckUnguarded(req, limits),
    {
      policy:       'open',
      name:         `rateLimit:${limits.prefix || 'default'}`,
      openResult:   { allowed: true, reason: '' },
      closedResult: { allowed: false, reason: 'Rate limit check unavailable.' },
    }
  );
}

async function rateLimitCheckUnguarded(req, limits) {
  const { userDay, ipDay, prefix = 'default' } = limits;

  // Many students share one address (campus Wi-Fi, MTN and other mobile networks), so ipDay has to be several times userDay.
  const ip = clientIp(req);

  const userId = extractUserId(req);

  // IP check — fixed calendar-day window, applies to all requests (authenticated or not)
  const ipLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(ipDay, '1 d'),
    prefix: `rl:ip:${prefix}`,
  });

  const ipResult = await ipLimiter.limit(ip);
  if (!ipResult.success) {
    return { allowed: false, reason: 'Too many people on your network have used this today. Try mobile data or another network, or come back after 1am.' };
  }

  // User check — fixed calendar-day key resets at UTC midnight.
  // Key: userId:YYYY-MM-DD — each new day gets a fresh Redis entry.
  if (userId) {
    const dateKey = `${userId}:${utcDateKey()}`;
    const userResult = await userLimiter(prefix, userDay).limit(dateKey);
    if (!userResult.success) {
      return { allowed: false, reason: 'Daily limit reached. It resets at 1am, Nigerian time.' };
    }
  }

  return { allowed: true, reason: '' };
}
