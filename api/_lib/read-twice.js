// The first check of a piece of work is read by two readers at once, so more of what must be fixed comes out at the start.
// After that the list is locked (ready.js), which is only fair if the first look was a careful one.
import { callAnthropic } from './anthropic-proxy.js';
import { extractModelJson } from './parse-model-json.js';
import { SECOND_READER_SYSTEM, NEW_POINTS_SYSTEM } from './ai-prompts.js';
import { alike, breaksRule } from './ready.js';
import { checkSums } from './sums.js';
import { findQuote, sentenceRange } from './quote.js';
import { traceLog } from './trace.js';

const COMPARE_NEEDS_MS = 3000;
const COMPARE_MS = 9000;
const MAX_FOUND = 8;
const LONG_CHARS = 40000;

const clip = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
/** The points worth passing on: they name a rule, say something, and quote a line that is really there. */
export function usablePoints(found, text) {
  return checkSums(found, 'body')
    .map(p => ({ rule: p?.rule, quote: clip(p?.quote, 400), title: clip(p?.title, 80), body: clip(p?.body, 600), fix: clip(p?.fix, 400) }))
    .filter(p => p.rule && breaksRule(p) && p.title && p.body && (text ? findQuote(text, p.quote) : true))
    .slice(0, MAX_FOUND);
}

/**
 * Starts the second reader. Call the function it returns when the first reader is done.
 * @param {{ userId: string, traceId: string, content: string|Array, text: string|null }} o - what the first reader was sent
 * @returns {(first: { title: string, body: string, quote: string }[], timeLeft: () => number) => Promise<object[]>}
 *   the must-fix points the first reader missed. Empty when anything goes wrong: the first reading stands on its own.
 */
export function secondReader({ userId, traceId, content, text }) {
  const ask = async (feature, system, message, list, effort, max_tokens, timeoutMs) => {
    try {
      const reply = await callAnthropic({ feature, userId, traceId, system, effort, max_tokens, messages: [{ role: 'user', content: message }], timeoutMs });
      const json = reply.response.ok ? extractModelJson(reply.data) : { ok: false };
      return json.ok && Array.isArray(json.parsed?.[list]) ? json.parsed[list] : null;
    } catch (err) {
      traceLog(traceId, 'warn', `[${feature}] failed:`, err.message);
      return null;
    }
  };
  // A whole project is a lot to think about at length: it would run out of room before it answered.
  const long = !text || text.length > LONG_CHARS || JSON.stringify(content).length > LONG_CHARS;
  const reading = ask('second-reader', SECOND_READER_SYSTEM, content, 'points', long ? 'low' : 'medium', 5000, 46000);

  return async (first, timeLeft) => {
    let timer;
    const late = new Promise(resolve => { timer = setTimeout(() => resolve(null), Math.max(0, timeLeft())); });
    const found = await Promise.race([reading, late]);
    clearTimeout(timer);
    const sentence = quote => { const at = text && findQuote(text, quote); return at ? sentenceRange(text, at).from : null; };
    const taken = new Set(first.map(p => sentence(p.quote)).filter(at => at !== null));
    const left = usablePoints(found, text).filter(p => !taken.has(sentence(p.quote)));
    if (!left.length) return [];
    const list = points => points.map((p, i) => `${i + 1}. ${p.title}: ${p.body}${p.quote ? ` (line: "${p.quote}")` : ''}`).join('\n');
    const fresh = timeLeft() > COMPARE_NEEDS_MS
      ? await ask('second-reader-compare', NEW_POINTS_SYSTEM, `FIRST READER\n${list(first) || 'Nothing.'}\n\nSECOND READER\n${list(left)}`, 'keep', 'low', 600, Math.min(COMPARE_MS, timeLeft()))
      : null;
    return fresh ? left.filter((_, i) => fresh.map(Number).includes(i + 1)) : left.filter(p => !first.some(f => alike(f, p)));
  };
}
