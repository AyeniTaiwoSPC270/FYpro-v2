// FYPro — Shared paper-fetch module
// Primary: Semantic Scholar → Fallback: OpenAlex → Last resort: Crossref

import { createHash } from 'crypto';
import { getCached, setCached } from './cache.js';
import { titleKey } from './repeats.js';

// The findings come at the end of an abstract, so a short limit cuts off the part that matters.
const ABSTRACT_MAX = 2500;
const TTL_VALIDATOR = 7 * 24 * 3600;  // 7 days
const TTL_LITMAP    = 3 * 24 * 3600;  // 3 days
const TTL_CITE      = 7 * 24 * 3600;  // 7 days

// ── Public API ────────────────────────────────────────────────────────────────

export async function fetchPapersForValidation(topic) {
  const found = await fetchWithCache(topic, 10, 'validator', TTL_VALIDATOR);
  const papers = sharingTopic(found.papers, topic).slice(0, 5);
  return { ...found, papers, status: papers.length ? found.status : 'no_papers_found', sparse_literature: papers.length < 3 };
}

export async function fetchPapersForLitMap(topic) {
  return fetchWithCache(topic, 20, 'litmap', TTL_LITMAP);
}

/**
 * One narrow search for the editor's drafts: a claim that needs a source, or one part of the topic.
 * @returns {Promise<Array|null>} null when we could not search, which is not the same as finding nothing
 */
export async function fetchPapersForClaim(words) {
  const query = sanitizeOutbound(searchQueries(words)[0]);
  if (!query) return [];
  const cacheKey = `papers:claim:${createHash('sha256').update(query.toLowerCase()).digest('hex')}`;
  const cached = await getCached(cacheKey);
  if (cached) return cached;
  const found = await searchOpenAlex(query, 6);
  if (found?.length) {
    const papers = dedupe(found);
    setCached(cacheKey, papers, TTL_CITE);
    return papers;
  }
  const backup = await tryCrossref(query, 6, true);
  return backup.length ? backup : found;
}

/** Fills in the journal, volume and pages that a paper we found is missing. Returns the paper as it was if it can't. */
export async function completeReference(paper) {
  if (paper.type === 'thesis' || (paper.venue && paper.volume && paper.pages)) return paper;
  const found = paper.doi ? (await fetchPapersToCite(paper.doi))[0] : await sameWork(paper);
  if (!found) return paper;
  const out = { ...paper };
  for (const f of ['doi', 'venue', 'volume', 'issue', 'pages', 'publisher']) out[f] ??= found[f];
  return Object.fromEntries(Object.entries(out).filter(([, value]) => value !== undefined));
}

// The same paper with its journal, for one that came without a DOI. The title, the year and an author all have to match.
async function sameWork(paper) {
  const last = name => String(name ?? '').toLowerCase().split(/[\s,]+/).filter(part => part.length > 2);
  const authors = new Set((paper.authors ?? []).flatMap(last));
  const same = p => p.venue && titleKey(p.title) === titleKey(paper.title) && Math.abs((p.year ?? 0) - (paper.year ?? 0)) <= 1 && p.authors.some(a => last(a).some(part => authors.has(part)));
  const lists = [searchOpenAlex(sanitizeOutbound(paper.title), 5), tryCrossref(sanitizeOutbound(paper.title), 5)];
  // OpenAlex answers sooner, so Crossref is only waited for when it has nothing.
  return (await lists[0])?.find(same) ?? (await lists[1]).find(same);
}

// Crossref refuses a second question while it is still on the first, so they wait their turn.
let crossrefTurn = Promise.resolve();
function inTurn(ask) {
  const answer = crossrefTurn.then(ask);
  crossrefTurn = answer.catch(() => {});
  return answer;
}

/**
 * Does a typed reference turn up? The title has to be inside the entry. Null when we couldn't look, which is not the same as no.
 * OpenAlex answers several at once and fast, so Crossref is only asked about what OpenAlex doesn't have.
 * @param {string} entry - one whole reference, in any style
 * @param {number} [timeoutMs] - for everything, waiting for a turn included
 */
