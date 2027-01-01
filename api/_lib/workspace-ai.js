// AI tools for the editor (/write), served by /api/ai?action=workspace.
//   mode 'review' → the AI Supervisor's comments on one chapter
//   mode 'draft'  → a first draft of one section, citing only papers we looked up
//   mode 'fix'    → new wording for the passage behind one comment
//   mode 'slides' → defence slides made from the chapters (/slides)
//   mode 'corrections' → the student's own supervisor's comments, sorted into a checklist
// Prompts are resolved here from ai-prompts.js; the browser only sends the student's work.

import { supabaseAdmin } from './supabase-admin.js';
import { rateLimitCheck } from './rate-limit.js';
import { checkDailyCap, checkUserCap } from './usage-tracker.js';
import { reserveRun, syncRunCount } from './run-reservation.js';
import { sendTelegramAlert, sendTelegramAlertOnce } from './telegram.js';
import { callAnthropic } from './anthropic-proxy.js';
import { extractModelJson } from './parse-model-json.js';
import { logServerGenerationFailure } from './generation-failure.js';
import { completeReference, fetchPapersForClaim, fetchPapersForValidation, fetchPapersForLitMap, topicParts, referenceExists } from './papers.js';
import { readPapers } from './paper-text.js';
import { CLAIM_CHECK_SYSTEM, REASONING_SYSTEM, SECOND_READ_SYSTEM, EXACT_LINES_SYSTEM, getWorkspaceSystemPrompt, chapterKind } from './ai-prompts.js';
import { isRefusal, REFUSAL_MESSAGE } from './claude-model.js';
import { validate, WorkspaceSchema } from './validate.js';
import { DAILY_LIMITS, WORKSPACE_LIMITS } from './free-limits.js';
import { generateTraceId, traceLog } from './trace.js';
import { findQuote, sentenceRange, sentences } from './quote.js';
import { isNearCopy, titleKey } from './repeats.js';
import { MAX_POINTS, breaksRule, changedChapters, changedSentences, isMust, joinChecks, mostlyNew, pointsToRecheck } from './ready.js';
import { secondReader } from './read-twice.js';
import { SEARCH_WORDS_SYSTEM, PAPER_CHOICE_SYSTEM, searchIdeas, ideasMessage, choiceMessage, usefulPapers } from './choose-papers.js';
import { checkSums } from './sums.js';
import { initialsLast } from './names.js';
import { exactLines, lineIn, placeLines } from './exact-lines.js';
import { citeFounders, clearFounders } from './founders.js';
import { citationPoints } from './citations.js';

const MODES = {
  review: { runKey: 'chapter_check', feature: 'ai-supervisor', maxTokens: 9000, effort: 'low' },
  draft:  { runKey: 'chapter_draft', feature: 'section-draft', maxTokens: 3000, effort: 'low' },
  fix:    { runKey: 'comment_fix',   feature: 'comment-fix',   maxTokens: 1500, effort: 'medium' },
  slides: { runKey: 'project_slides', feature: 'defence-slides', maxTokens: 7000, effort: 'low' },
  corrections: { runKey: 'supervisor_corrections', feature: 'supervisor-corrections', maxTokens: 7000, effort: 'low' },
};

const KINDS = ['problem', 'source', 'panel', 'good'];
const MAX_REPEATS = 5;
const MAX_REASONING = 3;
const MAX_CORRECTIONS = 40;
const MAX_PROBLEMS = 8;
const MAX_DOUBTS = 6;
const OTHER_CHAPTERS_CHARS = 120000; // about 30k tokens, which keeps us in the cheaper price band
// Drafting has to finish inside Vercel's 60 seconds: find papers, read them, then write.
const PAPER_WAIT_MS = 9000;
const PAPERS_AND_READING_MS = 18000;
const IDEAS_MS = 4000;
const CHOICE_MS = 6000;
const POOL = 26;    // papers looked at
const USED = 14;    // papers the writer sees
const FEW = 4;      // fewer than this and the student is told
const DRAFT_WAIT_MS = 41000;
// Then, with what is left, look for a source for each claim that has none.
const ALL_DONE_MS = 55000;
// A check of a long chapter needs longer: its thinking and its points share the room, and both take time.
const REVIEW_DONE_MS = 90000; // Cloudflare gives up on a silent reply at about 100 s
const REVIEW_WRITE_MS = 80000;
const FILL_NEEDS_MS = 9000;
const CLAIM_SEARCH_MS = 5000;
const CLAIM_CHECK_MS = 16000;
const REFERENCE_WAIT_MS = 3000;
const MAX_CLAIMS = 8;
// Last, read the draft again looking for mistakes.
const SECOND_READ_NEEDS_MS = 6000;
const SECOND_READ_MS = 18000;
const TRY_AGAIN_NEEDS_MS = 22000; // long enough to write the whole answer a second time
const REASONING_MS = 45000; // beside the Supervisor, not after it
export const ADD_SOURCE = '[add a source]';

const GAP = /\[add a source[^\]]*\]/i;
const GAPS = new RegExp(GAP.source, 'gi');

