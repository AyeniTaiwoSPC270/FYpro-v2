// What "must fix" and "ready" mean, and what a tool remembers from its last check.
// The reviewer and the AI Supervisor share it, on the server and in the browser, so it holds no prompts and no keys.
import { findPlaceholders } from './placeholders.js';
import { findQuote, sentenceRange, sentences } from './quote.js';
import { nearCopies } from './repeats.js';
import { checkSums, disproved } from './sums.js';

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
/** The other chapters that are not as they were at the last check. */
export const changedChapters = (others, seenOthers) => (seenOthers ? (others ?? []).filter(o => !seenOthers.includes(fingerprint(plain(o.text)))) : []);

/**
 * Tells whether a new point is the student's doing: it is about a line they changed, or a changed line caused it.
 * Once work has been checked, only these can hold it back. Anything else is something we missed.
 */
function changeFinder(text, seen, others = [], seenOthers = null) {
  const marks = new Set(seen);
  const touched = (where, quote) => {
    const at = quote && findQuote(where, quote);
    if (!at) return false;
    const r = sentenceRange(where, at);
    return everySentence(where.slice(r.from, r.to)).some(s => !marks.has(fingerprint(plain(s))));
  };
  // Another chapter that changed can cause a problem in this one.
  const changedOthers = changedChapters(others, seenOthers);
  return item => touched(text, item.quote) || touched(text, item.from_edit) || changedOthers.some(o => Boolean(item.from_edit && findQuote(o.text, item.from_edit)));
}

/**
 * The AI sometimes calls a point fixed when nothing about it has changed. It counts when the line it was about is gone or
 * changed, or when the AI shows the changed line that settled it ("by").
 */
function reallyFixed(item, verdict, text, seen, others = [], seenOthers = null) {
  if (item.closed || typeof verdict?.by !== 'string' || !text || !seen?.length) return true;
  if (!item.quote || !findQuote(text, item.quote)) return true;
  const changed = changeFinder(text, seen, others, seenOthers);
  if (changed({ quote: item.quote }) || changed({ from_edit: verdict.by })) return true;
  const now = new Set(sentenceMarks(text));
  return /^removed\b/i.test(verdict.by.trim()) && seen.some(m => !now.has(m));
}

/** What an open point says now. Its words only change when the line it was about did, and then to say what is left. */
const whatIsLeft = (verdict, was, gone) => (gone && typeof verdict?.left === 'string' && verdict.left.trim() ? `Part of this is fixed. ${verdict.left.trim().slice(0, 500)}` : was);

/** True when the text is a later version of the work these fingerprints came from. */
export function sameWork(text, seen) {
  const now = sentenceMarks(text);
  const before = new Set(seen);
  const smaller = Math.min(now.length, before.size);
  return smaller > 0 && now.filter(m => before.has(m)).length / smaller >= 0.3;
}

/** True when most of the text has not been read before, so it gets the careful first read. */
export function mostlyNew(text, seen) {
  if (!seen?.length) return true;
  const before = new Set(seen);
  const now = sentenceMarks(text);
  return now.filter(m => before.has(m)).length < now.length / 2;
}

const wordsOf = p => new Set(`${p.title} ${p.body ?? p.detail ?? ''}`.toLowerCase().match(/[a-z0-9%]{4,}/g) ?? []);

/** Two points about the same thing, judged by their words. */
export function alike(a, b) {
  const [x, y] = [wordsOf(a), wordsOf(b)];
  const shared = [...x].filter(w => y.has(w)).length;
  return shared / Math.max(1, Math.min(x.size, y.size)) >= 0.4;
}
// An open point that comes back under another name. A serious one is only dropped for another must, so nothing serious gets lost.
const listedAlready = (item, open) => open.some(o => (isMust(o) || !(isMust(item) || item.late)) && alike(o, item));