export async function referenceExists(entry, timeoutMs = 25000) {
  const until = Date.now() + timeoutMs;
  const flat = t => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const whole = flat(entry);
  const asked = sanitizeOutbound(entry).slice(0, 300);
  // The title usually follows the year. OpenAlex is asked for that, Crossref for the whole line.
  const title = /\b(?:19|20)\d\d[a-z]?\)?[.,]?\s*['‘"“]?([^.'’"”]{15,200})/.exec(asked)?.[1].replace(/\s*\([^)]*$/, '') || asked; // "(7th ed" is not part of it
  // The indexes sometimes keep a footnote number on the end ("a unified view1"), and students leave subtitles out.
  const inside = theirs => {
    const listed = flat(theirs).replace(/\d+$/, '');
    return (listed.length > 14 && whole.includes(listed.slice(0, 80))) || (flat(title).length > 20 && listed.startsWith(flat(title)));
  };
  const get = async (url, tries = 3) => {
    const left = until - Date.now();
    if (left < 500) return null;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'FYPro/2.0 (mailto:hello@fypro.app)' }, signal: AbortSignal.timeout(left) });
      if (res.status === 429 && tries > 1) {
        await new Promise(r => setTimeout(r, 1000));
        return get(url, tries - 1);
      }
      return res.ok ? await res.json() : null;
    } catch { return null; }
  };
  const openalex = await get(`https://api.openalex.org/works?filter=title.search:${encodeURIComponent(title.replace(/[^\p{L}\p{N} ]+/gu, ' '))}&per_page=5&mailto=hello@fypro.app${openAlexKey()}`);
  if (openalex?.results?.some(w => inside(w.title))) return true;
  const crossref = await inTurn(() => get(`https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(asked)}&rows=5&select=title`));
  if (crossref?.message?.items?.some(w => inside(w.title?.[0]))) return true;
  return crossref && openalex ? false : null;
}