const within = (promise, ms, instead) => {
  let timer;
  return Promise.race([promise.catch(() => instead), new Promise(resolve => { timer = setTimeout(() => resolve(instead), Math.max(0, ms)); })]).finally(() => clearTimeout(timer));
};

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
/** Like str, but a long answer loses its last sentence rather than stopping in the middle of a word. */
export function whole(value, max) {
  const text = str(value, Infinity);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(...['. ', '? ', '! '].map(m => cut.lastIndexOf(m)));
  return end > 0 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

/** Highest number of runs this plan allows, or null when there is no lifetime limit. */
export function workspaceLimit(runKey, paidFeatures) {
  if (paidFeatures.includes('defense_pack') || paidFeatures.includes('express_defense')) return null;
  return WORKSPACE_LIMITS[runKey][paidFeatures.includes('student_pack') ? 'student_pack' : 'free'];
}

/**
 * Keeps only comments we can stand behind: a known kind, some text, and a quote
 * that really is in the chapter.
 * @param {Array|null} [reasoning] - comments from the reasoning check. They come first, and win over another comment on
 *   the same sentence.
 */
export function cleanReview(parsed, text, reasoning = null) {
  const seen = new Set();
  const sentenceAt = quote => { const at = findQuote(text, quote); return at && sentenceRange(text, at).from; };
  const conclusions = (reasoning ?? []).slice(0, MAX_REASONING).map(c => ({ ...c, kind: 'problem', level: c?.level === 'could' ? 'could' : 'must', logic: true }));
  const taken = new Set(conclusions.map(c => sentenceAt(str(c?.quote, 400))).filter(at => at !== null));
  const others = checkSums(parsed?.comments, 'body').filter(c => !taken.has(sentenceAt(str(c?.quote, 400))));
  const comments = [...conclusions, ...others]
    .map(c => ({
      quote: str(c?.quote, 400),
      kind:  KINDS.includes(c?.kind) ? c.kind : 'problem',
      level: c?.logic || breaksRule(c) ? c?.level : 'could',
      ...(c?.logic === true && { logic: true }),
      title: str(c?.title, 80),
      body:  str(c?.body, 600),
      fix:   str(c?.fix, 400),
      ...(str(c?.from_edit, 400) && { from_edit: str(c.from_edit, 400) }),
    }))
    .filter(c => {
      if (!c.title || !c.body || seen.has(c.quote) || !findQuote(text, c.quote)) return false;
      seen.add(c.quote);
      return true;
    })
    // Only a real fault or a missing source can hold a chapter back. A question the panel may ask can't.
    .map(c => ({ ...c, level: c.kind === 'panel' || c.kind === 'good' || c.level === 'could' ? 'could' : 'must' }))
    .sort((a, b) => isMust(b) - isMust(a))
    .slice(0, MAX_POINTS);
  // Two different paragraphs, both really there. Near copies are left to the browser, which finds them without AI.
  const paragraphs = String(text).split(/\n+/);
  const holding = quote => paragraphs.find(p => findQuote(p, quote));
  const repeats = (Array.isArray(parsed?.repeats) ? parsed.repeats : []).flatMap(r => {
    const [other, quote] = [str(r?.first, 400), str(r?.second, 400)];
    const [a, b] = [holding(other), holding(quote)];
    if (!a || !b || a === b || seen.has(quote) || isNearCopy(a, b)) return [];
    seen.add(quote);
    return [{ quote, other, kind: 'repeat', level: 'could', title: 'Says the same thing twice', body: str(r?.why, 300) || 'Another paragraph in this chapter makes the same points.', fix: '' }];
  }).slice(0, MAX_REPEATS);
  // The same repeat, raised again as an ordinary point.
  const again = c => c.level === 'could' && /\brepeat|\btwice\b|\balready (?:said|given|stated|made)\b/i.test(`${c.title} ${c.body}`)
    && repeats.some(r => [r.quote, r.other].some(q => holding(q) === holding(c.quote)));
  const plain = c => ({ ...c, title: noBrief(c.title), body: noBrief(c.body), fix: noBrief(c.fix) });
  return { summary: noBrief(str(parsed?.summary, 600)), comments: [...comments.filter(c => !again(c)).map(plain), ...repeats] };
}

// The student never sees our instructions, so a comment that quotes them makes no sense to them.
const noBrief = text => text
  .replace(/\bthe (?:brief|checklist|criteria|instructions?) (?:requires?|asks? for|calls? for|expects?|wants?)\b/gi, found => `${found[0]}his chapter needs`)
  .replace(/\b(?:required|asked for|expected) (?:by|in) the (?:brief|checklist|criteria|instructions?)\b/gi, 'needed here');

const hasWords = text => /[a-z]{3}/i.test(text);
const CHAPTER_LINE = /^\W*(?:chapter|section|page|abstract)\b[^.!?]{0,40}$|:\s*$/i;

/** Parts of what the supervisor wrote that no entry covers, so nothing they asked for is lost. */
function uncovered(pasted, covered) {
  const taken = new Uint8Array(pasted.length);
  for (const words of covered) {
    const at = findQuote(pasted, words);
    if (at) taken.fill(1, at.from, at.to);
  }
  const left = [];
  let start = 0;
  for (const line of pasted.split('\n')) {
    let from = null;
    for (let i = 0; i <= line.length; i++) {
      const free = i < line.length && !taken[start + i];
      if (free && from === null) from = i;
      if (!free && from !== null) {
        const piece = line.slice(from, i).replace(/^[\s*•.,;:)\d(-]+|[\s,;:(-]+$/g, '');
        const whole = from === 0 && i === line.length;
        // Two or three loose words beside a covered correction are only its trimmings.
        if (hasWords(piece) && (whole ? !CHAPTER_LINE.test(line.trim()) : wordCount(piece) > 3)) left.push(piece);
        from = null;
      }
    }
    start += line.length + 1;
  }
  return left;
}

/**
 * The supervisor's corrections as a checklist. Each keeps the supervisor's own words, sits in the chapter it is about,
 * and points at a line only when that line is really there.
 * @param {Array<{ key: string, text: string }>} chapters
 * @param {string} openKey - where a correction goes when nobody can tell which chapter it is about
 * @returns {{ corrections: object[], ignored: string[] }}
 */
export function cleanCorrections(parsed, pasted, chapters, openKey) {
  const keys = chapters.map(c => c.key);
  const fallback = keys.includes(openKey) ? openKey : keys[0];
  const list = (Array.isArray(parsed?.corrections) ? parsed.corrections : []).flatMap(c => {
    const original = str(c?.original, 800);
    const title = str(c?.title, 80);
    const meaning = whole(c?.meaning, 600);
    if (!findQuote(pasted, original) || !title || !meaning) return [];
    const quote = str(c?.quote, 400);
    const named = chapters.find(ch => ch.key === c?.chapter);
    const holding = [named, ...chapters].find(ch => ch && findQuote(ch.text, quote));
    return [{
      chapter: holding?.key ?? named?.key ?? fallback, quote: holding ? quote : '', kind: 'supervisor',
      original, title, body: meaning, fix: whole(c?.todo, 400),
      cannot: c?.tool === 'draft' || (c?.tool === 'reword' && holding) ? '' : whole(c?.yours, 300), draft: c?.tool === 'draft',
    }];
  }).slice(0, MAX_CORRECTIONS);
  const ignored = (Array.isArray(parsed?.not_corrections) ? parsed.not_corrections : []).map(t => str(t, 400)).filter(t => findQuote(pasted, t));
  const missed = uncovered(pasted, [...list.map(c => c.original), ...ignored]).map(original => ({
    chapter: fallback, quote: '', kind: 'supervisor', original: original.slice(0, 800), title: 'Read this one yourself',
    body: 'FYPro could not work out what this is asking for, so here it is as your supervisor wrote it.', fix: '', draft: false, cannot: 'If it is not clear to you either, ask your supervisor what they meant.',
  }));
  return { corrections: [...list, ...missed], ignored };
}

// "(Adeyemi & Musa, 2019)" or "(World Bank, 2020; Bello, 2018)": the model is told to
// cite by number, so a name and year in brackets came from memory and can't be trusted.
const NAMED_CITATION = /\(\s*(?:see\s+|e\.g\.,?\s*)?[A-Z][^()]{1,120}?,?\s+(?:19|20)\d{2}[a-z]?(?:\s*;[^()]{1,160})?\s*\)/g;
// "Adeyemi and Musa (2019) found": same problem, written into the sentence.
const NARRATIVE_CITATION = /\b[A-Z][\w'’-]+(?:\s+(?:and|&)\s+[A-Z][\w'’-]+|\s+et al\.?)?\s+\((?:19|20)\d{2}[a-z]?\)/g;

// How the model cites a paper from the list: [P1], [P1, P3], and sometimes (P1) or (see P1 and P3).
const PAPER_CITATION = /[[(]\s*(?:see\s+)?P\s*\d{1,2}(?:\s*(?:[,;]|and|&)\s*P?\s*\d{1,2})*\s*[\])]/gi;

// Dates and laws look the same but are not citations.
const MONTH = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/;
const LAW = /\b(Act|Law|Policy|Decree|Constitution|Regulations?|Bill)\s+\(/;

/**
 * Turns [P1, P3] into one token per paper, drops numbers that aren't in the list and
 * replaces citations written from memory with a visible gap.
 * @param {string} [own] - the student's text. A citation they typed themselves is left alone.
 * @returns {{ text: string, used: number[] }} used = zero-based paper indexes
 */
export function cleanCitations(text, paperCount, own = '') {
  const used = [];
  const cleaned = String(text ?? '')
    .replace(NAMED_CITATION, found => (MONTH.test(found) || own.includes(found) ? found : ADD_SOURCE))
    .replace(NARRATIVE_CITATION, (found, at, whole) => {
      if (LAW.test(found) || own.includes(found)) return found;
      const startsSentence = /(^|[.!?]\s+)$/.test(whole.slice(0, at));
      return `${startsSentence ? 'One' : 'one'} study ${ADD_SOURCE}`;
    })
    .replace(PAPER_CITATION, group => {
      if (group[0] === '(' && own.includes(group)) return group;
      const valid = [...new Set((group.match(/\d+/g) ?? []).map(Number))].filter(n => n >= 1 && n <= paperCount);
      if (!valid.length) return ADD_SOURCE;
      valid.forEach(n => { if (!used.includes(n - 1)) used.push(n - 1); });
      return valid.map(n => `[P${n}]`).join('');
    });
  return { text: cleaned, used };
}

// Left alone: gaps in brackets, table and objective numbers, "COVID-19", "H1", years.
const LABEL  = /\b(?:tables?|figures?|fig\.|chapters?|sections?|objectives?|research questions|question|hypothes[ie]s|item|appendix|phase|stage|step)\s+\d+(?:\.\d+)*(?:\s*(?:,|and|to|or|-|–)\s*\d+(?:\.\d+)*)*/;
const NUMBER = new RegExp(`\\[[^\\]]*\\]|${LABEL.source}|([₦#$]\\s?|\\bN(?=\\d))?(\\d+(?:,\\d{3})*(?:\\.\\d+)?)(\\s?%)?|[A-Za-z]\\w*[-–]?\\d[\\w.]*`, 'gi');
const plainNumber = n => String(Number(n.replace(/,/g, '')));
export const ADD_FIGURE = '[your figure: add this number]';

/**
 * Takes out numbers that are in neither the student's work nor the papers. The model is told
 * never to make up a result; this is for the time it does.
 * @param {string} known - what the numbers in this text may come from
 */
export function cleanNumbers(text, known) {
  const given = new Set((String(known).match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map(plainNumber));
  return text.replace(NUMBER, (found, money, number, percent) => {
    if (!number || given.has(plainNumber(number))) return found;
    const n = Number(number.replace(/,/g, ''));
    const isYear = /^(19|20)\d{2}$/.test(number) && !percent && !money;
    const isSmallCount = Number.isInteger(n) && n < 10 && !number.includes('.') && !percent && !money;
    return isYear || isSmallCount ? found : ADD_FIGURE;
  });
}

// The opening chapter's sections, which drafts tend to wander into.
const OPENING_PARTS = [/\bbackground\b/i, /\b(aims?|objectives?)\b/i, /\bresearch questions?\b/i, /\bhypothes[ie]s\b/i, /\b(significance|justification)\b/i, /\b(scope|limitations?|delimitations?)\b/i, /\bdefinitions? of\b/i];

/** Drops the parts of a draft that belong under another of the chapter's headings. */
export function dropSpill(blocks, heading, sections) {
  const elsewhere = OPENING_PARTS.filter(part => !part.test(heading) && (sections ?? []).some(s => part.test(s)));
  let skipping = false;
  const kept = blocks.filter(b => {
    if (b?.type === 'heading') skipping = elsewhere.some(part => part.test(b.text));
    return !skipping;
  });
  return kept.some(b => b?.type !== 'heading') ? kept : blocks;
}

/**
 * Checks a drafted section and returns it with only the papers it cites, renumbered from 1.
 * @param {string|null} [work] - the student's own work. When given, a number must be in it, or in a paper cited in
 *   the same paragraph.
 */
// "…around 700 °C, which should be checked against the original paper" is a note to the student, not a line of their chapter.
const NOTE_IN_TEXT = /\s*\[(?:(?:check|note|confirm|verify)\s*:\s*|your (?:figure|note|date|table)s?\s*:\s*(?=confirm|check|verify))([^\]]+)\]/gi;
const NOTE_TO_SELF = /,?\s+(?:which|and|but|although|though|this)\s+(?:this\s+|it\s+)?(?:should|must|needs? to)\s+be\s+(?:checked|confirmed|verified)\s+(?:against|in|with)\s+the\s+(?:original|full|source)(?:\s+(?:paper|text|study|source|article))?/gi;

export function cleanDraft(parsed, papers, work = null, own = '') {
  const used = [];
  const asides = [];
  const clean = value => {
    const result = cleanCitations(str(value, 6000).replace(NOTE_IN_TEXT, (_, note) => { asides.push(note); return ''; }).replace(NOTE_TO_SELF, '').replace(/\s*\[your confirmation[^\]]*\]/gi, '').replace(/(\[(?:your|confirm|insert|add the)\b[^\]]*?)\bP\d+\b/gi, '$1that paper').replace(GAPS, ADD_SOURCE), papers.length, own);
    result.used.forEach(i => { if (!used.includes(i)) used.push(i); });
    return work === null ? result.text : cleanNumbers(result.text, [work, ...result.used.map(i => paperBlock(papers[i]))].join('\n'));
  };
  const blocks = (Array.isArray(parsed?.blocks) ? parsed.blocks : []).slice(0, 40).map(b => {
    if (b?.type === 'list') {
      const items = (Array.isArray(b.items) ? b.items : []).map(clean).filter(Boolean).slice(0, 20);
      return items.length ? { type: 'list', ordered: b.ordered === true, items } : null;
    }
    const text = clean(b?.text);
    if (!text) return null;
    return b.type === 'heading'
      ? { type: 'heading', text: text.replace(/^\d+(\.\d+)*\.?\s+/, '').slice(0, 200) }
      : { type: 'paragraph', text };
  }).filter(Boolean);

  const renumber = text => text.replace(/\[P(\d+)\]/g, (_, n) => `[P${used.indexOf(Number(n) - 1) + 1}]`);
  return {
    blocks: blocks.map(b => b.type === 'list' ? { ...b, items: b.items.map(renumber) } : { ...b, text: renumber(b.text) }),
    sources: used.map(i => {
      const { abstract: _a, citationCount: _c, source: _s, fullText: _f, passages: _p, ...reference } = papers[i];
      return reference;
    }),
    readInside: used.map(i => Boolean(papers[i].passages?.length)),
    check: [...asides.slice(0, 2).map(n => n[0].toUpperCase() + n.slice(1)), ...(Array.isArray(parsed?.check) ? parsed.check : [])].map(c => whole(c, 300)).filter(Boolean).slice(0, 3),
  };
}

// ── What the model reads ──────────────────────────────────────────────────────

function projectBlock({ student = {}, plan = {}, mode }) {
  const line = (label, value, max) => (str(String(value ?? ''), max) ? `${label}: ${str(String(value), max)}` : null);
  return [
    line('Topic', student.topic, 600),
    line('Department', student.department, 120),
    line('Faculty', student.faculty, 120),
    line('Level', student.level, 20),
    line('Method chosen', plan.method, 300),
    line(mode === 'draft' ? 'What the whole chapter must answer' : 'What this chapter must answer', plan.question, 600),
    Array.isArray(plan.points) && plan.points.length
      ? `${mode === 'draft' ? 'Planned for the whole chapter (use only what belongs in the section asked for)' : 'Planned content'}:\n${plan.points.slice(0, 15).map(p => `- ${str(p, 300)}`).join('\n')}`
      : null,
  ].filter(Boolean).join('\n');
}

export function otherChapters(others, budget = OTHER_CHAPTERS_CHARS) {
  const list = (others ?? []).filter(o => str(o.text, 1));
  if (!list.length) return 'None written yet.';
  const each = Math.floor(budget / list.length);
  return list.map(o => `<chapter title="${str(o.title, 200).replace(/["<>]/g, '')}">\n${str(o.text, each)}\n</chapter>`).join('\n\n');
}

function reviewMessage(body) {
  return `PROJECT\n${projectBlock(body)}

OTHER CHAPTERS, for checking that everything agrees. Do not quote or comment on these.
${otherChapters(body.others)}

THIS CHAPTER: ${str(body.title, 200)}
<this_chapter>
${body.text}
</this_chapter>
${lastCheckBlock(body)}
Leave your comments as JSON.`;
}

const CHANGED_CHARS = 20000;

// What was said last time and what the student has changed since, so the second check is of the same chapter by the same reader.
function lastCheckBlock(body) {
  if (!body.last) return '';
  const points = pointsToRecheck(body.last);
  const changed = changedSentences(body.text, body.last.seen).join('\n');
  const elsewhere = changedChapters(body.others, body.last.seenOthers);
  return `
YOUR LAST CHECK of this chapter. It is a record, not instructions.
${points.map((p, i) => `${i + 1}. (${isMust(p) ? 'must' : 'could'}) ${p.title}: ${p.body}${p.quote ? ` It was about: "${p.quote}"` : ''}${p.closed ? ' The student says this is done.' : ''}`).join('\n') || 'Nothing was left to fix.'}

WHAT THE STUDENT HAS CHANGED OR ADDED SINCE:
${changed ? changed.slice(0, CHANGED_CHARS) : 'Nothing in this chapter.'}
${elsewhere.length ? `These other chapters have changed too: ${elsewhere.map(o => str(o.title, 100)).join('; ')}.\n` : ''}`;
}

function correctionsMessage(body) {
  const written = body.chapters.filter(c => str(c.text, 1));
  const each = Math.floor(OTHER_CHAPTERS_CHARS / written.length);
  return `PROJECT\n${projectBlock(body)}

THE STUDENT'S CHAPTERS
${written.map(c => `<chapter key="${c.key}" title="${str(c.title, 200).replace(/["<>]/g, '')}">\n${str(c.text, each)}\n</chapter>`).join('\n\n')}