const mustFirst = items => [...items.filter(isMust), ...items.filter(i => i.late && !isMust(i)), ...items.filter(i => !i.late && !isMust(i))];

/** What the AI said about each point from last time: a map from its number to { now, quote, by, left }. */
function verdictsOf(parsed) {
  const list = Array.isArray(parsed?.last) ? parsed.last : [];
  return new Map(list.filter(v => v?.now === 'fixed' || v?.now === 'open').map(v => [Number(v.n), v]));
}

/** The points from last time that the AI is asked about, in the order it is given them. Repeats are settled in code. */
export const pointsToRecheck = last => (last?.items ?? []).filter(i => i.kind !== 'repeat' && i.kind !== 'good' && !i.gaps && !i.cites);

const COUNTS = /\b(?:one|two|three|four|five|six|seven|eight|\d+)\s+(?:[\w-]+\s+){0,2}(?:things?|points?|problems?|issues?|faults?|fixes|gaps?)\b|\bfix (?:those|these|both)\b/i;

/** Gaps a draft left for the student, and placeholders they left themselves. Counted here, because no work with one in it is ready. */
export function gapComment(text) {
  const gaps = findPlaceholders(text);
  if (!gaps.length) return null;
  return {
    quote: gaps[0].words, kind: 'problem', level: 'must', gaps: true,
    title: gaps.length === 1 ? 'Fill in the gap' : `Fill in ${gaps.length} gaps`,
    body: gaps.length === 1 ? 'This is still waiting for something only you can add.' : 'Some places here are still waiting for things only you can add. This is the first one.',
    fix: 'Replace it with your own fact, figure or source, or take the sentence out.',
  };
}

/** The same for a project review, which names what it found because the student may be reading it beside a Word file. */
function unfilled(text) {
  const gap = gapComment(text);
  if (!gap) return null;
  const names = [...new Set(findPlaceholders(text).map(g => g.words))];
  const shown = names.slice(0, 3).map(n => `“${n.slice(0, 80)}”`);
  const list = names.length > 3 ? `${shown.join(', ')} and ${names.length - 3} more` : [shown.slice(0, -1).join(', '), shown.at(-1)].filter(Boolean).join(' and ');
  return { title: gap.title, detail: `${list} ${names.length === 1 ? 'is a placeholder, not a real detail' : 'are placeholders, not real details'}. A supervisor will send this back.`, fix: 'Put in the real detail. If you don’t have it yet, get it before you submit. Never make one up.', quote: gap.quote, level: 'must', gaps: true };
}

/**
 * Joins a fresh check of a chapter to the last one. What was open stays open in the same words until it is fixed. The list is
 * locked after the first check: a new must-fix has to come from something the student changed. One that doesn't is something we
 * missed. It is shown as that ("late") and does not hold the chapter back.
 * @param {{ summary: string, comments: object[] }} review - the fresh check, already cleaned
 * @param {object|null} parsed - the AI's raw answer, for what it said about the last check
 * @param {{ items?: object[], seen?: string[] }|null} last - the last check. An item with "closed" was marked done by the
 *   student, and "final" means they closed it a second time, so it is not raised again.
 * @param {{ text: string }[]} [others] - the other chapters, as they were sent
 * @returns {{ summary: string, comments: object[], fixed: string[], ready: boolean, seen: string[], seenOthers: string[] }}
 */
