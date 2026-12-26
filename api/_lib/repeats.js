// Finds paragraphs that are near copies of each other. No AI: it compares runs of three words.
// Reworded repeats share too few words for this, so the AI Supervisor looks for those.
// Dependency-free: imported by the serverless function and by the browser.

const MIN_WORDS = 20;
const NEAR_COPY = 0.5;

function runs(text) {
  const words = String(text ?? '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length < MIN_WORDS ? null : new Set(words.slice(2).map((w, i) => `${words[i]} ${words[i + 1]} ${w}`));
}

function alike(a, b) {
  if (!a || !b) return false;
  let shared = 0;
  for (const run of a) if (b.has(run)) shared++;
  return shared / Math.min(a.size, b.size) >= NEAR_COPY;
}

export const isNearCopy = (a, b) => alike(runs(a), runs(b));

/** @returns {Array<{ first: number, second: number }>} indexes of paragraphs that say the same thing in the same words */
export function nearCopies(paragraphs) {
  const all = paragraphs.map(runs);
  return all.flatMap((b, second) => {
    const first = all.findIndex((a, i) => i < second && alike(a, b));
    return first === -1 ? [] : [{ first, second }];
  });
}

/** A title with only its letters and numbers, so "cement- cassava" and "Cement-Cassava" are the same paper. */
export const titleKey = title => String(title ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