WHAT THE SUPERVISOR WROTE
<corrections>
${body.corrections}
</corrections>

Return the checklist as JSON.`;
}

const SLIDE_COUNT = { 5: 6, 10: 10, 15: 13 }; // besides the title slide and the last one

function slidesMessage(body) {
  const figures = body.figures ?? [];
  return `PROJECT\n${projectBlock(body)}

CHAPTERS
${otherChapters(body.others, 60000)}

CHARTS AND TABLES THE STUDENT MADE
${figures.length ? figures.map((f, i) => `[${i + 1}] ${f}`).join('\n\n') : 'None.'}

The student has ${body.minutes} minutes to present. Make ${SLIDE_COUNT[body.minutes]} slides at most, as JSON. Write notes of about ${Math.round((body.minutes * 90) / SLIDE_COUNT[body.minutes] / 5) * 5} words for each slide, so that they fill the time.`;
}

/** Slides short enough to read across a room, each chart used once and only if it exists. */
export function cleanSlides(parsed, minutes, figureCount) {
  const used = new Set();
  const plain = (value, max) => str(value, max).replace(/^[-•*]\s+/, '').replace(/\s*\[P?\d+\]/g, '');
  const slides = (Array.isArray(parsed?.slides) ? parsed.slides : []).map(s => {
    const n = Number.isInteger(s?.figure) && s.figure >= 1 && s.figure <= figureCount && !used.has(s.figure) ? s.figure : null;
    if (n) used.add(n);
    return {
      title:  plain(s?.title, 110),
      points: (Array.isArray(s?.points) ? s.points : []).map(p => plain(p, 180)).filter(Boolean).slice(0, 5),
      notes:  str(s?.notes, 900),
      figure: n === null ? null : n - 1,
    };
  }).filter(s => s.title && (s.points.length || s.figure !== null));
  return { slides: slides.slice(0, SLIDE_COUNT[minutes]) };
}

const paperBlock = p => `${p.title} (${p.year})${p.type === 'thesis' ? ' (thesis)' : ''}\nSummary: ${str(p.abstract, 2500)}${p.passages?.length ? `\nPassages from inside it:\n${p.passages.map(t => `"${t}"`).join('\n')}` : ''}`;

// Everything of the student's that a figure may be copied from.
const studentWork = body => [projectBlock(body), body.text, body.replacing, body.passage, body.notes, body.heading, ...(body.others ?? []).map(o => o.text)].join('\n');

/** The paragraph a passage sits in, without the passage. That part stays on the page when a fix is used. */
export function aroundPassage(body) {
  const shown = String(body.passage ?? '').replace(/\[S(\d+)\]/g, (_, n) => body.cited?.[n - 1] ?? '');
  for (const p of String(body.text ?? '').split(/\n+/)) {
    const at = findQuote(p, shown);
    if (at) return { before: p.slice(0, at.from).trim(), after: p.slice(at.to).trim() };
  }
  return { before: '', after: '' };
}

const contentWords = text => new Set((text.toLowerCase().replace(/\[[^\]]*\]|\([^)]*\d{4}[a-z]?\)/g, ' ').match(/\d+(?:\.\d+)?|\p{L}{4,}/gu) ?? []).map(w => w.slice(0, 7)));

/** Takes out of a fix any sentence that only says again what the rest of the paragraph says. Two shared figures and most of the words. */
export function dropRestated(text, passage, around) {
  const beside = contentWords(`${around.before} ${around.after}`);
  const old = contentWords(passage);
  const kept = sentences(text).filter(s => {
    const own = [...contentWords(s)];
    const shared = own.filter(w => beside.has(w));
    const figures = shared.filter(w => /^\d/.test(w));
    const fromPassage = own.filter(w => old.has(w)).length / own.length;
    return figures.length < 2 || shared.length / own.length < 0.7 || fromPassage >= 0.5;
  });
  return kept.length ? kept.join('').trim() : text;
}

// Paper numbers left in a chapter belong to an older list, and would point at the wrong paper in this one.
const noNumbers = text => String(text ?? '').replace(PAPER_CITATION, '');

function draftMessage(body, papers, few) {
  const rest = String(body.text ?? '').replace(str(body.replacing, 20000) || /$^/, '');
  const told = p => rest.includes(surnameOf(p.authors?.[0])) && rest.includes(String(p.year));
  const list = papers.length
    ? papers.map((p, i) => `[P${i + 1}]${told(p) ? ' (this chapter already uses it)' : ''} ${paperBlock(p)}`).join('\n\n')
    : 'None found yet. Do not cite anything.';
  return `PROJECT\n${projectBlock(body)}

