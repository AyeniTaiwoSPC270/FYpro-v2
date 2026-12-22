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
