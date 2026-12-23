// AI tools for the editor (/write), served by /api/ai?action=workspace.
//   mode 'review' → the AI Supervisor's comments on one chapter
//   mode 'draft'  → a first draft of one section, citing only papers we looked up
//   mode 'slides' → defence slides made from the chapters (/slides)
// Prompts are resolved here from ai-prompts.js; the browser only sends the student's work.

import { supabaseAdmin } from './supabase-admin.js';
import { rateLimitCheck } from './rate-limit.js';
import { checkDailyCap, checkUserCap } from './usage-tracker.js';
import { reserveRun, syncRunCount } from './run-reservation.js';
import { sendTelegramAlert, sendTelegramAlertOnce } from './telegram.js';
import { callAnthropic } from './anthropic-proxy.js';
import { extractModelJson } from './parse-model-json.js';
import { logServerGenerationFailure } from './generation-failure.js';
import { fetchPapersForValidation, fetchPapersForLitMap } from './papers.js';
import { readPapers } from './paper-text.js';
import { getWorkspaceSystemPrompt, chapterKind } from './ai-prompts.js';
import { isRefusal, REFUSAL_MESSAGE } from './claude-model.js';
import { validate, WorkspaceSchema } from './validate.js';
import { WORKSPACE_LIMITS } from './free-limits.js';
import { generateTraceId, traceLog } from './trace.js';
import { findQuote } from './quote.js';

const MODES = {
  review: { runKey: 'chapter_check', feature: 'ai-supervisor', maxTokens: 3500, effort: 'medium' },
  draft:  { runKey: 'chapter_draft', feature: 'section-draft', maxTokens: 3000, effort: 'low' },
  slides: { runKey: 'project_slides', feature: 'defence-slides', maxTokens: 7000, effort: 'low' },
};

const KINDS = ['problem', 'source', 'panel', 'good'];
const MAX_COMMENTS = 8;
const OTHER_CHAPTERS_CHARS = 120000; // about 30k tokens, which keeps us in the cheaper price band
// Drafting has to finish inside Vercel's 60 seconds: find papers, read them, then write.
const PAPER_WAIT_MS = 9000;
const PAPERS_AND_READING_MS = 14000;
const DRAFT_WAIT_MS = 41000;
export const ADD_SOURCE = '[add a source]';

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Highest number of runs this plan allows, or null when there is no lifetime limit. */
export function workspaceLimit(runKey, paidFeatures) {
  if (paidFeatures.includes('defense_pack') || paidFeatures.includes('express_defense')) return null;
  return WORKSPACE_LIMITS[runKey][paidFeatures.includes('student_pack') ? 'student_pack' : 'free'];
}

/**
 * Keeps only comments we can stand behind: a known kind, some text, and a quote
 * that really is in the chapter.
 */
export function cleanReview(parsed, text) {
  const seen = new Set();
  const comments = (Array.isArray(parsed?.comments) ? parsed.comments : [])
    .map(c => ({
      quote: str(c?.quote, 400),
      kind:  KINDS.includes(c?.kind) ? c.kind : 'problem',
      title: str(c?.title, 80),
      body:  str(c?.body, 600),
      fix:   str(c?.fix, 400),
    }))
    .filter(c => {
      if (!c.title || !c.body || seen.has(c.quote) || !findQuote(text, c.quote)) return false;
      seen.add(c.quote);
      return true;
    })
    .slice(0, MAX_COMMENTS);
  return { summary: str(parsed?.summary, 600), comments };
}

// "(Adeyemi & Musa, 2019)" or "(World Bank, 2020; Bello, 2018)": the model is told to
// cite by number, so a name and year in brackets came from memory and can't be trusted.
const NAMED_CITATION = /\(\s*(?:see\s+|e\.g\.,?\s*)?[A-Z][^()]{1,120}?,?\s+(?:19|20)\d{2}[a-z]?(?:\s*;[^()]{1,160})?\s*\)/g;
// "Adeyemi and Musa (2019) found": same problem, written into the sentence.
const NARRATIVE_CITATION = /\b[A-Z][\w'’-]+(?:\s+(?:and|&)\s+[A-Z][\w'’-]+|\s+et al\.?)?\s+\((?:19|20)\d{2}[a-z]?\)/g;