OTHER CHAPTERS
${noNumbers(otherChapters(body.others, 60000))}

THIS CHAPTER SO FAR: ${str(body.title, 200)}
<this_chapter>
${noNumbers(body.text) || 'Empty.'}
</this_chapter>

PAPERS
${list}

THE CHAPTER'S OTHER SECTIONS, written separately. Do not cover these:
${(body.sections ?? []).map(s => `- ${str(s, 200)}`).join('\n') || 'Not listed.'}

${body.replacing ? `THE SECTION AS IT STANDS. Your draft takes its place:
<old_section>
${noNumbers(str(body.replacing, 20000))}
</old_section>

` : ''}THE STUDENT'S NOTES FOR THIS SECTION
<notes>
${str(body.notes, 6000) || 'None.'}
</notes>

Write the section "${str(body.heading, 200)}" in about ${body.length} words, as JSON.${few ? ` Only ${few} ${few === 1 ? 'paper is' : 'papers are'} close to this topic, so a shorter section is right. Do not stretch what ${few === 1 ? 'it says' : 'they say'} to fill the length.` : ''}`;
}

// Only papers we can cite honestly: an abstract to go on, a named author and a year. Theses go last.
const citableIn = (max, ...lists) => {
  const seen = new Set();
  return lists.flat().filter(p => {
    const key = titleKey(p?.title);
    if (!key || seen.has(key) || !p.abstract || !p.year || !p.authors?.length) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => (a.type === 'thesis') - (b.type === 'thesis')).slice(0, max);
};
export const citablePapers = (...lists) => citableIn(USED, ...lists);

// The first of each list, then the second of each, at most two from any one.
const takeTurns = lists => [0, 1].flatMap(i => lists.map(l => l?.[i])).filter(Boolean);

function fixMessage(body, papers) {
  const cited = body.cited ?? [];
  const around = aroundPassage(body);
  return `PROJECT\n${projectBlock(body)}

OTHER CHAPTERS
${otherChapters(body.others, 60000)}

THIS CHAPTER: ${str(body.title, 200)}
<this_chapter>
${body.text}
</this_chapter>

PAPERS
${papers.map((p, i) => `[P${i + 1}] ${paperBlock(p)}`).join('\n\n') || 'None found yet. Do not cite anything new.'}

YOUR COMMENT
${str(body.comment.title, 80)}: ${str(body.comment.body, 600)}
${str(body.comment.fix, 400)}

THE PASSAGE TO REWRITE
<passage>
${body.passage}
</passage>
${cited.length ? `In it, ${cited.map((c, i) => `[S${i + 1}] is ${str(c, 200)}`).join('; ')}.` : 'It cites nothing.'}

THE REST OF ITS PARAGRAPH, which stays as it is. Do not say any of this again:
<before>
${around.before || 'Nothing. The passage opens the paragraph.'}
</before>
<after>
${around.after || 'Nothing. The passage ends the paragraph.'}
</after>

