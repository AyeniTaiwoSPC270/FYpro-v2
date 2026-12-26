// What "must fix" and "ready" mean, and what a tool remembers from its last check.
// The reviewer and the AI Supervisor share it, on the server and in the browser, so it holds no prompts and no keys.
import { findQuote, sentenceRange, sentences } from './quote.js';

export const MAX_POINTS = 10;

/** Comments saved before December 2026 have no level. The ones that asked for a change count as must-fix. */
export const isMust = item => (item?.level ? item.level === 'must' : item?.kind === undefined || item.kind === 'problem' || item.kind === 'source');

// The AI has to name the rule a must-fix breaks. When it can't, the point was a matter of taste.
const RULES = ['contradiction', 'wrong', 'sum', 'source', 'missing', 'method'];
export const breaksRule = item => item?.rule === undefined || RULES.includes(item.rule);

/** A short fingerprint. Not for security, only to see whether something changed. */
export function fingerprint(text) {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36).slice(-3);
}

// Citation numbers move when a source is added somewhere else, so they are not a change.
const plain = sentence => sentence.replace(/\[\d+(?:\s*[,-]\s*\d+)*\]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const everySentence = text => String(text ?? '').split(/\n+/).flatMap(sentences).map(s => s.trim()).filter(s => plain(s));

/** One fingerprint for each sentence, so the next check knows what the student has changed without keeping a second copy. */
export const sentenceMarks = text => [...new Set(everySentence(text).map(s => fingerprint(plain(s))))];

/** The sentences that were not there at the last check. */
export function changedSentences(text, seen) {
  const marks = new Set(seen);
  return everySentence(text).filter(s => !marks.has(fingerprint(plain(s))));
}

const key = title => String(title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const mustFirst = items => [...items.filter(isMust), ...items.filter(i => !isMust(i))];

/** What the AI said about each point from last time: a map from its number to { now, quote }. */
function verdictsOf(parsed) {
  const list = Array.isArray(parsed?.last) ? parsed.last : [];
  return new Map(list.filter(v => v?.now === 'fixed' || v?.now === 'open').map(v => [Number(v.n), v]));
}

/** The points from last time that the AI is asked about, in the order it is given them. Repeats are settled in code. */
export const pointsToRecheck = last => (last?.items ?? []).filter(i => i.kind !== 'repeat' && i.kind !== 'good' && !i.gaps);

const GAP = /\[(?:your|add a source|insert|confirm)\b[^\]]*\]/gi;

/** Gaps a draft left for the student. Counted here, because no chapter with one in it is ready. */
export function gapComment(text) {
  const gaps = [...String(text ?? '').matchAll(GAP)];
  if (!gaps.length) return null;
  return {
    quote: gaps[0][0], kind: 'problem', level: 'must', gaps: true,
    title: gaps.length === 1 ? 'Fill in the gap' : `Fill in ${gaps.length} gaps`,
    body: gaps.length === 1 ? 'This is still waiting for something only you can add.' : 'The square brackets in this chapter are still waiting for things only you can add. This is the first one.',
    fix: 'Replace it with your own fact, figure or source, or take the sentence out.',
  };
}

/**
 * Joins a fresh check of a chapter to the last one. What was open stays open in the same words until it is fixed. In text the
 * student has not touched, only something that must be fixed is added.
 * @param {{ summary: string, comments: object[] }} review - the fresh check, already cleaned
 * @param {object|null} parsed - the AI's raw answer, for what it said about the last check
 * @param {{ items?: object[], seen?: string[] }|null} last - the last check. An item with "closed" was marked done by the
 *   student, and "final" means they closed it a second time, so it is not raised again.
 * @returns {{ summary: string, comments: object[], fixed: string[], ready: boolean, seen: string[] }}
 */
export function joinChecks(review, parsed, text, last = null) {
  const seen = new Set(last?.seen ?? []);
  const sentenceAt = quote => { const at = quote && findQuote(text, quote); if (!at) return null; const r = sentenceRange(text, at); return text.slice(r.from, r.to); };
  const untouched = quote => { const s = sentenceAt(quote); return s !== null && everySentence(s).every(x => seen.has(fingerprint(plain(x)))); };
  const open = [];
  const fixed = [];
  const settled = []; // points the student has decided on, or that are fixed
  const verdicts = verdictsOf(parsed);
  const carry = (item, quote) => { open.push({ ...item, closed: undefined, final: undefined, quote, still: true }); };

  pointsToRecheck(last).forEach((item, i) => {
    const verdict = verdicts.get(i + 1);
    const there = sentenceAt(item.quote);
    if ((verdict?.now ?? (there || !item.quote ? 'open' : 'fixed')) === 'fixed') { fixed.push(item.title); settled.push(item); return; }
    if (item.closed && (item.final || !isMust(item))) { settled.push(item); return; }
    carry(item, there ? item.quote : sentenceAt(verdict?.quote) ? verdict.quote : '');
  });
  for (const item of (last?.items ?? []).filter(i => i.kind === 'repeat')) {
    if (!sentenceAt(item.quote) || !sentenceAt(item.other)) fixed.push(item.title);
    else if (item.closed) settled.push(item);
    else carry(item, item.quote);
  }
  if ((last?.items ?? []).some(i => i.gaps) && !gapComment(text)) fixed.push('Fill in the gaps');

  const same = (a, b) => key(a.title) === key(b.title) || (sentenceAt(a.quote) !== null && sentenceAt(a.quote) === sentenceAt(b.quote));
  const fresh = review.comments.flatMap(({ logic, ...c }) => {
    // The logic check reads on its own and finds something else each time. It read these lines before, so what it finds in
    // them now is shown, but it does not hold the chapter back.
    if (!logic || !last || !untouched(c.quote)) return [c];
    return [{ ...c, level: 'could', late: true }];
  }).filter(c => {
    if (!last) return true;
    if (open.some(o => (c.kind === 'repeat' ? untouched(c.quote) : same(o, c)))) return false;
    if (c.kind === 'good') return true;
    if (settled.some(s => same(s, c)) && !(isMust(c) && !untouched(c.quote))) return false;
    return c.late || !untouched(c.quote) || isMust(c);
  }).map(c => { const kept = { ...c }; delete kept.late; return kept; });
  const gap = gapComment(text);
  const inGap = c => gap && new RegExp(GAP.source, 'i').test(c.quote);
  const all = [...open, ...fresh].filter(c => !inGap(c));
  const points = mustFirst([...(gap ? [gap] : []), ...all.filter(c => c.kind !== 'good' && c.kind !== 'repeat')]).slice(0, MAX_POINTS);
  const comments = [...points, ...all.filter(c => c.kind === 'repeat'), ...all.filter(c => c.kind === 'good').slice(0, 1)];
  // The summary comes from the main reader, who knows nothing about gaps or what the logic check found.
  const blocking = comments.filter(isMust);
  const unknown = blocking.length > 0 && !blocking.some(c => c.still || review.comments.some(r => !r.logic && isMust(r) && r.title === c.title));
  // "Ready" and "fix this first" can't stand side by side.
  const calm = () => sentences(review.summary).filter(s => !/\b(?:fix|must|first|before)\b/i.test(s)).join('').trim();
  const summary = blocking.length === 0 ? calm() : unknown ? `${blocking.length === 1 ? 'One thing' : `${blocking.length} things`} must change before this chapter is ready. Start with “${blocking[0].title}”.` : review.summary;
  return { summary, comments, fixed: [...new Set(fixed)], ready: !comments.some(isMust), seen: sentenceMarks(text) };
}

const words = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const objects = list => (Array.isArray(list) ? list : []).filter(i => i && typeof i === 'object' && words(i.title, 200));

/**
 * Puts a project review in order: must-fix first, a safe number of points, and what became of the last review's points.
 * @param {object} parsed - the AI's answer
 * @param {object|null} last - the last review of this project, if there was one
 */
export function tidyReview(parsed, last = null) {
  if (!parsed || typeof parsed !== 'object' || !parsed.grade) return parsed;
  const review = { ...parsed };
  delete review.last;
  delete review.same_work;
  const before = objects(last?.weaknesses).slice(0, MAX_POINTS);
  const again = before.length > 0 && parsed.same_work === true && Array.isArray(parsed.last) && parsed.last.length > 0;
  const found = objects(parsed.weaknesses).map(w => ({ title: words(w.title, 120), detail: words(w.detail, 900), fix: words(w.fix, 500), level: w.level === 'could' || !breaksRule(w) ? 'could' : 'must', ...(w.from_edit === true && { edit: true }) }));
  const open = [];
  const fixed = [];
  if (again) {
    const verdicts = verdictsOf(parsed);
    before.forEach((item, i) => {
      if (verdicts.get(i + 1)?.now === 'fixed') fixed.push(item.title);
      else open.push({ title: item.title, detail: item.detail, fix: item.fix, level: isMust(item) ? 'must' : 'could', still: true });
    });
  }
  const known = new Set([...open.map(o => key(o.title)), ...fixed.map(key)]);
  const fresh = found.filter(w => !again || (!known.has(key(w.title)) && (w.level === 'must' || w.edit))).map(({ title, detail, fix, level }) => ({ title, detail, fix, level }));
  const weaknesses = mustFirst([...open, ...fresh]).slice(0, MAX_POINTS);
  return {
    ...review,
    strengths: objects(parsed.strengths).slice(0, 5),
    weaknesses, fixed,
    ready: !weaknesses.some(isMust) && parsed.grade !== 'Fail',
  };
}

/** The answer a review must come back in. Used by all three ways a draft can arrive. */
export const REVIEW_SHAPE = `{
  "same_work": true | false,
  "last": [{"n": 1,"now": "fixed" | "open"}],
  "grade": "Distinction" | "Merit" | "Pass" | "Fail",
  "grade_justification": "One sentence explaining the grade, naming specific things in the document",
  "score_estimate": "Numeric estimate, e.g. '68%'",
  "strengths": [{"title": "5 words or fewer","detail": "What exactly was done well, naming it"}],
  "weaknesses": [{"rule": "contradiction" | "wrong" | "sum" | "source" | "missing" | "method" | "none","level": "must" | "could","title": "5 words or fewer","detail": "What exactly is wrong and where, naming it","fix": "One sentence telling the student what to do","from_edit": true | false}],
  "missing_parts": ["A part this chapter should have and does not"],
  "examiner_questions": [{"number": 1,"question": "Specific question from the document","target": "The section or gap it comes from"}]
}
Leave out "same_work", "last" and "from_edit" when you were not shown a last review.`;
