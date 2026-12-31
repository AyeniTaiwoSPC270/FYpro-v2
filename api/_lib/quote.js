// Finds a comment's quote inside a chapter. The server uses it to drop comments
// whose quote isn't really in the text; the editor uses it to place the highlight.
// Dependency-free: imported by the serverless function and by the browser.

const SAME = { '\u2018': "'", '\u2019': "'", '\u201C': '"', '\u201D': '"', '\u2013': '-', '\u2014': '-', '\u00A0': ' ' };

// Lower-cased text with single spaces and plain punctuation, plus where each
// remaining character sat in the original.
function flatten(text) {
  let flat = '';
  const at = [];
  for (let i = 0; i < text.length; i++) {
    const ch = SAME[text[i]] ?? text[i];
    if (/\s/.test(ch)) {
      if (flat && !flat.endsWith(' ')) { flat += ' '; at.push(i); }
    } else {
      const lower = ch.toLowerCase();
      flat += lower.length === 1 ? lower : ch;
      at.push(i);
    }
  }
  return { flat, at };
}

/**
 * @param {string} text
 * @param {string} quote
 * @returns {{ from: number, to: number } | null} character range in `text`, `to` exclusive
 */
export function findQuote(text, quote) {
  const needle = flatten(String(quote ?? '')).flat.replace(/^["'\s]+|["'\s]+$/g, '');
  if (needle.length < 3) return null;
  const { flat, at } = flatten(String(text ?? ''));
  const start = flat.indexOf(needle);
  if (start === -1) return null;
  return { from: at[start], to: at[start + needle.length - 1] + 1 };
}

const SENTENCE_END = /[.!?]["'\u201D\u2019)]*(?:\s*\[(?!your\b)[^\]]*\])*\s+(?=["\u201C\u2018(]?(?:[A-Z\u20A6\d]|\[your\b|\[P\d+\](?:['\u2019]s)?,?\s+[a-z]))/g;
const ABBREVIATION = /(?:^|[\s(])(?:al|e\.g|i\.e|etc|vs|cf|figs?|eqs?|nos?|vol|pp?|approx|ca|dr|mrs?|ms|prof|st|eds?|[a-z])$/i;

/** Splits a paragraph into sentences that join back into exactly the same text. A source after the full stop stays with its sentence. */
export function sentences(text) {
  const out = [];
  let start = 0;
  for (const end of text.matchAll(SENTENCE_END)) {
    if (end[0][0] === '.' && ABBREVIATION.test(text.slice(start, end.index))) continue;
    out.push(text.slice(start, end.index + end[0].length));
    start = end.index + end[0].length;
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

/** The whole sentences a stretch of text touches, without the space after them. */
export function sentenceRange(text, { from, to }) {
  let start = 0;
  let first = null;
  let last = to;
  for (const s of sentences(text)) {
    const end = start + s.length;
    if (first === null && end > from) first = start;
    if (start < to) last = start + s.trimEnd().length;
    start = end;
  }
  return { from: first ?? from, to: last };
}