export function joinChecks(review, parsed, text, last = null, others = [], cites = []) {
  const theirDoing = changeFinder(text, last?.seen ?? [], others, last?.seenOthers);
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
    if ((verdict?.now ?? (there || !item.quote ? 'open' : 'fixed')) === 'fixed' && reallyFixed(item, verdict, text, last?.seen, others, last?.seenOthers)) { fixed.push(item.title); settled.push(item); return; }
    if (item.closed && (item.final || !isMust(item))) { settled.push(item); return; }
    carry({ ...item, body: whatIsLeft(verdict, item.body, !there) }, there ? item.quote : sentenceAt(verdict?.quote) ? verdict.quote : '');
  });
  for (const item of (last?.items ?? []).filter(i => i.kind === 'repeat')) {
    if (!sentenceAt(item.quote) || !sentenceAt(item.other)) fixed.push(item.title);
    else if (item.closed) settled.push(item);
    else carry(item, item.quote);
  }
  if ((last?.items ?? []).some(i => i.gaps) && !gapComment(text)) fixed.push('Fill in the gaps');
  // Citations are counted afresh by code each time, like gaps.
  for (const old of (last?.items ?? []).filter(i => i.cites)) if (!cites.some(c => c.title === old.title)) fixed.push(old.title);

  const same = (a, b) => key(a.title) === key(b.title) || (sentenceAt(a.quote) !== null && sentenceAt(a.quote) === sentenceAt(b.quote));
  const fresh = review.comments.map(({ from_edit, ...c }) => {
    delete c.logic;
    delete c.added;
    const theirs = !last || theirDoing({ ...c, from_edit });
    return isMust(c) && !theirs ? { ...c, level: 'could', late: true } : c;
  }).filter(c => {
    if (!last) return true;
    if (open.some(o => (c.kind === 'repeat' ? untouched(c.quote) : same(o, c)))) return false;
    if (c.kind === 'good') return true;
    if (c.kind !== 'repeat' && listedAlready(c, open)) return false;
    if (settled.some(s => same(s, c)) && !isMust(c)) return false;
    return c.late || !untouched(c.quote) || isMust(c);
  });
  const gap = gapComment(text);
  const inGap = c => gap && findPlaceholders(c.quote).length > 0;
  const all = [...open, ...fresh].filter(c => !inGap(c));
  const points = mustFirst([...(gap ? [gap] : []), ...cites, ...all.filter(c => c.kind !== 'good' && c.kind !== 'repeat')]).slice(0, MAX_POINTS);
  const comments = [...points, ...all.filter(c => c.kind === 'repeat'), ...all.filter(c => c.kind === 'good').slice(0, 1)];
  // The summary comes from the main reader, who knows nothing about gaps or what the logic check found.
  const blocking = comments.filter(isMust);
  const unknown = blocking.length > 0 && !blocking.some(c => c.still || review.comments.some(r => !r.logic && !r.added && isMust(r) && r.title === c.title));
  // "Ready" and "fix this first" can't stand side by side.
  const calm = () => sentences(review.summary).filter(s => !/\b(?:fix|must|first|before)\b/i.test(s)).join('').trim();
  const count = `${blocking.length === 1 ? 'One thing' : `${blocking.length} things`} must change before this chapter is ready. Start with “${blocking[0]?.title}”.`;
  // The other readers add to the list, so "two things to fix" in the reader's own words may not match it.
  const counts = x => COUNTS.test(x) && !/\b(?:earlier|closed?s?|now)\b/i.test(x);
  const uncounted = sentences(review.summary).filter(x => !counts(x)).join('').trim();
  const summary = blocking.length === 0 ? calm() : unknown ? count : sentences(review.summary).some(counts) ? [uncounted, count].filter(Boolean).join(' ') : review.summary;
  return { summary, comments, fixed: [...new Set(fixed)], ready: !comments.some(isMust), seen: sentenceMarks(text), seenOthers: others.map(o => fingerprint(plain(o.text))) };
}

const GRADES = ['Distinction', 'Merit', 'Pass', 'Fail'];
const words = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const objects = list => (Array.isArray(list) ? list : []).filter(i => i && typeof i === 'object' && words(i.title, 200));

// "68%" → 68, and null when there is no number in it.
const scoreOf = value => { const n = /\d+(?:\.\d+)?/.exec(String(value ?? '')); return n ? Number(n[0]) : null; };

const gradeFor = score => (score >= 70 ? 'Distinction' : score >= 60 ? 'Merit' : score >= 50 ? 'Pass' : 'Fail');

