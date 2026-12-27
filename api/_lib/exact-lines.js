// The exact words in a paper that stand behind each citation in a draft, so the student can check it in one look.
// The AI points to them. Code makes sure they really are in the paper, and copies them from there.
import { findQuote, sentences } from './quote.js';
import { titleKey } from './repeats.js';

const NEEDS_MS = 4000;
const WAIT_MS = 16000;
const LONGEST = 420;

const CITED = /\[P(\d+)\]/g;
const citedIn = text => [...text.matchAll(CITED)].map(m => Number(m[1]));
const partsOf = b => (b?.type === 'heading' ? [] : b?.type === 'list' ? b.items ?? [] : [b?.text ?? '']);
const words = text => new Set(text.toLowerCase().replace(/\[[^\]]*\]/g, ' ').match(/\d+(?:\.\d+)?|\p{L}{4,}/gu) ?? []);

/** The quote as the paper has it, or null when it isn't there. `inside` is false when it comes from the summary. */
export function lineIn(paper, quote) {
  const asked = String(quote ?? '').trim();
  if (asked.split(/\s+/).length < 4 || asked.length > LONGEST) return null;
  for (const [text, inside] of [...(paper?.passages ?? []).map(p => [p, true]), [paper?.abstract, false]]) {
    const at = findQuote(text, asked);
    if (at) return { quote: text.slice(at.from, at.to).replace(/\s+/g, ' ').trim(), inside };
  }
  return null;
}

/**
 * @param {Array} blocks - the draft, citing papers as [P1]
 * @param {Array} papers - with abstract and passages
 * @param {{ ask: Function, timeLeft: Function, show: Function }} tools - show = how a paper is written out for the AI
 * @returns {Promise<Array<{ said, title, quote, inside }>|null>} one for each paper a sentence cites, quote null
 *   when the paper has no such line. Null when nobody looked
 */
export async function exactLines(blocks, papers, { ask, timeLeft, show }) {
  const said = blocks.flatMap(partsOf).flatMap(sentences).filter(s => citedIn(s).some(n => papers[n - 1]));
  if (!said.length) return [];
  if (timeLeft() < NEEDS_MS) return null;
  const cited = [...new Set(said.flatMap(citedIn))].filter(n => papers[n - 1]);
  const answers = await ask(`PAPERS\n${cited.map(n => `[P${n}] ${show(papers[n - 1])}`).join('\n\n')}\n\nSENTENCES\n${said.map((s, i) => `${i + 1}. ${s.trim()}`).join('\n')}`, Math.min(WAIT_MS, timeLeft()));
  if (!answers) return null;
  const number = a => Number(String(a?.paper ?? '').replace(/^\[?P/i, '').replace(/\]$/, ''));
  return said.flatMap((sentence, i) => [...new Set(citedIn(sentence))].filter(n => papers[n - 1]).map(n => {
    const line = answers.filter(a => Number(a?.n) === i + 1 && number(a) === n).map(a => lineIn(papers[n - 1], a.quote)).find(Boolean);
    return { said: sentence, title: papers[n - 1].title, ...(line ?? { quote: null }) };
  }));
}

/**
 * One entry for each citation in the finished draft, in reading order, null where no line was found. A sentence may
 * have been corrected since its line was found, so it is matched by its words and not letter for letter.
 */
export function placeLines(blocks, sources, found) {
  return blocks.flatMap(partsOf).flatMap(sentences).flatMap(s => citedIn(s).map(n => {
    const own = words(s);
    const alike = f => { const theirs = words(f.said); return [...own].filter(w => theirs.has(w)).length / Math.max(own.size, theirs.size, 1); };
    const best = found.filter(f => titleKey(f.title) === titleKey(sources[n - 1]?.title)).map(f => ({ f, score: alike(f) })).sort((a, b) => b.score - a.score || Boolean(b.f.quote) - Boolean(a.f.quote))[0];
    // A sentence with no line of its own never borrows one from a sentence like it.
    return best?.f.quote && best.score >= 0.5 ? { quote: best.f.quote, inside: best.f.inside } : null;
  }));
}
