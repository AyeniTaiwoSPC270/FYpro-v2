import { FREE_STEP_LIMITS } from './free-limits.js';

/**
 * Adds the browser's run counts to the saved ones, keeping the higher number.
 * For a free student the three planning steps are left out: api/ai.js counts those itself,
 * and the browser counts before it asks, so saving its number counted one try twice.
 */
export function mergeRunCounts(saved, incoming, isPaid) {
  const merged = { ...saved };
  for (const k of Object.keys(incoming).filter(k => /^[a-z_]{2,40}$/.test(k)).slice(0, 40)) {
    if (k === '_reset_at') { if (typeof incoming[k] === 'string' && incoming[k].length <= 40) merged[k] = incoming[k]; continue; }
    if (!isPaid && Object.hasOwn(FREE_STEP_LIMITS, k)) continue;
    const theirs = typeof incoming[k] === 'number' ? incoming[k] : 0;
    const ours = typeof saved[k] === 'number' ? saved[k] : 0;
    merged[k] = Math.max(theirs, ours);
  }
  return merged;
}
