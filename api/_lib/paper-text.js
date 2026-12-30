// Reads inside open-access papers, so a drafted section can cite more than what a summary says.
// Papers come from papers.js with `fullText`, a list of links to free copies. About half of them
// open for us; for the rest the draft falls back to the summary.

import { createHash } from 'crypto';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { getCached, setCached } from './cache.js';

const MAX_BYTES  = 8 * 1024 * 1024;
const MAX_PAGES  = 40;
const MAX_CHARS  = 80000;
const MIN_CHARS  = 2000;                 // less than this is a cover page or a scan
const FETCH_MS   = 7000;
const TTL_READ   = 7 * 24 * 3600;
const TTL_CLOSED = 24 * 3600;            // don't keep knocking on a door that didn't open

// ── Opening a link safely. The links come from outside, so never let one reach a private address. ──

export function isPrivateAddress(ip) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const address = mapped ?? ip;
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  return !/^[23]/.test(address);         // public IPv6 addresses all start with 2 or 3
}

export async function isSafeLink(link, resolve = lookup) {
  let url;
  try { url = new URL(link); } catch { return false; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  if (isIP(url.hostname.replace(/^\[|\]$/g, '')) || !url.hostname.includes('.')) return false;
  try {
    const found = await resolve(url.hostname, { all: true });
    return found.length > 0 && found.every(a => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

async function download(link, signal) {
  let url = link;
  for (let hop = 0; hop < 5; hop++) {
    if (!(await isSafeLink(url))) throw new Error('unsafe link');
    const res = await fetch(url, { redirect: 'manual', signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FYPro/2.0)', Accept: 'application/pdf,application/xml,*/*;q=0.5' } });
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (next) {
      await res.body?.cancel();
      url = new URL(next, url).href;
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`answered ${res.status}`);
    const parts = [];
    let size = 0;
    for await (const part of res.body) {
      size += part.length;
      if (size > MAX_BYTES) throw new Error('too big');
      parts.push(part);
    }
    return Buffer.concat(parts);
  }
  throw new Error('too many redirects');
}

// ── From a file to plain text ─────────────────────────────────────────────────

export async function pdfText(bytes, signal, { pages = MAX_PAGES, chars = MAX_CHARS } = {}) {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  try {
    let text = '';
    for (let n = 1; n <= Math.min(pdf.numPages, pages) && text.length < chars; n++) {
      signal?.throwIfAborted();
      const { items } = await (await pdf.getPage(n)).getTextContent();
      text += `${items.map(i => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('')}\n`;
    }
    return text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function xmlText(xml) {
  const body = /<body[\s>][\s\S]*<\/body>/.exec(xml)?.[0] ?? '';
  return body
    .replace(/<(table-wrap|fig|disp-formula)[\s>][\s\S]*?<\/\1>/g, ' ')
    .replace(/<\/(p|title|sec)>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(x?)([\da-f]+);/gi, (_, hex, code) => { const n = parseInt(code, hex ? 16 : 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '; })
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => ENTITIES[name]);
}

/** Joins broken lines and drops the reference list, which would only offer other people's papers to cite. */
export function tidyText(raw) {
  const text = String(raw ?? '').replace(/([a-z])-\n(?=[a-z])/g, '$1');
  const last = [...text.matchAll(/^\s*(?:\d+\.?\s*)?(?:references|bibliography|works cited|literature cited)\s*:?\s*$/gim)].pop();
  const kept = last && last.index > text.length * 0.4 ? text.slice(0, last.index) : text;
  // eslint-disable-next-line no-control-regex
  return kept.replace(/[\x00-\x1F\x7F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
}

async function readLink(link, signal) {
  const bytes = await download(link, signal);
  const isPdf = bytes.subarray(0, 1024).includes('%PDF');
  const text  = tidyText(isPdf ? await pdfText(bytes, signal) : xmlText(bytes.toString('utf8')));
  if (text.length < MIN_CHARS) throw new Error('no text');
  return text;
}

async function readPaper(paper, signal) {
  const key = `paper-text:${createHash('sha256').update(paper.fullText.join('|')).digest('hex')}`;
  const cached = await getCached(key);
  if (cached) return cached.text;
  const done = new AbortController();  // one copy is enough, so stop the other downloads
  const each = AbortSignal.any([signal, done.signal, AbortSignal.timeout(FETCH_MS)]);
  let text = null;
  try {
    text = await Promise.any(paper.fullText.map(link => readLink(link, each)));
  } catch { /* a closed door: the summary is used instead */ }
  done.abort();
  // When we ran out of time ourselves, the paper may still open next time.
  if (text || !signal.aborted) await setCached(key, { text }, text ? TTL_READ : TTL_CLOSED);
  return text;
}

// ── Finding the parts that matter for this section ────────────────────────────

const COMMON = new Set('about above after again against also among because been before being between both but can could does down during each effect few for from further had has have having her here his how impact into its itself more most nigeria nigerian not off once only other our out over own same she should some study such than that the their them then there these they this those through under until very was were what when where which while who whom why will with within would you your write section'.split(' '));

const stems = text => (String(text).toLowerCase().match(/[a-z]{3,}/g) ?? []).filter(w => !COMMON.has(w)).map(w => w.slice(0, 6));

// The student can cite what this paper did and found. What it says about other papers is worth less.
const OWN_WORK = /\b(this study|the study (?:found|revealed|showed|concluded)|our (?:study|results|findings|data)|we (?:found|used|surveyed|collected|conducted)|respondents|participants|sample of|sample size|results? (?:show|reveal|indicate|suggest)|findings (?:show|reveal|indicate|suggest)|conclu(?:de|sion)|regression|coefficient)/i;
const OTHERS   = /\((?:[^()]{0,80}?)(?:19|20)\d{2}[a-z]?\)|\bet al\b|\[\d+(?:\s*[,–-]\s*\d+)*\]/g;
const worth = p => (OWN_WORK.test(p) ? 1.5 : 1) / (1 + 0.35 * (p.match(OTHERS) ?? []).length);

/**
 * The passages of a paper closest to what the section is about, in the order they appear.
 * @param {string} text   - the paper
 * @param {string} about  - heading, topic and notes
 */
export function pickPassages(text, about, count = 3, size = 900) {
  const wanted = new Set(stems(about));
  if (!wanted.size) return [];
  const passages = [];
  let current = '';
  for (const sentence of text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|[.!?]+|$)/g) ?? []) {
    if (current && current.length + sentence.length > size) { passages.push(current); current = ''; }
    current += sentence;
  }
  if (current) passages.push(current);

  const found = passages.map(p => new Set(stems(p)));
  // A word that is on every page says little about which page to read.
  const weight = new Map([...wanted].map(w => [w, Math.log((passages.length + 1) / (1 + found.filter(f => f.has(w)).length))]));
  return passages
    .map((p, i) => ({ text: p.trim().slice(0, size), i, score: [...wanted].reduce((sum, w) => sum + (found[i].has(w) ? weight.get(w) : 0), 0) * worth(p) }))
    .filter(p => p.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.i - b.i)
    .map(p => p.text);
}

/**
 * Adds `passages` to the papers we could open before time ran out. Never throws.
 * @param {Array}  papers
 * @param {string} about - heading, topic and notes, to choose the passages
 */
export async function readPapers(papers, about, { ms = 9000, count = 8 } = {}) {
  const out = papers.map(p => ({ ...p, passages: [] }));
  const stop = new AbortController();
  const jobs = out.filter(p => p.fullText?.length).slice(0, count).map(async p => {
    const text = await readPaper(p, stop.signal);
    if (text && !stop.signal.aborted) p.passages = pickPassages(text, about);
  });
  if (!jobs.length) return out;
  let timer;
  await Promise.race([Promise.allSettled(jobs), new Promise(resolve => { timer = setTimeout(resolve, ms); })]);
  clearTimeout(timer);
  stop.abort();
  return out;
}