// For the editor's Sources panel. A DOI, or a link with one in it, finds that exact work.
export async function fetchPapersToCite(query) {
  const doi = extractDoi(query);
  if (!doi) return (await fetchWithCache(query, 8, 'cite', TTL_CITE)).papers;

  const cacheKey = `papers:doi:${createHash('sha256').update(doi.toLowerCase()).digest('hex')}`;
  const cached = await getCached(cacheKey);
  if (cached) return cached;
  const work = await getJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
  let paper = work?.message ? fromCrossref(work.message) : null;
  if (!paper) {
    const other = await getJson(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}${openAlexKey().replace('&', '?')}`);
    paper = other ? fromOpenAlex(other) : null;
  }
  const papers = paper ? [paper] : [];
  if (papers.length) setCached(cacheKey, papers, TTL_CITE);
  return papers;
}

export function extractDoi(text) {
  const found = /\b10\.\d{4,9}\/[^\s"<>]+/i.exec(safeDecode(String(text ?? '')))?.[0];
  if (!found) return null;
  const trimmed = found.replace(/[?#&].*$/, '').replace(/[.,;:'\]]+$/, '');
  // A closing bracket belongs to the DOI only when it was opened inside it.
  return trimmed.endsWith(')') && !trimmed.includes('(') ? trimmed.slice(0, -1) : trimmed;
}

function safeDecode(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

async function getJson(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'FYPro/2.0 (mailto:hello@fypro.app)' }, signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// ── Cache layer ───────────────────────────────────────────────────────────────

async function fetchWithCache(topic, count, feature, ttl) {
  const normalized = normalizeTopic(topic);
  if (!normalized || normalized.length < 5) {
    return { papers: [], status: 'no_papers_found', sparse_literature: false, cache_hit: false };
  }

  const hash     = createHash('sha256').update(normalized).digest('hex');
  const cacheKey = `papers:v6:${feature}:${hash}`;

  const cached = await getCached(cacheKey);
  if (cached) {
    return { ...cached, cache_hit: true };
  }

  // In the Sources panel people paste whole titles, so search for exactly what they typed.
  const result = await fetchPapers(topic, normalized, count, feature === 'cite' ? null : searchQueries(topic));

  if (result.papers.length > 0) {
    setCached(cacheKey, result, ttl); // fire and forget
  }

  return { ...result, cache_hit: false };
}

// ── Core fallback chain ───────────────────────────────────────────────────────

async function fetchPapers(rawTopic, normalizedTopic, count, searches) {
  const outbound = sanitizeOutbound(rawTopic);
  const queries = searches ?? [rawTopic];
  if (!outbound) {
    return { papers: [], status: 'no_papers_found', sparse_literature: false };
  }

  // Phase 1: Semantic Scholar + OpenAlex in parallel (handles the vast majority of topics)
  const [ssPapers, ...oaLists] = await Promise.all([
    trySemanticScholar(sanitizeOutbound(queries[0]), count),
    ...queries.map(q => tryOpenAlex(sanitizeOutbound(q), count)),
  ]);
  // Take turns, so a long topic's second search isn't cut off by the first.
  const oaPapers = oaLists[0].flatMap((p, i) => [p, ...oaLists.slice(1).map(l => l[i])]).concat(...oaLists.slice(1).map(l => l.slice(oaLists[0].length))).filter(Boolean);
  let papers = dedupe([...ssPapers, ...oaPapers].filter(p => !wholeIssue(p)));

  // Phase 2: still sparse — broadened SS + Crossref in parallel
  if (papers.length < 3) {
    const broadened = sanitizeOutbound(normalizedTopic);
    const [broadenedPapers, crPapers] = await Promise.all([
      (broadened && broadened !== outbound) ? trySemanticScholar(broadened, count) : Promise.resolve([]),
      tryCrossref(outbound, count),
    ]);
    papers = dedupe([...papers, ...broadenedPapers, ...crPapers].filter(p => !wholeIssue(p)));
  }

  const final  = (searches ? onTopic(papers, rawTopic, Math.min(count, 8)) : papers).slice(0, count);
  const sparse = final.length < 3;
  const allMetadataOnly = final.length > 0 && final.every(p => !p.abstract && p.source === 'crossref');
  const status = final.length === 0 ? 'no_papers_found'
               : allMetadataOnly ? 'metadata_only'
               : 'ok';

  return { papers: final, status, sparse_literature: sparse };
}

// ── Semantic Scholar ──────────────────────────────────────────────────────────

async function trySemanticScholar(topic, count) {
  const fields = 'title,abstract,authors,year,externalIds,citationCount,tldr,venue,journal,publicationTypes,openAccessPdf';
  const url    = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(topic)}&limit=${count}&fields=${fields}`;
  const key    = process.env.SEMANTIC_SCHOLAR_API_KEY;
  const hdrs   = { 'User-Agent': 'FYPro/2.0 (mailto:hello@fypro.app)', ...(key && { 'x-api-key': key }) };

  try {
    let res = await fetch(url, { headers: hdrs, signal: AbortSignal.timeout(8000) });

    // 429: wait 1s and retry once before falling through
    if (res.status === 429) {
      await new Promise(r => setTimeout(r, 1000));
      res = await fetch(url, { headers: hdrs, signal: AbortSignal.timeout(8000) });
      if (res.status === 429) {
        console.warn('[papers] Semantic Scholar 429 (x2) — falling through');
        return [];
      }
    }
    if (!res.ok) return [];

    const json = await res.json();
    // Validate shape before using
    if (!json.data || !Array.isArray(json.data)) return [];

    return json.data
      .filter(p => p && typeof p.title === 'string')
      .map(p => ({
        title:         cleanTitle(sanitizeString(p.title, 600))?.slice(0, 300),
        authors:       (p.authors || []).map(a => sanitizeString(a.name, 100)).filter(Boolean),
        year:          typeof p.year === 'number' ? p.year : null,
        abstract:      sanitizeString(p.abstract || p.tldr?.text || null, ABSTRACT_MAX),
        doi:           p.externalIds?.DOI || null,
        url:           sanitizeUrl(`https://www.semanticscholar.org/paper/${p.paperId}`),
        citationCount: typeof p.citationCount === 'number' ? p.citationCount : 0,
        source:        'semantic_scholar',
        ...freeCopies([p.openAccessPdf?.url], p.externalIds?.PubMedCentral),
        ...details({ type: p.publicationTypes?.includes('Book') ? 'book' : 'article', venue: p.journal?.name || p.venue, volume: p.journal?.volume, pages: p.journal?.pages }),
      }))
      .filter(p => p.title);
  } catch {
    return [];
  }
}

// ── OpenAlex ──────────────────────────────────────────────────────────────────

// Without a key OpenAlex allows about 100 searches a day and refuses several at once.
const openAlexKey = () => (process.env.OPENALEX_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENALEX_API_KEY)}` : '');

const tryOpenAlex = async (topic, count) => (await searchOpenAlex(topic, count)) ?? [];

/** null when the service refused or failed */
async function searchOpenAlex(topic, count) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(topic)}&per_page=${count}&mailto=hello@fypro.app${openAlexKey()}`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'FYPro/2.0 (mailto:hello@fypro.app)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.warn(`[papers] OpenAlex ${res.status}`);
      return null;
    }

    const json = await res.json();
    if (!json.results || !Array.isArray(json.results)) return null;

    return json.results
      .map(fromOpenAlex)
      .filter(Boolean);
  } catch {
    return null;
  }
}