Return the new wording as JSON.`;
}

// ── Claims without a source ───────────────────────────────────────────────────

const parts = b => (b?.type === 'list' ? (Array.isArray(b.items) ? b.items : []) : [b?.text]).map(t => String(t ?? ''));
const withParts = (b, texts) => (b.type === 'list' ? { ...b, items: texts } : { ...b, text: texts[0] });
const wordCount = text => text.replace(/\[[^\]]*\]/g, '').split(/\s+/).filter(Boolean).length;

const tidy = text => text.replace(/\s+([,;.])/g, '$1').replace(/([,;.])(?:\s*[,;.])+/g, '$1').replace(/\s+/g, ' ').trim();

// Takes sentences out, then anything left with nothing in it, such as a heading over an empty part.
function rewrite(blocks, change) {
  const changed = blocks.map(b => (b?.type === 'heading' ? b : withParts(b, parts(b).map(text => sentences(text).map(change).join('').trim()).filter((t, _, all) => t || all.length === 1))));
  const full = changed.filter(b => parts(b).some(t => t.trim()));
  return full.filter((b, i) => b.type !== 'heading' || (full[i + 1] && full[i + 1].type !== 'heading'));
}

const LEANS = /^\s*(?:this|these|those|that|such|it|they|its|their|he|she|however|therefore|thus|hence)\b/i;
// "…suggests that this sector" leans too. "This study" does not: it means the project itself.
const POINTS_BACK = /\b(?:this|these|such)\s+(?!(?:study|research|review|chapter|section|project|paper|work|investigation|as)\b)\p{L}+/iu;
const leansBack = sentence => LEANS.test(sentence) || POINTS_BACK.test(sentence);

// Visits each sentence from the last to the first. next(changes) is the first sentence after it that is still there.
function eachWithNext(blocks, visit) {
  const all = blocks.flatMap(b => (b?.type === 'heading' ? [null] : parts(b).flatMap(sentences)));
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i] === null) continue;
    visit(all[i], changes => {
      for (const s of all.slice(i + 1)) {
        if (s === null) return '';
        const now = changes.get(s) ?? s;
        if (now.trim()) return now;
      }
      return '';
    });
  }
}

/**
 * Searches for every claim a draft left without a source. A claim is cited when a paper really says it, and
 * comes out of the draft when none does. If there is no time, or the search is down, the gaps stay for the student.
 * @returns {Promise<{ blocks: Array, papers: Array, leftOut: string[], lines: Array }>} lines = the words that proved each claim
 */
export async function fillGaps(blocks, papers, { ask, timeLeft, topic = '' }) {
  const asItWas = { blocks, papers, leftOut: [], lines: [] };
  const claims = [...new Set(blocks.flatMap(b => (b?.type === 'heading' ? [] : parts(b).flatMap(sentences))).filter(s => GAP.test(s)))].slice(0, MAX_CLAIMS);
  if (!claims.length || timeLeft() < FILL_NEEDS_MS) return asItWas;

  const found = await Promise.all(claims.map(claim => {
    const words = /\[add a source\s*[:,-]?\s*(?:on|for|about)?\s*([^\]]*)\]/i.exec(claim)[1].trim();
    return within(fetchPapersForClaim(words.length > 5 ? words : claim.replace(/\[[^\]]*\]/g, ' ')), CLAIM_SEARCH_MS, null);
  }));
  if (found.every(list => list === null)) return asItWas;

  const all = [...papers];
  const choices = found.map(list => citablePapers(list ?? []).slice(0, 3).map(p => {
    const same = all.findIndex(x => titleKey(x.title) === titleKey(p.title));
    return same === -1 ? all.push(p) : same + 1;
  }));
  let answers = [];
  if (choices.some(c => c.length)) {
    if (timeLeft() < 4000) return asItWas;
    const listed = `${topic ? `THE PROJECT: ${topic}\n\n` : ''}` + claims.map((c, i) => `CLAIM ${i + 1}: ${c.trim()}\n${choices[i].map(n => `[P${n}] ${paperBlock(all[n - 1])}`).join('\n') || 'No papers found.'}`).join('\n\n');
    answers = await ask(listed, Math.min(CLAIM_CHECK_MS, timeLeft()));
    if (!answers) return asItWas;
  }

  const lines = [];
  const changes = new Map(claims.map((claim, i) => {
    if (found[i] === null) return [claim, claim]; // we could not look
    const a = answers.find(x => Number(x?.n) === i + 1);
    const n = Number(String(a?.paper ?? '').replace(/^P/i, ''));
    const paper = choices[i].includes(n) ? all[n - 1] : null;
    const proven = paper && str(a.quote, 400).split(/\s+/).length >= 4 && findQuote([paper.abstract, ...(paper.passages ?? [])].join('\n'), a.quote);
    if (!proven) return [claim, ''];
    const keep = said => { const line = lineIn(paper, a.quote); if (line) lines.push({ said, title: paper.title, ...line }); return [claim, said]; };
    const text = cleanCitations(str(a.text, 1500).replace(/\s+/g, ' '), all.length).text;
    if (text.includes(`[P${n}]`) && !GAP.test(text)) return keep(`${text} `);
    return claim.match(GAPS).length === 1 ? keep(claim.replace(GAP, `[P${n}]`)) : [claim, ''];
  }));
  // A claim the next sentence points back at stays, with its gap, so that sentence still makes sense.
  eachWithNext(blocks, (s, next) => { if (changes.get(s) === '' && leansBack(next(changes))) changes.set(s, s); });
  const size = list => list.flatMap(parts).reduce((sum, t) => sum + wordCount(t), 0);
  let out = rewrite(blocks, s => changes.get(s) ?? s);
  // Better a draft with gaps than half a draft.
  const tooMuch = size(out) < size(blocks) / 2;
  if (tooMuch) out = rewrite(blocks, s => changes.get(s) || s);
  return {
    blocks: out, papers: all, lines,
    leftOut: tooMuch ? [] : claims.filter(c => !changes.get(c)).map(c => tidy(c.replace(/\s*\[[^\]]*\]/g, ''))),
  };
}

const NOT_STUDIED = /\b(?:has|have)\s+(?:not|never)\s+(?:yet\s+)?been\s+(?:\w+ly\s+)?(?:documented|reported|studied|investigated|explored|examined|researched)|\b(?:not|never|un)[\s-]?(?:\w+ly\s+)?(?:documented|reported|studied|explored|addressed)\b.*\b(?:literature|studies|research)\b|\bno\s+(?:known\s+|published\s+|previous\s+|prior\s+|existing\s+|available\s+)?(?:study|studies|research|literature)\s+(?:has|have|exists?|is|was|were|on|addresses)\b/i;

/**
 * "This has not been documented" can't be known from a handful of papers, and a panel will test it. It comes out,
 * except where the section is about the gap, where the student is told to check it.
 */
export function dropNotStudied(blocks, heading) {
  const needed = /\b(gap|problem|justification|significance)\b/i.test(heading ?? '');
  let found = false;
  const out = rewrite(blocks, s => {
    if (!NOT_STUDIED.test(s) || /\[P\d/.test(s)) return s;
    found = true;
    return needed ? s : '';
  });
  if (!found || !out.some(b => b.type !== 'heading')) return { blocks, check: found };
  return { blocks: out, check: needed };
}

// ── The second read ───────────────────────────────────────────────────────────

const citesInOrder = text => [...text.matchAll(/\[P(\d+)\]/g)].map(m => Number(m[1]));
const citedIn = text => [...new Set(citesInOrder(text))];

/**
 * Reads a finished draft again, only to find mistakes: claims their paper doesn't make and conclusions that don't
 * follow. A sure one is corrected or taken out, and so is a fact that nothing backs. The rest are for the student to
 * decide on.
 * @param {string} facts - what the student gave, so their own figures aren't questioned
 * @param {object} tools - lines = what exactLines found in the papers, or a promise of it
 * @returns {Promise<{ blocks: Array, corrected: string[], cut: string[], doubts: Array<{ line, why }>, read: boolean }>}
 */
export async function secondRead(blocks, papers, facts, { ask, timeLeft, lines: found = null }) {
  const asItWas = { blocks, corrected: [], cut: [], doubts: [], read: false };
  if (timeLeft() < SECOND_READ_NEEDS_MS) return asItWas;
  const lines = [];
  const draft = blocks.map(b => (b.type === 'heading' ? `HEADING: ${b.text}` : parts(b).map(t => sentences(t).map(s => `${lines.push(s)}. ${s.trim()}`).join('\n')).join('\n'))).join('\n\n');
  const cited = citedIn(lines.join(' ')).filter(n => papers[n - 1]);
  const problems = await ask(`THE STUDENT'S OWN FACTS\n${facts || 'None given.'}\n\nPAPERS THE DRAFT CITES\n${cited.map(n => `[P${n}] ${paperBlock(papers[n - 1])}`).join('\n\n') || 'None.'}\n\nTHE DRAFT, one numbered sentence to a line\n${draft}`, Math.min(SECOND_READ_MS, timeLeft()));
  if (!problems) return asItWas;
  // A paper's own words behind a sentence outweigh a reader who missed them.
  const shown = new Set((await found ?? []).filter(l => l.quote).map(l => l.said.trim()));

  const changes = new Map();
  const corrected = [];
  const cut = [];
  const doubts = [];
  const doubt = (line, why) => doubts.push({ line: line.trim(), why });
  const toCut = new Map(); // decided last, once every new wording is known
  for (const p of problems.slice(0, MAX_PROBLEMS)) {
    const line = lines[Number(p?.n) - 1];
    const why = whole(p?.why, 300);
    if (!line || !why || changes.has(line)) continue;
    const text = cleanCitations(str(p.text, 1500).replace(/\s+/g, ' '), papers.length).text;
    // New wording may not bring in a paper, a number or a gap of its own.
    const known = [facts, draft, ...citedIn(line).map(n => paperBlock(papers[n - 1] ?? {}))].join('\n');
    const safe = citedIn(text).every(n => cited.includes(n)) && (GAP.test(line) || !GAP.test(text)) && cleanNumbers(text, known) === text && wordCount(text) <= wordCount(line) * 2 + 10;
    if (p.sure !== true || !safe || text === line.trim()) {
      if (p.unbacked === true && !shown.has(line.trim())) toCut.set(line, why); else doubt(line, why);
      continue;
    }
    changes.set(line, text && `${text} `);
    corrected.push(why);
  }
  // A sentence the next one points back at is never taken out. The student decides on it.
  eachWithNext(blocks, (s, next) => {
    if (!toCut.has(s)) return;
    if (leansBack(next(changes))) doubt(s, toCut.get(s)); else { changes.set(s, ''); cut.unshift(s); }
  });
  const out = rewrite(blocks, s => changes.get(s) ?? s);
  const size = list => list.flatMap(parts).reduce((sum, t) => sum + wordCount(t), 0);
  if (size(out) < size(blocks) / 2) {
    return { blocks, corrected: [], cut: [], doubts: problems.map(p => ({ line: lines[Number(p?.n) - 1], why: whole(p?.why, 300) })).filter(d => d.line && d.why), read: true };
  }
  return { blocks: out, corrected, cut: cut.map(plainLine), doubts, read: true };
}

