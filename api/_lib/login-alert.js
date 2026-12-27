// "Someone signed in to your account" goes out by email and to our Telegram. Signing in over and over would send
// hundreds and use up the day's emails for everyone, so each address counts once a day, and 5 a day is the most.

import { redis } from './rate-limit.js';

const DAY = 86400;
const MOST = 5;

/** False when this login was already announced today. When Redis is down it says true: a missed warning is worse. */
export async function shouldAnnounceLogin(userId, ip) {
  try {
    if (!await redis.set(`login-alert:${userId}:${ip}`, 1, { nx: true, ex: DAY })) return false;
    const key = `login-alert:${userId}:${new Date().toISOString().slice(0, 10)}:count`;
    const sent = await redis.incr(key);
    if (sent === 1) await redis.expire(key, DAY);
    return sent <= MOST;
  } catch (err) {
    console.error('[login-alert] check failed, announcing anyway:', err?.message);
    return true;
  }
}