// ── Crossref ──────────────────────────────────────────────────────────────────

async function tryCrossref(topic, count, withSummary = false) {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(topic)}&rows=${count}${withSummary ? '&filter=has-abstract:true' : ''}`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'FYPro/2.0 (mailto:hello@fypro.app)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];

    const json = await res.json();
    const items = json.message?.items;
    if (!Array.isArray(items)) return [];

    return items
      .map(fromCrossref)
      .filter(Boolean);
  } catch {
    return [];
  }
}

// ── One work, from each service's shape to ours ─────────────────────────────────

const TYPES = {
  book: 'book', monograph: 'book', 'edited-book': 'book', 'reference-book': 'book',
  dissertation: 'thesis', report: 'report',
};

/** What a reference needs beyond title, authors and year. Empty fields are left out. */
function details({ type, venue, volume, issue, pages, publisher }) {
  const kind = TYPES[type] ?? 'article';
  const out = {
    type: kind,
    venue: kind === 'article' ? sanitizeString(venue, 200) : null,
    volume: sanitizeString(volume, 30), issue: sanitizeString(issue, 30), pages: sanitizeString(pages, 40),
    publisher: sanitizeString(publisher, 200),
  };
  return Object.fromEntries(Object.entries(out).filter(([, value]) => value));
}

// Links to free copies, for paper-text.js. PMC blocks programs, so its papers come from Europe PMC.
function freeCopies(links, pmcid) {
  const id = /\d{4,}/.exec(String(pmcid ?? ''))?.[0];
  const pdfs = links.map(sanitizeUrl).filter(u => u && !/ncbi\.nlm\.nih\.gov/.test(u));
  const fullText = [...new Set([...(id ? [`https://www.ebi.ac.uk/europepmc/webservices/rest/PMC${id}/fullTextXML`] : []), ...pdfs])].slice(0, 3);
  return fullText.length ? { fullText } : {};
}

// Words too common in titles to show that a summary belongs to one.
const ANY_TITLE = new Set('study studies effect effects impact impacts analysis among between case from with their using based approach role review evidence selected towards into some factors this that what nigeria nigerian state'.split(' '));

/**
 * OpenAlex sometimes gives one article the summary of another, mostly from a whole journal issue. A summary that shares
 * fewer than two real words with a long title is not trusted, so nothing is ever cited for what it says.
 */