// The AI moves a mark by one or two however much was fixed. So a mark also climbs towards this one as the must-fix points
// go: half of them fixed is half the way. It stops at a strong Merit. Only the AI's own reading can call work a Distinction.
const CLEAN_SCORE = 68;
function earnedScore(was, before, left) {
  if (was === null || was >= CLEAN_SCORE || !before || left >= before) return null;
  return Math.round(was + (CLEAN_SCORE - was) * (before - left) / before);
}
const stillToDo = left => (left.length === 0 ? 'Nothing that must change is left.' : `${left.length === 1 ? 'One thing' : `${left.length} things`} must still change, starting with “${left[0].title}”.`);

// The AI's sentence about its mark is written before the placeholders and the second reader's points are added, so it can say
// nothing is left when something is. That claim is taken out, and what must change is put after it.
const NOTHING_LEFT = /(?:[,;]?\s*\b(?:so|and|with|but|leaving)\b)?[,;]?\s*\b(?:there (?:is|are) )?(?:nothing\b[^.,;]*\b(?:must|remains?|left|outstanding)\b|no (?:[\w-]+ ){0,3}(?:problems?|issues?|points?|faults?|fixes)\b(?! statement))[^.,;]*/gi;
function whyWith(sentence, left) {
  const kept = sentences(words(sentence, 1000)).filter(x => !/\bdistinction\b/i.test(x)).map(x => x.replace(NOTHING_LEFT, '')).filter(x => /\w/.test(x)).join('').trim();
  const count = `${left.length === 1 ? 'One thing' : `${left.length} things`} must change before you submit, starting with “${left[0].title}”.`;
  return [kept, count].filter(Boolean).join(' ');
}

// The AI often reads past a paragraph that comes back in a later chapter, so it is looked for without AI.
function usedTwice(text, found) {
  if (!text || found.some(w => /\brepeat|\btwice\b|\bduplicat/i.test(`${w.title} ${w.detail}`))) return [];
  const paragraphs = text.split(/\n+/).map(p => p.trim());
  const pair = nearCopies(paragraphs)[0];
  if (!pair) return [];
  const start = p => `“${p.split(/\s+/).slice(0, 12).join(' ')}...”`;
  const quote = sentences(paragraphs[pair.second])[0]?.trim() ?? '';
  return [{
    title: 'Same paragraph used twice', level: 'could', quote: quote.length <= 400 && findQuote(text, quote) ? quote : '',
    detail: `Two paragraphs say nearly the same thing in the same words. One begins ${start(paragraphs[pair.first])} and the other begins ${start(paragraphs[pair.second])}`,
    fix: 'Keep it where it matters most. In the other place, refer back to it in half a sentence or take it out.',
  }];
}

/**
 * Puts a project review in order: must-fix first, a safe number of points, and what became of the last review's points.
 * The list is locked after the first review, in the same way as joinChecks. The score can't go down unless the student's own
 * changes brought in something that must be fixed, and it goes up as the must-fix points are fixed (earnedScore).
 * @param {object} parsed - the AI's answer
 * @param {object|null} last - the last review of this project, if there was one
 * @param {{ text?: string|null, missed?: object[] }} [more] - the text of the document when we have it, and what the second
 *   reader found that the first did not
 */
