// "Someone signed in to your account" goes out by email and to our Telegram, only the first time a browser
// is used on an account. Phones change address all day, so the address says nothing about who it is.
// The browser is known by a random id in a cookie that scripts can't read.

import { randomBytes } from 'crypto';
import { redis } from './rate-limit.js';

const DAY = 86400;
const YEAR = 365 * DAY;
const MOST = 5;
const COOKIE = 'fy_device';

/** This browser's id, given to it now if it has none. */
export function deviceFor(req, res) {
  const found = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{32})(?:;|$)`).exec(String(req.headers?.cookie ?? ''))?.[1];
  const id = found ?? randomBytes(16).toString('hex');
  res.setHeader('Set-Cookie', `${COOKIE}=${id}; Path=/api; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax`);
  return id;
}

/** Marks a browser as this account's own without telling anyone, as when the account is made on it. */
export async function rememberDevice(userId, device) {
  try {
    await redis.set(`login-device:${userId}:${device}`, 1, { ex: YEAR });
  } catch (err) {
    console.error('[login-alert] could not remember the device:', err?.message);
  }
}

/**
 * True the first time an account is used from a browser, and at most 5 times a day, so that signing in over
 * and over with cookies cleared can't use up the day's emails. When Redis is down it says true: a missed
 * warning is worse.
 */
export async function shouldAnnounceLogin(userId, device) {
  try {
    const known = `login-device:${userId}:${device}`;
    if (!await redis.set(known, 1, { nx: true, ex: YEAR })) {
      await redis.expire(known, YEAR);
      return false;
    }
    const key = `login-alert:${userId}:${new Date().toISOString().slice(0, 10)}:count`;
    const sent = await redis.incr(key);
    if (sent === 1) await redis.expire(key, DAY);
    return sent <= MOST;
  } catch (err) {
    console.error('[login-alert] check failed, announcing anyway:', err?.message);
    return true;
  }
}