// Dates and laws look the same but are not citations.
const MONTH = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/;
const LAW = /\b(Act|Law|Policy|Decree|Constitution|Regulations?|Bill)\s+\(/;

/**
 * Turns [P1, P3] into one token per paper, drops numbers that aren't in the list and
 * replaces citations written from memory with a visible gap.
 * @returns {{ text: string, used: number[] }} used = zero-based paper indexes
 */
export function cleanCitations(text, paperCount) {
  const used = [];
  const cleaned = String(text ?? '')
    .replace(NAMED_CITATION, found => (MONTH.test(found) ? found : ADD_SOURCE))
    .replace(NARRATIVE_CITATION, (found, at, whole) => {
      if (LAW.test(found)) return found;
      const startsSentence = /(^|[.!?]\s+)$/.test(whole.slice(0, at));
      return `${startsSentence ? 'One' : 'one'} study ${ADD_SOURCE}`;
    })
    .replace(/\[\s*P\s*\d+(?:\s*[,;]\s*P?\s*\d+)*\s*\]/gi, group => {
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
export function cleanDraft(parsed, papers, work = null) {
  const used = [];
  const clean = value => {
    const result = cleanCitations(str(value, 6000), papers.length);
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
    check: (Array.isArray(parsed?.check) ? parsed.check : []).map(c => str(c, 240)).filter(Boolean).slice(0, 4),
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

Leave your comments as JSON.`;
}

const SLIDE_COUNT = { 5: 6, 10: 10, 15: 13 }; // besides the title slide and the last one

function slidesMessage(body) {
  const figures = body.figures ?? [];
  return `PROJECT\n${projectBlock(body)}

CHAPTERS
${otherChapters(body.others, 60000)}

CHARTS AND TABLES THE STUDENT MADE
${figures.length ? figures.map((f, i) => `[${i + 1}] ${f}`).join('\n\n') : 'None.'}

The student has ${body.minutes} minutes to present. Make ${SLIDE_COUNT[body.minutes]} slides at most, as JSON.`;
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

const paperBlock = p => `${p.title} (${p.year})\nSummary: ${str(p.abstract, 900)}${p.passages?.length ? `\nPassages from inside it:\n${p.passages.map(t => `"${t}"`).join('\n')}` : ''}`;

// Everything of the student's that a figure may be copied from.
const studentWork = body => [projectBlock(body), body.text, body.notes, body.heading, ...(body.others ?? []).map(o => o.text)].join('\n');

function draftMessage(body, papers) {
  const list = papers.length
    ? papers.map((p, i) => `[P${i + 1}] ${paperBlock(p)}`).join('\n\n')
    : 'None found. Do not cite anything: write [add a source] where a source is needed.';
  return `PROJECT\n${projectBlock(body)}

OTHER CHAPTERS
${otherChapters(body.others, 60000)}

THIS CHAPTER SO FAR: ${str(body.title, 200)}
<this_chapter>
${body.text || 'Empty.'}
</this_chapter>

PAPERS
${list}

THE CHAPTER'S OTHER SECTIONS, written separately. Do not cover these:
${(body.sections ?? []).map(s => `- ${str(s, 200)}`).join('\n') || 'Not listed.'}

THE STUDENT'S NOTES FOR THIS SECTION
<notes>
${str(body.notes, 6000) || 'None.'}
</notes>

Write the section "${str(body.heading, 200)}" in about ${body.length} words, as JSON.`;
}

// Only papers we can cite honestly: an abstract to go on, a named author and a year.
export function citablePapers(...lists) {
  const seen = new Set();
  return lists.flat().filter(p => {
    const key = String(p?.title ?? '').toLowerCase();
    if (!key || seen.has(key) || !p.abstract || !p.year || !p.authors?.length) return false;
    seen.add(key);
    return true;
  }).slice(0, 14);
}

async function findPapers(body) {
  const topic = str(body.student?.topic, 500);
  if (!topic) return [];
  const kind = chapterKind(body.section, body.title);
  if (kind === 'abstract' || kind === 'conclusion') return [];
  const started = Date.now();
  const search = Promise.all([
    kind === 'literature' ? fetchPapersForValidation(`${str(body.heading, 120)} ${topic}`.slice(0, 200)) : { papers: [] },
    fetchPapersForLitMap(topic),
  ]).then(results => citablePapers(...results.map(r => r.papers)));
  const giveUp = new Promise(resolve => setTimeout(() => resolve([]), PAPER_WAIT_MS));
  const papers = await Promise.race([search, giveUp]).catch(() => []);
  return readPapers(papers, `${body.heading} ${topic} ${str(body.notes, 1000)}`, { ms: PAPERS_AND_READING_MS - (Date.now() - started) });
}

// ── Endpoint ──────────────────────────────────────────────────────────────────

/**
 * @param {object} req - body: WorkspaceSchema (mode, section, title, text, others, student, plan, and for drafts heading, notes, length)
 * @param {object} res - 200: { summary, comments } or { blocks, sources, readInside, check }, both with runsUsed
 */
export async function handleWorkspace(req, res) {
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
      rateLimitCheck(req, { userDay: 40, ipDay: 120, prefix: 'workspace' }),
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

  const userCap = await checkUserCap(user.id, isPaid);
  if (!userCap.allowed) {
    return res.status(429).json({ error: "You've reached today's usage limit. It resets at midnight UTC. Your writing is not affected." });
  }

  const limit = workspaceLimit(runKey, paidFeatures);
  const run = limit === null
    ? { allowed: true, reservedCount: (Number(dbRunCounts[runKey]) || 0) + 1, refund: () => Promise.resolve() }
    : await reserveRun({ dbKey: runKey, userId: user.id, limit, dbRunCounts });
  if (!run.allowed) {
    return res.status(429).json({ code: 'LIMIT', runsUsed: limit, error: isPaid ? 'You have used every run in your plan.' : 'You have used your free runs. The Student Plan gives you more.' });
  }

  try {
    const papers = body.mode === 'draft' ? await findPapers(body) : [];
    const kind = chapterKind(body.section, body.title);
    const { response, data } = await callAnthropic({
      feature, userId: user.id, max_tokens: maxTokens, effort, traceId,
      system:   getWorkspaceSystemPrompt(body.mode, kind),
      messages: [{ role: 'user', content: body.mode === 'review' ? reviewMessage(body) : body.mode === 'slides' ? slidesMessage(body) : draftMessage(body, papers) }],
      ...(body.mode === 'draft' && { timeoutMs: DRAFT_WAIT_MS }),
    });

    if (!response.ok) {
      await run.refund();
      if (isRefusal(data)) return res.status(422).json({ error: REFUSAL_MESSAGE });
      traceLog(traceId, 'error', `[ai/workspace] Anthropic ${response.status}:`, String(data?.error?.message || '').slice(0, 200));
      return res.status(response.status === 429 ? 429 : 503).json({ error: 'FYPro is busy right now. Please try again in a minute.' });
    }

    const json = extractModelJson(data);
    const result = !json.ok ? null
      : body.mode === 'review' ? cleanReview(json.parsed, body.text)
      : body.mode === 'slides' ? cleanSlides(json.parsed, body.minutes, (body.figures ?? []).length)
      : cleanDraft({ ...json.parsed, blocks: dropSpill(Array.isArray(json.parsed?.blocks) ? json.parsed.blocks : [], body.heading, body.sections) }, papers, ['results', 'conclusion', 'abstract'].includes(kind) ? studentWork(body) : null);
    const usable = result && (result.blocks?.length || result.slides?.length >= 3 || result.summary || result.comments?.length);
    if (!usable) {
      await run.refund();
      await logServerGenerationFailure({ userId: user.id, feature: runKey, errorMessage: `unusable output (${json.reason ?? 'empty'})` });
      return res.status(422).json({ error: 'That came back unusable, so it did not count as one of your runs. Please try again.' });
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