export function wrongSummary(title, abstract) {
  if (!abstract || abstract.length < 200) return false;
  const stems = t => new Set((String(t).toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter(w => !ANY_TITLE.has(w)).map(w => w.slice(0, 5)));
  const asked = stems(title);
  if (asked.size < 4) return false;
  const there = stems(abstract);
  return [...asked].filter(w => there.has(w)).length < 2;
}

// A journal issue listed as if it were one paper: "October 2020", or "... Volume 6 Number 4".
const ISSUE_TITLE = /^(?:january|february|march|april|may|june|july|august|september|october|november|december),?\s+(?:19|20)\d\d$|\bvol(?:ume|\.)\s*\d+\s*[,:.]?\s*(?:number|no\.|issue)\s*\d+/i;
const wholeIssue = paper => ISSUE_TITLE.test(paper.title ?? '');

function fromOpenAlex(w) {
  if (w?.is_paratext) return null;
  const title = typeof w?.title === 'string' ? cleanTitle(sanitizeString(w.title, 600))?.slice(0, 300) : null;
  if (!title) return null;
  const { volume, issue, first_page: first, last_page: last } = w.biblio ?? {};
  const abstract = sanitizeString(reconstructAbstract(w.abstract_inverted_index), ABSTRACT_MAX);
  const mixedUp = wrongSummary(title, abstract);
  return {
    title,
    authors:       (w.authorships || []).map(a => sanitizeString(a.author?.display_name, 100)).filter(Boolean),
    year:          typeof w.publication_year === 'number' ? w.publication_year : null,
    abstract:      mixedUp ? '' : abstract,
    doi:           w.doi ? w.doi.replace('https://doi.org/', '') : null,
    url:           sanitizeUrl(w.primary_location?.landing_page_url || null),
    citationCount: typeof w.cited_by_count === 'number' ? w.cited_by_count : 0,
    source:        'openalex',
    ...(!mixedUp && freeCopies([w.best_oa_location, ...(w.locations || [])].map(l => l?.pdf_url), w.ids?.pmcid)),
    ...details({ type: /\((?:[\w' ]+ )?(?:thesis|dissertation)\)/i.test(title) ? 'dissertation' : w.type, venue: w.primary_location?.source?.type === 'repository' ? null : w.primary_location?.source?.display_name, volume, issue, pages: first && last && first !== last ? `${first}-${last}` : first,
      publisher: w.type === 'dissertation' ? w.authorships?.[0]?.institutions?.[0]?.display_name : null }),
  };
}

function fromCrossref(item) {
  const title = typeof item?.title?.[0] === 'string' ? cleanTitle(sanitizeString(item.title[0], 600))?.slice(0, 300) : null;
  if (!title) return null;
  const year = item.published?.['date-parts']?.[0]?.[0] ?? null;
  const kind = TYPES[item.type];
  return {
    title,
    authors: (item.author || [])
      .map(a => sanitizeString([a.given, a.family].filter(Boolean).join(' ') || a.name, 100))
      .filter(Boolean),
    year:          typeof year === 'number' ? year : null,
    abstract:      sanitizeString(item.abstract?.replace(/^\s*<jats:title>[^<]*<\/jats:title>/, ''), ABSTRACT_MAX),
    doi:           item.DOI || null,
    url:           sanitizeUrl(item.URL || null),
    citationCount: 0,
    source:        'crossref',
    ...details({ type: item.type, venue: item['container-title']?.[0], volume: item.volume, issue: item.issue, pages: item.page, publisher: kind ? item.publisher : null }),
  };
}

// ── Search words ──────────────────────────────────────────────────────────────

// Words that say how a project is framed, not what it is about.
const FRAMING = new Set(('about across after against all among and are based before being between both but during each for from had has have into its level low high new not other over per some such than that the their them there these they this those through toward towards under upon use used uses using via was were what when where which while who with within without '
  + 'analysis appraisal assessment case comparative construction design determination development effect effects evaluation examination examining exploratory impact implementation influence investigation investigating relationship role study survey towards '
  + 'area areas attending federal government inner local model progressive selected state system systems university various '
  + 'ansys matlab mechanical parametric python spss tph '
  + 'conceptual empirical framework gap gaps literature previous related review studies theoretical works '
  + 'nigeria nigerian lagos abuja kano ibadan kaduna enugu ogun oyo osun ekiti imo delta rivers anambra borno bauchi sokoto kebbi zamfara kogi kwara benue plateau nasarawa taraba gombe yobe adamawa').split(' '));
const SHORT_ENOUGH = 7;   // words
const PER_SEARCH   = 6;

/**
 * OpenAlex only finds papers that hold every word, so a full project title often finds none.
 * A short topic is searched as it is. A long one becomes its key words, in two searches when there are many.
 * @returns {string[]} one or two searches
 */
export function searchQueries(topic) {
  const text = String(topic ?? '').trim();
  if (text.split(/\s+/).length <= SHORT_ENOUGH) return [text];
  const beforeCase = text.replace(/[:;,(\-–\s]+(?:an?\s+)?(?:comparative\s+|exploratory\s+)?(?:case\s+)?study of\b.*$/i, '');
  const source = beforeCase.split(/\s+/).length >= 3 ? beforeCase : text;
  const words = [...new Set((source.toLowerCase().match(/[\p{L}\d][\p{L}\d-]{2,}/gu) ?? []).filter(w => !FRAMING.has(w) && /\p{L}/u.test(w)))];
  if (words.length < 2) return [text];
  if (words.length <= PER_SEARCH + 2) return [words.join(' ')];
  return [words.slice(0, PER_SEARCH).join(' '), words.slice(-PER_SEARCH).join(' ')];
}

/**
 * "Effect of heat treatment on the hardness, strength and corrosion of Al alloys" is about three things.
 * One search for the whole title misses papers on just one of them, so each gets its own.
 * @returns {string[]} up to four searches, or none when the title has a single part
 */
export function topicParts(topic) {
  const found = /^(.*?)\bon\s+(?:the\s+)?(.+?)\s+(?:of|in|among|for)\s+(.+)$/i.exec(String(topic ?? '').replace(/\s+/g, ' ').trim());
  if (!found) return [];
  const parts = found[2].split(/\s*(?:,|;|&|\band\b)\s*/i).map(p => p.trim()).filter(p => p.length > 3);
  if (parts.length < 2) return [];
  const about = found[3].replace(/[:;(].*$/, '').replace(/\s+(?:in|at|within|used|produced|from)\s+.*$/i, '');
  const key = (text, max) => (text.toLowerCase().match(/[\p{L}\d][\p{L}\d-]+/gu) ?? []).filter(w => w.length > 2 && !FRAMING.has(w)).slice(0, max);
  // A short cause ("social media") belongs in the search. A long one would make it find nothing.
  const cause = key(found[1], 9);
  const rest = cause.length && cause.length <= 3 ? [...cause, ...key(about, 1)] : key(about, 4);
  return [...new Set(parts.map(p => [...key(p, 2), ...rest].join(' ')))].slice(0, 4);
}

const ON_TOPIC = 0.45;

const stem = w => (w.length > 5 ? w.replace(/(?:ations?|ings?|ies|es|s|ed|e)$/, '') : w);
const topicWords = topic => [...new Set((String(topic ?? '').toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter(w => !FRAMING.has(w)).map(stem))];

// Words that fit almost any project. Two papers that both say "app" and "students" can be about anything.
const COMMON = new Set(('app application mobile phone smartphone android web website online digital computer software platform internet tool technology management '
  + 'student undergraduate learner pupil teacher lecturer staff people school college education campus help build make create take give provide report record improve performance '
  + 'selected small large new factor problem challenge knowledge perception attitude').split(' ').map(stem));

// A short word has to stand alone, or "ash" is found in "washing" and "app" in "approach".
const mentions = (text, word) => (word.length > 3 ? text.includes(word) : new RegExp(`(?<!\\p{L})${word}(?:e?s)?(?!\\p{L})`, 'u').test(text));

/**
 * For the topic check, where a short honest list beats a full one: a paper stays only if it has two of the
 * topic's own words, or the one word a very short topic has. One of them has to say what the topic is about.
 */
export function sharingTopic(papers, topic) {
  const words = topicWords(topic);
  if (!words.length) return papers;
  const need = Math.min(2, words.length);
  const telling = words.filter(w => !COMMON.has(w) && !COMMON.has(w.replace(/s$/, '')));
  return papers.filter(p => {
    const text = `${p.title} ${p.abstract ?? ''}`.toLowerCase();
    const found = words.filter(w => mentions(text, w));
    return found.length >= need && (!telling.length || found.some(w => telling.includes(w)));
  });
}

/**
 * Leaves out papers that share only the topic's common words. For "cassava peel ash in concrete", a paper on brick
 * concrete matches on "concrete", which every result has. A word counts for more the better it tells the results apart.
 * @param {number} atLeast - the best this many stay, however thin the literature is
 */
export function onTopic(papers, topic, atLeast) {
  const words = topicWords(topic);
  const texts = papers.map(p => `${p.title} ${p.abstract ?? ''}`.toLowerCase());
  const weights = words.map(w => { const share = texts.filter(t => t.includes(w)).length / texts.length; return share * (1 - share); });
  const total = weights.reduce((a, b) => a + b, 0);
  if (papers.length <= atLeast || !total) return papers;
  const score = texts.map((t, i) => {
    const found = words.reduce((sum, w, n) => sum + (t.includes(w) ? weights[n] : 0), 0) / total;
    return papers[i].abstract ? found : found * 1.5; // a title alone holds fewer words
  });
  const bar = Math.min(ON_TOPIC, [...score].sort((a, b) => b - a)[atLeast - 1]);
  return papers.filter((_, i) => score[i] >= bar);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function normalizeTopic(topic) {
  if (!topic || typeof topic !== 'string') return '';
  return topic
    .toLowerCase()
    .replace(/[^\w\s-]/g, ' ')
    .replace(/(\s)-|-(\s)/g, ' ')
    // Remove study-framing prefixes common in Nigerian FYP titles
    .replace(/\b(an?\s+)?(study|analysis|investigation|examination|assessment|evaluation)\s+(of|into|on)\s+/gi, '')
    .replace(/\bimpact\s+of\s+/gi, '')
    .replace(/^(a |an |the )/i, '')
    // Remove geographic modifiers
    .replace(/\s+in\s+(nigeria|lagos|abuja|kano|ibadan|kaduna|enugu|port harcourt|ogun|oyo|osun|ekiti|imo|delta|rivers|anambra|borno|bauchi|sokoto|kebbi|zamfara|niger|kogi|kwara|benue|plateau|nasarawa|taraba|gombe|yobe|adamawa|akwa ibom)(\s+state)?\b.*/gi, '')
    .replace(/\s+in\s+\w+\s+state\b.*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeOutbound(topic) {
  if (!topic || typeof topic !== 'string') return '';
  const cleaned = topic
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .trim()
    .slice(0, 500);
  return cleaned.length >= 5 ? cleaned : '';
}

// The indexes send some text as web codes, "&amp;" or "&#39;", and now and then coded twice.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '\u2013', mdash: '\u2014', rsquo: '\u2019', lsquo: '\u2018' };
const decodeEntities = text => text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (code, name) => {
  if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? code;
  const point = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return point <= 0x10ffff ? String.fromCodePoint(point) : code;
});

// A title lifted from a PDF can carry the repository's banner, with each line printed twice.
const BANNER = /^DigitalCommons@University of Nebraska\s*-\s*Lincoln\s+/i;
const printedTwice = /(^|\s)((?:\S+\s+){3,}\S+)\s+\2(?=\s|$)/g;
const cleanTitle = title => title && calmTitle(title.replace(printedTwice, '$1$2').replace(BANNER, ''));

function sanitizeString(value, maxLen) {
  if (value == null) return null;
  // Loop until stable — handles nested/malformed tag patterns in API responses.
  // Codes are turned back first, so one can't bring a tag in after the tags are gone.
  let str = String(value);
  let prev;
  do { prev = str; str = decodeEntities(str).replace(/<[^>]*>/g, ''); } while (str !== prev);
  str = str
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return str.length >= 1 ? str : null;
}

function sanitizeUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  return trimmed.startsWith('https://') ? trimmed : null;
}

function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return null;
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number') words[pos] = word;
    }
  }
  const text = words.filter(Boolean).join(' ').trim();
  return text.length >= 10 ? text : null;
}

const PLACE = /\b(nigeria\w*|africa\w*|lagos|abuja|kano|ibadan|kaduna|enugu|ogun|oyo|osun|ekiti|kwara|ghana|kenya|india|portland)\b/g;

// Some journals send titles in capitals. Short forms in brackets, and anything with a number in it, stay as they are.
function calmTitle(title) {
  if (!title || !/\p{Lu}{4}/u.test(title) || /\p{Ll}{2}/u.test(title)) return title;
  const calm = title.split(/(\([^)]*\)|\S*\d\S*)/).map((part, i) => (i % 2 && (/\d/.test(part) || part.length <= 8) ? part : part.toLowerCase())).join('');
  return calm.replace(PLACE, w => w[0].toUpperCase() + w.slice(1)).replace(/^[^\p{L}]*\p{L}|[:?]\s+\p{L}/gu, start => start.toUpperCase());
}

// The services describe the same paper differently, so a repeat fills in what the first copy lacks.
export function dedupe(papers) {
  const byDoi   = new Map();
  const byTitle = new Map();
  const kept    = [];

  for (const p of papers) {
    const doi   = p.doi?.toLowerCase().trim();
    const title = titleKey(p.title);
    const seen  = (doi && byDoi.get(doi)) || byTitle.get(title);
    if (seen) {
      for (const f of ['doi', 'abstract', 'venue', 'volume', 'issue', 'pages', 'publisher', 'fullText']) seen[f] ??= p[f];
      continue;
    }
    const copy = { ...p };
    kept.push(copy);
    if (doi) byDoi.set(doi, copy);
    byTitle.set(title, copy);
  }
  return kept;
}
