// Cloudflare Turnstile. For logging in, signing up and passwords Supabase does the check, so a bot that goes
// straight to Supabase is stopped too: api/auth.js only passes the token on. This file is for our other forms.
// A token works once, so never check it here and pass it on as well.

export const HUMAN_CHECK_FAILED = {
  error: 'We couldn’t confirm you’re a person. Refresh the page and try again.',
  code: 'human_check',
};

/** Off until TURNSTILE_SECRET_KEY is set. When Cloudflare is down people get through: the usual limits still hold. */
export async function passedHumanCheck(token, ip) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Turnstile ${res.status}`);
    return (await res.json()).success === true;
  } catch (err) {
    console.error('[human-check] could not check:', err.message);
    return true;
  }
}
