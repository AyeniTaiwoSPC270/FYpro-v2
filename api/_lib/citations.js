// Citations a student typed themselves. FYPro has not read those works, so the Supervisor says what can be known without
// guessing: whether each one has a reference, and whether that reference turns up in the public research indexes.
// Never say a source is fake. Plenty of Nigerian journals, theses and reports are in no index. No AI.
import { FOUNDER_WORKS } from './founders.js';
import { sentenceRange } from './quote.js';

const NAME = "\\p{Lu}[\\p{L}'’\\-]+";
const YEAR = '(?:19|20)\\d\\d[a-z]?';
const PAGE = '(?:\\s*[,:]\\s*(?:pp?\\.\\s*)?\\d+(?:\\s*[-–]\\s*\\d+)?)?';
const NARRATIVE = new RegExp(`(${NAME})(?:\\s+(?:and|&)\\s+${NAME}|\\s+et al\\.?,?|(?:,\\s+${NAME})+,?\\s+(?:and|&)\\s+${NAME})?(?:['’]s)?\\s*\\((${YEAR})${PAGE}\\)`, 'gu');
const INSIDE = new RegExp(`^(?:(?:see|also|e\\.g\\.,?|cf\\.)\\s+)*(${NAME}[^\\d;()]{0,90}?),\\s*(${YEAR})${PAGE}$`, 'u');
// Capital words that sit before a year without being anyone's name.
const NOT_A_NAME = new Set('nigeria nigerian lagos abuja ibadan benin africa act policy census survey report plan law constitution table figure chapter section appendix since between during in the of on by from to and january february march april may june july august september october november december covid session year phase stage wave round'.split(' '));
const NOT_BEFORE = /\b(?:the|of|in|since|between|during|and the)\s+$/i;

const plain = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Every author-and-year citation in the text: [{ name, year, words, at }], each work once. */
export function typedCitations(text) {
  const out = [];
  const seen = new Set();
  const add = (name, year, words, at) => {
    const first = plain(name).split(' ')[0];
    const key = `${first}|${year.slice(0, 4)}`;
    if (!first || NOT_A_NAME.has(first) || seen.has(key)) return;
    seen.add(key);
    out.push({ name: name.trim(), year: year.slice(0, 4), words, at });
  };
  const all = String(text ?? '');
  for (const m of all.matchAll(NARRATIVE)) if (!NOT_BEFORE.test(all.slice(Math.max(0, m.index - 12), m.index))) add(m[1], m[2], m[0], m.index);
  for (const group of all.matchAll(/\(([^()]{4,300})\)/g)) {
    for (const part of group[1].split(';')) {
      const m = INSIDE.exec(part.trim());
      if (m) add(m[1].replace(/\s+(?:and|&)\s.*$|\s+et al\.?$|,.*$/u, ''), m[2], group[0], group.index);
    }
  }
  return out;
}

/** True when this reference is the one the citation means. */
export function covers(entry, { name, year }) {
  const words = plain(entry).split(' ');
  if (!words.some(w => w.startsWith(year))) return false;
  if (words.includes(plain(name).split(' ')[0])) return true;
  // "WHO, 2023" for "World Health Organization (2023)".
  if (!/^\p{Lu}{2,8}$/u.test(name)) return false;
  return words.map(w => w[0]).join('').includes(name.toLowerCase());
}

/** The lines under a "References" heading written into a chapter. */
export function listedIn(...texts) {
  return texts.flatMap(text => {
    const lines = String(text ?? '').split(/\n+/);
    const at = lines.findIndex(l => /^\s*(?:references?|bibliography)\s*:?\s*$/i.test(l));
    return at < 0 ? [] : lines.slice(at + 1).filter(l => new RegExp(YEAR).test(l));
  });
}

const without = text => String(text ?? '').split(/\n\s*(?:references|bibliography)\s*:?\s*\n/i)[0];
const names = list => {
  const each = list.slice(0, 5).map(c => `${c.name} (${c.year})`);
  if (list.length > 5) each.push(`${list.length - 5} more`);
  return each.length > 1 ? `${each.slice(0, -1).join(', ')} and ${each.at(-1)}` : each[0];
};

/**
 * @param {string} text - the chapter being checked
 * @param {{ known?: string[], references?: string[], others?: {text: string}[], exists: (entry: string) => Promise<boolean|null> }} o
 *   known = papers added through FYPro, references = the list the student typed, exists = null when it couldn't be looked up
 * @returns {Promise<object[]>} at most two points, marked `cites` so each check counts them again
 */
export async function citationPoints(text, { known = [], references = [], others = [], exists }) {
  const body = without(text);
  const founders = FOUNDER_WORKS.map(w => ({ surname: plain(w.authors[0]).split(' ').pop(), year: String(w.year) }));
  const typed = [...references, ...listedIn(text, ...others.map(o => o.text))];
  const cited = typedCitations(body).filter(c => !known.some(e => covers(e, c)) && !founders.some(f => f.year === c.year && plain(c.name).split(' ')[0] === f.surname));
  if (!cited.length) return [];
  const quoteOf = c => { const r = sentenceRange(body, { from: c.at, to: c.at + c.words.length }); return body.slice(r.from, r.to).slice(0, 400); };
  const point = (level, list, title, said, fix) => ({ kind: 'source', level, cites: true, quote: quoteOf(list[0]), title, body: said, fix });

  const missing = cited.filter(c => !typed.some(e => covers(e, c)));
  const listed = [...new Set(cited.flatMap(c => typed.find(e => covers(e, c)) ?? []))].slice(0, 8);
  const unfound = (await Promise.all(listed.map(async entry => (/https?:|www\./i.test(entry) || (await exists(entry)) !== false ? null : entry)))).filter(Boolean);
  const lost = cited.filter(c => unfound.some(e => covers(e, c)));

  return [
    missing.length && point('must', missing, 'No reference for this',
      `${names(missing)} ${missing.length === 1 ? 'has' : 'have'} no entry in your references. FYPro didn’t add ${missing.length === 1 ? 'it' : 'them'} and hasn’t checked ${missing.length === 1 ? 'it exists' : 'they exist'}.`,
      'Find the work and add it from the Sources panel. If you can’t find it, take the citation and its claim out.'),
    lost.length && point('could', lost, 'Check this source exists',
      `We couldn’t find ${names(lost)} in the research indexes we search. Many Nigerian journals, theses and reports aren’t listed there, so this doesn’t mean it is wrong.`,
      'Open the work itself and check the authors, year and title against your reference.'),
  ].filter(Boolean);
}
