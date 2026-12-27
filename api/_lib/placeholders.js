// Words that were only holding a place, such as "SAMPLE/2026/014", "XXX" or "insert name here". No AI, so none is missed.
// Kept narrow on purpose: "Sample 1", "Volume XXX" and dotted lines for a signature are not placeholders.
// Shared with the browser. Older iPhones can't read a look-behind (?<!...), so there is none here.
const STAND_IN = /^(?:SAMPLE|DUMMY|PLACEHOLDER|EXAMPLE|X{2,})$/;
const NUMERAL_BEFORE = /\b(?:vol|volume|no|number|part|chapter|section|book|article|psalm|issue)\.?\s*$/i;

const PATTERNS = [
  // A reference number, "UI/EC/SAMPLE/014", with a stand-in for one of its parts and a number or another stand-in beside it
  { find: /[\w-]+(?:\/[\w-]+)+/g, when: words => { const parts = words.split('/'); return parts.some(p => STAND_IN.test(p)) && (parts.length > 2 || parts.every(p => /^(?:X+|\d+|SAMPLE|DUMMY|PLACEHOLDER)$/.test(p))); } },
  { find: /[\w/-]*X{3,}[\w/-]*/gi, when: (words, before) => /^X{3,}$/i.test(words) && !NUMERAL_BEFORE.test(before) },
  { find: /\[(?:your|add a source|insert|confirm|write (?:your|the|a|here)|enter (?:your|the|a|here)|type (?:your|here)|to be (?:added|inserted|confirmed|filled))\b[^\]]*\]/gi },
  { find: /\binsert (?:(?:the|your|a|an) )?(?:\w+ )?(?:name|number|date|title|figure|table|picture|image|chart|diagram|map|source|reference|citation|text)\s+here\b/gi },
  { find: /\blorem ipsum\b/gi },
  { find: /\bTBD\b/g },
];

/** Every placeholder in the text, in order: [{ words, at }]. */
export function findPlaceholders(text) {
  const all = String(text ?? '');
  const found = PATTERNS.flatMap(({ find, when }) => [...all.matchAll(find)]
    .filter(m => !when || when(m[0], all.slice(Math.max(0, m.index - 20), m.index)))
    .map(m => ({ words: m[0], at: m.index }))).sort((a, b) => a.at - b.at || b.words.length - a.words.length);
  let end = -1;
  return found.filter(f => f.at >= end && (end = f.at + f.words.length));
}