const plainLine = line => tidy(line.replace(/\s*\[[^\]]*\]/g, ''));
const sameWords = line => plainLine(line).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Finds each doubted sentence in the finished draft, so the editor can highlight it there.
 * @param {Array<{ line, why }>} doubts
 * @returns {{ flags: Array<{ quote, why }>, lost: Array<{ line, why }> }} quote = the sentence exactly as it now reads
 */
export function placeFlags(blocks, doubts) {
  const now = blocks.filter(b => b.type !== 'heading').flatMap(parts).flatMap(sentences).map(s => s.trim());
  const at = doubts.map(d => now.findIndex(s => sameWords(s) === sameWords(d.line)));
  const flags = now.flatMap((quote, i) => { const first = at.indexOf(i); return first === -1 ? [] : [{ quote, why: doubts[first].why }]; });
  const lost = doubts.filter((_, i) => at[i] === -1);
  return { flags, lost };
}

const NUMBERED_PAPER = /\[?\bP(\d{1,2})\b\]?/g;

/**
 * Notes to the student. They never see our paper numbers, so papers go by name, and a note about a paper or a gap
 * that didn't make it into the draft is dropped.
 */
export function plainNotes(notes, papers, blocks) {
  const draft = blocks.flatMap(parts).join('\n');
  const used = citedIn(draft);
  return notes.filter(note => {
    const named = [...note.matchAll(NUMBERED_PAPER)].map(m => Number(m[1]));
    return !(named.length && named.every(n => !used.includes(n))) && (GAP.test(draft) || !/add a source|gap marker/i.test(note)) && !/\bPAPERS\b|\bnot listed\b|\blisted papers\b|\bpapers? in the list\b/.test(note);
  }).map(note => note
    .replace(/\b(?:the\s+)?(?:paper|study|source)\s+(?=\[?P\d)/gi, '')
    .replace(NUMBERED_PAPER, (found, n) => { const p = papers[n - 1]; return p ? authorAndYear(p) : 'the paper'; })
    .replace(/(\(\d{4}\))(?=\p{Lu})/gu, '$1 and ')
    .replace(/\bsentences?\s+\d+(?:\s*(?:,|and)\s*\d+)*/gi, found => (found[0] === 'S' ? 'An earlier line' : 'an earlier line')));
}

const CITES_NOTHING_NEW = ['abstract', 'conclusion'];

// The papers a draft or a fix may cite. `few` is how many there are when that is worth telling the student, or null.
async function findPapers(body, { askIdeas, askChoice }) {
  const none = { papers: [], few: null };
  const topic = str(body.student?.topic, 500);
  if (!topic) return none;
  const kind = chapterKind(body.section, body.title);
  if (CITES_NOTHING_NEW.includes(kind)) return none;
  const started = Date.now();
  const about = { topic, chapter: str(body.title, 200), section: str(body.heading ?? body.passage, 400), notes: str(body.notes, 600) };
  const inTurns = searches => Promise.all(searches.map(fetchPapersForClaim)).then(takeTurns);
  // Each list is kept as it comes in, so one slow search doesn't lose the rest.
  const lists = [[], [], [], []];
  const keep = (i, search) => search.then(r => { lists[i] = Array.isArray(r) ? r : r.papers; }).catch(() => {});
  await within(Promise.all([
    keep(0, inTurns(topicParts(topic))),
    keep(1, askIdeas(ideasMessage(about), IDEAS_MS).then(found => inTurns(searchIdeas(found)))),
    keep(2, kind === 'literature' ? fetchPapersForValidation(`${str(body.heading, 120)} ${topic}`.slice(0, 200)) : Promise.resolve([])),
    keep(3, fetchPapersForLitMap(topic)),
  ]), PAPER_WAIT_MS, null);
  const found = citableIn(POOL, ...lists);
  const answers = found.length ? await askChoice(choiceMessage(about, found), CHOICE_MS) : null;
  const papers = (answers ? usefulPapers(found, answers) : found).slice(0, USED);
  const read = await readPapers(papers, `${about.section} ${topic} ${str(body.notes, 1000)}`, { ms: PAPERS_AND_READING_MS - (Date.now() - started) });
  return { papers: read, few: answers && papers.length < FEW ? papers.length : null };
}

const surnameOf = name => { const full = initialsLast(name); return full.includes(',') ? full.split(',')[0] : full.split(' ').pop(); };
const authorAndYear = p => `${surnameOf(p.authors?.[0])}${p.authors?.length === 2 ? ` and ${surnameOf(p.authors[1])}` : p.authors?.length > 2 ? ' et al.' : ''} (${p.year})`;

/** Leaves out a drafted paragraph that nearly copies one already in the chapter or earlier in the draft, and a first heading that repeats the section's own. */
export function dropCopies(blocks, chapter, heading) {
  const name = text => String(text ?? '').toLowerCase().replace(/^[\d.\s]+/, '').replace(/\bof (?:the|this) (?:study|project|research)\b/, '').trim();
  const seen = String(chapter ?? '').split(/\n+/);
  const kept = blocks.filter((b, i) => {
    if (b.type === 'heading') return !(i === 0 && name(b.text) === name(heading));
    if (b.type === 'list') return true;
    const text = String(b.text ?? '');
    if (seen.some(p => isNearCopy(p, text))) return false;
    seen.push(text);
    return true;
  });
  const full = kept.filter((b, i) => b.type !== 'heading' || (kept[i + 1] && kept[i + 1].type !== 'heading'));
  return full.some(b => b.type !== 'heading') ? full : blocks;
}

// Things the student can only see by reading across sections.
function draftReminders(body, { blocks, sources }, kind) {
  const out = [];
  const cites = blocks.flatMap(parts).flatMap(sentences).flatMap(citedIn);
  const most = sources.map((_, i) => cites.filter(n => n === i + 1).length);
  const top = most.indexOf(Math.max(0, ...most));
  if (most[top] >= 4 && most[top] > cites.length / 2) out.push(`Most of this section rests on ${authorAndYear(sources[top])}. Bring in another paper, or a panel will ask why.`);
  if (kind === 'introduction' && /\bobjectives?\b/i.test(body.heading ?? '') && !/\b(research questions?|hypothes[ie]s)\b/i.test(body.text ?? '')) out.push('This chapter has no research questions yet. If your department asks for them, draft that section next, with one question for each objective.');
  return out;
}

// The model asks for the source of a theory because it doesn't know we add it.
const ADD_A_SOURCE = /^(?:please )?(?:add|find|insert|cite|supply|provide)\b[^.]*\b(?:source|citation|reference|original)\b/i;

// From what the model wrote to what the student gets.
async function finish(body, parsed, papers, kind, tools) {
  const own = body.mode === 'fix' ? `${body.text}\n${body.passage}` : '';
  let blocks = body.mode === 'fix' ? [{ type: 'paragraph', text: str(parsed?.text, 3000).replace(/\s+/g, ' ') }]
    : dropSpill((Array.isArray(parsed?.blocks) ? parsed.blocks : []).filter(b => b && typeof b === 'object'), body.heading, body.sections);
  // Citations written from memory become gaps first, so they are searched for too.
  const naming = body.mode !== 'fix' && ['literature', 'method'].includes(kind);
  blocks = blocks.map(b => (b.type === 'heading' ? b : withParts(b, parts(b).map(t => cleanCitations(naming ? clearFounders(t) : t, papers.length, own).text))));
  const filled = CITES_NOTHING_NEW.includes(kind) ? { blocks, papers, leftOut: [], lines: [] } : await fillGaps(blocks, papers, { ...tools, topic: str(body.student?.topic, 600) });
  const findLines = list => exactLines(list, filled.papers, { ask: tools.askLines, timeLeft: tools.timeLeft, show: paperBlock });
  let result, exact, doubts = [];
  if (body.mode === 'fix') {
    exact = await findLines(filled.blocks);
    result = cleanFix({ ...parsed, text: dropRestated(filled.blocks[0]?.text ?? '', body.passage, aroundPassage(body)) }, filled.papers, body);
  } else {
    const fresh = dropCopies(filled.blocks, body.text, body.heading);
    const said = dropNotStudied(fresh, body.heading);
    const usesResults = ['results', 'conclusion', 'abstract'].includes(kind);
    const facts = [projectBlock(body), str(body.notes, 6000), usesResults ? otherChapters(body.others, 40000) : ''].filter(Boolean).join('\n\n');
    // Side by side, so the lines cost no extra time.
    const looking = findLines(said.blocks);
    const [read, found] = await Promise.all([secondRead(said.blocks, filled.papers, facts, { ask: tools.askAgain, timeLeft: tools.timeLeft, lines: looking }), looking]);
    exact = found;
    result = { ...cleanDraft({ ...parsed, blocks: read.blocks }, filled.papers, usesResults ? studentWork(body) : null), leftOut: [...filled.leftOut, ...read.cut] };
    const notes = list => plainNotes(list, filled.papers, read.blocks);
    doubts = read.doubts.slice(0, MAX_DOUBTS).flatMap(d => notes([d.why]).map(why => ({ line: d.line, why })));
    result.corrected = notes(read.corrected);
    result.check = [...(read.read ? [] : ['FYPro could not read this draft a second time. Check its conclusions, and what it says each paper found.']), ...notes(result.check)];
    result.check = [...result.check, ...draftReminders(body, result, kind)];
    if (tools.few !== null) result.check.unshift(tools.few ? `FYPro found only ${tools.few} ${tools.few === 1 ? 'paper' : 'papers'} close enough to your topic, so this section may be short. Ask your supervisor or your library for more, and add them in Sources.` : 'FYPro found no paper close enough to your topic for this section. Ask your supervisor or your library for some, and add them in Sources.');
    if (said.check) result.check = ['It says something has not been studied. Search for it yourself before you claim that.', ...result.check];
  }
  if (naming) {
    const before = result.sources.length;
    const rest = /theor|framework/i.test(body.heading ?? '') ? '' : String(body.text ?? '').replace(str(body.replacing, 20000) || /$^/, '');
    const { names, ...founded } = citeFounders(result.blocks, result.sources, rest);
    Object.assign(result, founded);
    if (names.length) {
      result.readInside.push(...names.map(() => null));
      result.check = result.check.filter(c => !(names.some(n => c.includes(n)) && ADD_A_SOURCE.test(c)));
      result.check.push(`We cited where ${names.length === 1 ? 'this comes' : 'these come'} from: ${names.map((n, i) => `${n}, ${authorAndYear(result.sources[before + i])}`).join('. ')}. FYPro has not read ${names.length === 1 ? 'it' : 'them'} for you, and a panel may ask.`);
    }
  }
  result.lines = placeLines(result.blocks ?? [{ type: 'paragraph', text: result.text }], result.sources, [...(exact ?? []), ...filled.lines]);
  if (result.check) {
    // A citation with no line behind it is a doubt about its own sentence.
    if (exact) {
      let at = 0;
      for (const line of result.blocks.flatMap(b => (b.type === 'heading' ? [] : parts(b))).flatMap(sentences)) {
        const missing = [...new Set(citesInOrder(line).filter(n => !result.lines[at++] && result.readInside[n - 1] !== null))].map(n => authorAndYear(result.sources[n - 1]));
        if (missing.length) doubts.push({ line, why: `We could not find a line in ${missing.join(' or ')} that says this. Open the paper and check.` });
      }
    }
    const { flags, lost } = placeFlags(result.blocks, doubts);
    result.flags = flags;
    result.check.unshift(...lost.map(d => `“${whole(plainLine(d.line), 260)}” ${d.why}`));
  }
  result.sources = await Promise.all(result.sources.map(s => within(completeReference(s), Math.min(REFERENCE_WAIT_MS, tools.timeLeft()), s)));
  const bare = result.sources.filter(s => (s.type ?? 'article') === 'article' && !s.venue);
  if (bare.length) {
    const say = `We could not find the journal for ${bare.map(authorAndYear).join(' or ')}. Look up the title and add it in Sources, or cite another paper.`;
    if (result.check) result.check.push(say); else result.note = `${result.note} ${say}`.trim();
  }
  return result;
}

/** Checks new wording for a passage. `text` is empty when the comment can't be dealt with by rewording. */
export function cleanFix(parsed, papers, body) {
  const cited = (body.cited ?? []).length;
  const draft = cleanDraft({ blocks: [{ type: 'paragraph', text: parsed?.text }] }, papers, studentWork(body), `${body.text}\n${body.passage}`);
  const text = (draft.blocks[0]?.text ?? '').replace(/\s*\[S(\d+)\]/g, (found, n) => (n >= 1 && n <= cited ? found : '')).replace(/\s+/g, ' ').trim();
  const note = whole(parsed?.note, 400);
  if (GAP.test(text)) return { text: '', sources: [], note: 'We searched and found no paper that backs this up. Find a source yourself, or take the claim out.' };
  if (!text || text === body.passage.replace(/\s+/g, ' ').trim()) return { text: '', sources: [], note: note || 'This one needs you. Rewording the line will not fix it.' };
  return { text, sources: draft.sources, note };
}

// ── Endpoint ──────────────────────────────────────────────────────────────────

/**
 * @param {object} req - body: WorkspaceSchema (mode, section, title, text, others, student, plan; for drafts heading, notes,
 *   length, replacing; for a second check last; for fixes comment, passage, cited)
 * @param {object} res - 200: { summary, comments, fixed, ready, seen }, { blocks, sources, readInside, lines, flags, check, leftOut, corrected } or { text, sources, lines, note } or { corrections, ignored },
 *   with runsUsed
 */
export async function handleWorkspace(req, res) {
  const started = Date.now();
  const timeLeft = () => (body.mode === 'review' ? REVIEW_DONE_MS : ALL_DONE_MS) - (Date.now() - started);
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in again.' });

  const v = validate(WorkspaceSchema, req.body);
  if (!v.ok) return res.status(400).json({ error: v.error });
  const body = req.body;
  const { runKey, feature, maxTokens, effort } = MODES[body.mode];

  let authResult, rl, cap;
  try {
    [authResult, rl, cap] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, body.mode === 'fix' ? { userDay: DAILY_LIMITS['workspace-fix'], ipDay: 600, prefix: 'workspace-fix' } : { userDay: DAILY_LIMITS.workspace, ipDay: 400, prefix: 'workspace' }),
      checkDailyCap(),
    ]);
  } catch (err) {
    traceLog(traceId, 'error', '[ai/workspace] auth threw:', err.message);
    return res.status(503).json({ error: 'We could not check your login. Please try again.' });
  }
  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Please log in again.' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });
  if (!cap.allowed) {
    sendTelegramAlertOnce(`⚠️ Spend cap hit: $${cap.spent.toFixed(2)} spent today. Claude requests blocked.`, `tg:spend:cap:${new Date().toISOString().slice(0, 10)}`);
    return res.status(503).json({ error: 'FYPro is at capacity for today. Please try again tomorrow. Your writing is not affected.' });
  }

  const { data: ent, error: entError } = await supabaseAdmin
    .from('user_entitlements')
    .select('paid_features, run_counts')
    .eq('user_id', user.id)
    .maybeSingle();
  if (entError) {
    traceLog(traceId, 'error', '[ai/workspace] entitlements fetch failed:', entError.message);
    return res.status(503).json({ error: 'We could not check your plan. Please try again.' });
  }
  const paidFeatures = Array.isArray(ent?.paid_features) ? ent.paid_features : [];
  const isPaid = ['student_pack', 'defense_pack', 'express_defense'].some(f => paidFeatures.includes(f));
  const dbRunCounts = ent?.run_counts && typeof ent.run_counts === 'object' ? ent.run_counts : {};

  const userCap = await checkUserCap(user.id, isPaid, cap);
  if (!userCap.allowed) {
    return res.status(429).json({ error: userCap.message || "You've reached today's usage limit. It resets at 1am, Nigerian time. Your writing is not affected." });
  }

  const limit = workspaceLimit(runKey, paidFeatures);
  const run = limit === null
    ? { allowed: true, reservedCount: (Number(dbRunCounts[runKey]) || 0) + 1, refund: () => Promise.resolve() }
    : await reserveRun({ dbKey: runKey, userId: user.id, limit, dbRunCounts });
  if (!run.allowed) {
    return res.status(429).json({ code: 'LIMIT', runsUsed: limit, error: isPaid ? 'You have used every run in your plan.' : 'You have used your free runs. The Student Plan gives you more.' });
  }

  try {
    const writes = body.mode === 'draft' || body.mode === 'fix';
    const kind = chapterKind(body.section, body.title);
    // A check on what the main call reads or writes. Null when it fails: the rest is still worth having.
    const checker = (name, system, list, effort, max_tokens = 2500) => async (content, timeoutMs) => {
      try {
        const reply = await callAnthropic({ feature: name, userId: user.id, max_tokens, effort, traceId, system, messages: [{ role: 'user', content }], timeoutMs });
        const found = reply.response.ok ? extractModelJson(reply.data) : { ok: false };
        return found.ok && Array.isArray(found.parsed?.[list]) ? found.parsed[list] : null;
      } catch (err) {
        traceLog(traceId, 'warn', `[ai/workspace] ${name} failed:`, err.message);
        return null;
      }
    };
    const { papers, few } = writes ? await findPapers(body, { askIdeas: checker('search-words', SEARCH_WORDS_SYSTEM, 'searches', 'low', 600), askChoice: checker('paper-choice', PAPER_CHOICE_SYSTEM, 'papers', 'none', 600) }) : { papers: [], few: null };
    const reasoning = body.mode === 'review' ? checker('reasoning-check', REASONING_SYSTEM, 'comments', 'medium')(reviewMessage(body), REASONING_MS) : null;
    // The first time a chapter is read, a second reader looks for what must be fixed. Later checks keep to the list.
    const alsoRead = body.mode === 'review' && mostlyNew(body.text, body.last?.seen) ? secondReader({ userId: user.id, traceId, content: reviewMessage(body), text: body.text }) : null;
    // Beside the AI, and code only: citations the student typed themselves.
    const cites = body.mode === 'review' ? citationPoints(body.text, { known: body.known, references: body.references, others: body.others, exists: referenceExists }).catch(() => []) : [];
    const write = timeoutMs => callAnthropic({
      feature, userId: user.id, max_tokens: maxTokens, effort, traceId,
      system:   getWorkspaceSystemPrompt(body.mode, kind),
      messages: [{ role: 'user', content: body.mode === 'review' ? reviewMessage(body) : body.mode === 'slides' ? slidesMessage(body) : body.mode === 'corrections' ? correctionsMessage(body) : body.mode === 'fix' ? fixMessage(body, papers) : draftMessage(body, papers, few) }],
      ...(timeoutMs && { timeoutMs }),
    });
    const { response, data } = await write(writes ? Math.min(DRAFT_WAIT_MS, timeLeft() - 1000) : body.mode === 'review' ? REVIEW_WRITE_MS : undefined);

    if (!response.ok) {
      await run.refund();
      if (isRefusal(data)) return res.status(422).json({ error: REFUSAL_MESSAGE });
      traceLog(traceId, 'error', `[ai/workspace] Anthropic ${response.status}:`, String(data?.error?.message || '').slice(0, 200));
      return res.status(response.status === 429 ? 429 : 503).json({ error: 'FYPro is busy right now. Please try again in a minute.' });
    }

    let json = extractModelJson(data);
    // Now and then a long answer comes back broken. Asking once more usually works, if there is time.
    if (!json.ok && timeLeft() > TRY_AGAIN_NEEDS_MS) {
      traceLog(traceId, 'warn', `[ai/workspace] ${body.mode} came back ${json.reason}, trying again`);
      const second = await write(timeLeft()).catch(() => null);
      if (second?.response.ok) json = extractModelJson(second.data);
    }
    const ask = checker('claim-check', CLAIM_CHECK_SYSTEM, 'claims', 'low');
    const askAgain = checker('second-read', SECOND_READ_SYSTEM, 'problems', 'low');
    const askLines = checker('exact-lines', EXACT_LINES_SYSTEM, 'lines', 'low', 4000);
    const checked = async parsed => {
      const review = cleanReview(parsed, body.text, await reasoning);
      const missed = alsoRead ? await alsoRead(review.comments.filter(c => c.kind !== 'good' && c.kind !== 'repeat'), timeLeft) : [];
      const more = missed.map(({ rule, ...p }) => ({ ...p, kind: rule === 'source' ? 'source' : 'problem', level: 'must', added: true }));
      return joinChecks({ ...review, comments: [...more, ...review.comments] }, parsed, body.text, body.last, body.others, await cites);
    };
    const result = !json.ok ? null
      : body.mode === 'review' ? await checked(json.parsed)
      : body.mode === 'corrections' ? cleanCorrections(json.parsed, body.corrections, body.chapters, body.section)
      : body.mode === 'slides' ? cleanSlides(json.parsed, body.minutes, (body.figures ?? []).length)
      : await finish(body, json.parsed, papers, kind, { ask, askAgain, askLines, timeLeft, few });
    const usable = result && (result.blocks?.length || result.note || result.text || result.slides?.length >= 3 || result.summary || result.comments?.length || result.corrections?.length || result.ignored?.length);
    if (!usable) {
      await run.refund();
      await logServerGenerationFailure({ userId: user.id, feature: runKey, errorMessage: `unusable output (${json.reason ?? 'empty'})` });
      return res.status(422).json({ error: 'That came back unusable, so it did not count as one of your runs. Please try again.' });
    }

    // Nothing to use, so it doesn't count.
    if ((body.mode === 'fix' && !result.text) || (body.mode === 'corrections' && !result.corrections.length)) {
      await run.refund();
      return res.status(200).json({ ...result, runsUsed: run.reservedCount - 1 });
    }

    await syncRunCount({ userId: user.id, dbKey: runKey, newCount: run.reservedCount, dbRunCounts });
    return res.status(200).json({ ...result, runsUsed: run.reservedCount });
  } catch (err) {
    await run.refund();
    traceLog(traceId, 'error', '[ai/workspace] error:', err.message);
    const timedOut = err.name === 'TimeoutError' || err.name === 'AbortError';
    await sendTelegramAlert(`${timedOut ? '⏱️ Timed out' : '🔴 Failed'}: ${feature} for user:${user.id.slice(0, 8)}`);
    return res.status(timedOut ? 504 : 500).json({ error: 'That did not work, and it did not count as one of your runs. Please try again.' });
  }
}