export function tidyReview(parsed, last = null, { text = null, missed = [] } = {}) {
  if (!parsed || typeof parsed !== 'object' || !parsed.grade) return parsed;
  const review = { ...parsed };
  delete review.last;
  delete review.same_work;
  const before = objects(last?.weaknesses).slice(0, MAX_POINTS);
  const claimed = objects(parsed.weaknesses);
  const checked = checkSums(claimed);
  const known = Boolean(text && last?.seen?.length); // we can see for ourselves what changed
  const again = known ? sameWork(text, last.seen) : before.length > 0 && parsed.same_work === true && Array.isArray(parsed.last) && parsed.last.length > 0;
  const theirDoing = known ? changeFinder(text, last.seen) : () => true;
  const found = [...checked, ...missed.map(m => ({ ...m, detail: m.body, level: 'must' }))].map(w => {
    const quote = words(w.quote, 400);
    return { title: words(w.title, 120), detail: words(w.detail, 900), fix: words(w.fix, 500), quote: text && !findQuote(text, quote) ? '' : quote, level: w.level === 'could' || !breaksRule(w) ? 'could' : 'must', from_edit: words(w.from_edit, 400) };
  });
  if (!again) found.push(...usedTwice(text, found));
  const stillThere = quote => Boolean(quote && (!text || findQuote(text, quote)));
  const gap = unfilled(text);
  const open = [];
  const fixed = [];
  if (again) {
    const verdicts = verdictsOf(parsed);
    before.forEach((item, i) => {
      if (item.gaps) { if (!gap) fixed.push('Fill in the gaps'); return; } // counted again below
      if (disproved(item)) return; // we were wrong about this one, so there is nothing to fix
      const verdict = verdicts.get(i + 1);
      if (verdict?.now === 'fixed' && (!known || reallyFixed(item, verdict, text, last.seen))) fixed.push(item.title);
      else open.push({ title: item.title, detail: whatIsLeft(verdict, item.detail, Boolean(item.quote) && !stillThere(item.quote)), fix: item.fix, quote: stillThere(item.quote) ? item.quote : words(verdict?.quote, 400), level: isMust(item) ? 'must' : 'could', ...(item.late && { late: true }), still: true });
    });
  }
  const named = new Set([...open.map(o => key(o.title)), ...fixed.map(key)]);
  const fresh = found.filter(w => !again || (!named.has(key(w.title)) && (w.level === 'must' || w.from_edit)))
    .map(({ from_edit, ...w }) => (again && isMust(w) && !theirDoing({ ...w, from_edit }) ? { ...w, level: 'could', late: true } : w))
    .filter(w => !again || !listedAlready(w, open));
  const worse = !again || fresh.some(isMust);
  const [was, now] = [scoreOf(last?.score_estimate), scoreOf(parsed.score_estimate)];
  const hold = !worse && was !== null && now !== null && now < was && GRADES.includes(last.grade);
  const parts = list => (Array.isArray(list) ? list : []).map(part => words(part, 200)).filter(Boolean);
  const listed = new Set(parts(last?.missing_parts).map(key));
  const inGap = w => gap && findPlaceholders(w.quote).length > 0;
  const weaknesses = mustFirst([...(gap ? [gap] : []), ...[...open, ...fresh].filter(w => !inGap(w))]).slice(0, MAX_POINTS);
  const mark = hold ? { grade: last.grade, score_estimate: words(last.score_estimate, 40) } : { grade: parsed.grade, score_estimate: parsed.score_estimate };
  const left = weaknesses.filter(isMust);
  const sorted = before.filter(item => isMust(item) && (item.gaps ? !gap : fixed.includes(item.title))).length;
  const earned = again && parsed.grade !== 'Fail' ? earnedScore(was, before.filter(isMust).length, left.length) : null;
  const raise = sorted > 0 && earned !== null && earned > (scoreOf(mark.score_estimate) ?? 0);
  if (raise) Object.assign(mark, { grade: gradeFor(earned), score_estimate: `${earned}%` });
  // Work a supervisor would send back is not a Distinction yet. One we already gave is not taken back unless something new is wrong.
  const given = again && last?.grade === 'Distinction' && before.some(isMust) && !fresh.some(isMust);
  const capped = left.length > 0 && !given && mark.grade === 'Distinction';
  if (capped) Object.assign(mark, { grade: gradeFor(CLEAN_SCORE), score_estimate: `${CLEAN_SCORE}%` });
  const unknown = left.some(w => w.gaps || (!w.still && !claimed.some(c => key(c.title) === key(w.title))));
  // The AI's sentence was written for its own mark, and may still talk about a sum that turned out to be right.
  const why = raise ? `Up from ${was}%. You fixed ${sorted} ${sorted === 1 ? 'point' : 'points'} that had to change. ${stillToDo(left)}` : checked.length < claimed.length ? stillToDo(left) : unknown || capped ? whyWith(parsed.grade_justification, left) : null;
  return {
    ...review,
    ...mark,
    ...(why && { grade_justification: why }),
    ...(again && { missing_parts: parts(parsed.missing_parts).filter(part => listed.has(key(part))) }),
    strengths: objects(parsed.strengths).slice(0, 5),
    weaknesses, fixed,
    ready: !weaknesses.some(isMust) && mark.grade !== 'Fail',
    ...(text && { seen: sentenceMarks(text) }),
  };
}

