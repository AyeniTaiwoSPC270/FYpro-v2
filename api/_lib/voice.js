// The examiner voices (ElevenLabs): a switch to turn them off, and how much of the allowance is used.
// Switched off, the defence still runs; the student's browser reads the questions.
import { createHash } from 'node:crypto';
import { supabaseAdmin } from './supabase-admin.js';
import { redis } from './rate-limit.js';

const KEY = 'elevenlabs_enabled';
const NO_PERMISSION = 'The ElevenLabs key may not read usage. In ElevenLabs, edit the key and turn on User: Read.';

// On unless switched off. If the setting can't be read, students keep the voices.
export async function getVoiceEnabled() {
  try {
    const { data, error } = await supabaseAdmin.from('app_config').select('value').eq('key', KEY).maybeSingle();
    return error ? true : data?.value !== 'false';
  } catch {
    return true;
  }
}

export async function setVoiceEnabled(enabled) {
  const { error } = await supabaseAdmin.from('app_config').upsert({ key: KEY, value: String(enabled), updated_at: new Date().toISOString() });
  if (error) throw error;
}

// ElevenLabs charges for every letter, so a voice only reads what the panel just said to that student, and once.
const lineKey = (userId, text) => `voice:${userId}:${createHash('sha256').update(text.trim()).digest('hex')}`;

/** Never throws. When it fails, the student's phone reads the question. */
export async function allowVoice(userId, text) {
  if (!text?.trim()) return;
  try {
    await redis.set(lineKey(userId, text), 1, { ex: 600 });
  } catch (err) {
    console.error('[voice] could not note the line:', err.message);
  }
}

export async function mayVoice(userId, text) {
  try {
    return Boolean(await redis.getdel(lineKey(userId, text)));
  } catch (err) {
    console.error('[voice] could not check the line:', err.message);
    return false;
  }
}

/** Reading this costs no characters. */
export async function voiceUsage() {
  const apiKey = process.env.EL_API_KEY;
  if (!apiKey) return { ready: false, reason: 'No ElevenLabs key is set.' };
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': apiKey }, signal: AbortSignal.timeout(5000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ready: false, reason: data?.detail?.status === 'missing_permissions' ? NO_PERMISSION : `ElevenLabs answered ${res.status}.` };
    const used = Number(data.character_count) || 0;
    const limit = Number(data.character_limit) || 0;
    return {
      ready: true, used, limit, left: Math.max(0, limit - used), percent: limit ? Math.round((used / limit) * 100) : 0,
      plan: String(data.tier ?? 'unknown'), resets: data.next_character_count_reset_unix ?? null,
    };
  } catch {
    return { ready: false, reason: 'ElevenLabs did not answer.' };
  }
}

const day = unix => new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' });
const count = n => n.toLocaleString('en-GB');

export function voiceText(usage) {
  if (!usage.ready) return usage.reason;
  return `${count(usage.used)} of ${count(usage.limit)} characters used (${usage.percent}%), ${count(usage.left)} left.`
    + `${usage.resets ? ` Starts again ${day(usage.resets)}.` : ''} Plan: ${usage.plan}.`;
}

/** The warning to send, with a key so each one goes once per allowance period. Null below 80%. */
export function voiceWarning(usage) {
  if (!usage.ready || !usage.limit || usage.percent < 80) return null;
  const out = usage.left === 0;
  return {
    key: `voice:${out ? 100 : 80}:${usage.resets}`,
    text: `${out ? '🔴 Examiner voices have run out' : '🔶 Examiner voices are nearly used up'}\n${voiceText(usage)}`,
  };
}