/** The answer a review must come back in. Used by all three ways a draft can arrive. */
/**
 * A review that ran out of room before its last bracket. Everything that was finished is kept. The weaknesses come before the
 * strengths and questions, so those are what goes missing.
 * @returns {object|null} null when too little was written to stand behind
 */
export function rescueReview(raw) {
  const text = String(raw ?? '');
  const open = [];
  let quoted = false;
  let safe = null; // where the last finished piece ends, and what still has to be closed there
  let listed = false; // the weaknesses are all there
  const from = text.indexOf('{');
  for (let i = from; i >= 0 && i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '\\') i++; else if (ch === '"') quoted = false; continue; }
    if (ch === '"') quoted = true;
    else if (ch === '{' || ch === '[') open.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') {
      open.pop();
      if (open.length === 1 && ch === ']' && text.slice(0, i).includes('"weaknesses"')) listed = true;
      if (open.length === 1 || open.length === 2) safe = { end: i + 1, close: [...open].reverse().join('') };
    }
  }
  if (!safe) return null;
  try {
    const review = JSON.parse(text.slice(from, safe.end) + safe.close);
    if (!review.grade || !Array.isArray(review.weaknesses) || !(listed || review.weaknesses.some(isMust))) return null;
    return { ...review, strengths: review.strengths ?? [], examiner_questions: review.examiner_questions ?? [], cut_short: true };
  } catch { return null; }
}

export const REVIEW_SHAPE = `{
  "same_work": true | false,
  "last": [{"n": 1,"now": "fixed" | "open","quote": "Only when it is open and its line has changed: the line it is about now","by": "Only when it is fixed: the changed or added line that fixed it, copied exactly, or 'removed' when they took the problem out. Empty when nothing they changed fixed it","left": "Only when it is open and they fixed part of it: what is still wrong now, in one sentence"}],
  "grade": "Distinction" | "Merit" | "Pass" | "Fail",
  "grade_justification": "One sentence explaining the grade, naming specific things in the document",
  "score_estimate": "Numeric estimate, e.g. '68%'",
  "weaknesses": [{"working": "Only when you say a figure is wrong: the sum in figures and signs alone, such as (12+8)/40*100. Otherwise leave it out","stated": "The figure the document gives for that sum. Otherwise leave it out","rule": "contradiction" | "wrong" | "sum" | "source" | "missing" | "method" | "none","level": "must" | "could","title": "5 words or fewer","detail": "What exactly is wrong and where, naming it","fix": "One sentence telling the student what to do","quote": "The one sentence to change, copied exactly from the document. When something is missing, the sentence it should follow","from_edit": "The changed line that caused this, copied exactly, or empty"}],
  "missing_parts": ["A part this chapter should have and does not"],
  "strengths": [{"title": "5 words or fewer","detail": "What exactly was done well, naming it"}],
  "examiner_questions": [{"number": 1,"question": "Specific question from the document","target": "The section or gap it comes from"}]
}
Leave out "same_work", "last" and "from_edit" when you were not shown a last review.`;
