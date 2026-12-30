// Moves writing that landed in one chapter into the chapters it belongs to. The student says where each one starts.
// Pure: it takes saved JSON and gives saved JSON back. Nothing is rewritten or dropped except the title lines.
import { chapterIn, USUAL } from './chapterLines.js'
import { countWords, inlineText, isEmpty } from './doc.js'
import { findQuote } from '../../../api/_lib/quote.js'

const LAST_USUAL = USUAL.length
const REFERENCES = /^(?:list of )?(?:references?|bibliography|works cited)\s*:?$/i
const APPENDIX = /^appendi(?:x|ces)\b/i

const written = node => inlineText(node).trim()
const blank = node => node.type === 'paragraph' && !(node.content ?? []).some(c => c.type !== 'text' || c.text.trim())
const bold = node => (node.content ?? []).filter(c => c.type === 'text' && c.text.trim()).every(c => c.marks?.some(m => m.type === 'bold'))
const titleLike = node => {
  const text = written(node)
  if (node.type === 'heading') return Boolean(text)
  if (node.type !== 'paragraph' || !text || text.length > 90 || !/[a-z]/i.test(text) || /[.;,]$/.test(text)) return false
  return Boolean(chapterIn(text)) || text === text.toUpperCase() || bold(node)
}

/** Every line a part could start at: { index, text }, where index is the block's place in the document. */
export const startLines = doc => (doc?.content ?? []).flatMap((node, index) => (titleLike(node) ? [{ index, text: written(node) }] : []))

/** Which of those lines look like the start of a later chapter, the references or the appendices. */
export function suggestStarts(lines, current) {
  const found = {}
  for (const { index, text } of lines) {
    const plain = text.replace(/^\d+(?:\.\d+)*\.?\s+/, '')
    const number = chapterIn(text)?.number ?? (USUAL.findIndex(r => r.test(plain)) + 1 || null)
    // The later line wins: a contents list names every chapter before the chapters themselves.
    if (number > current && number <= LAST_USUAL) found[number] = index
    else if (REFERENCES.test(plain)) found.references = index
    else if (APPENDIX.test(plain) && found.appendices === undefined) found.appendices = index
  }
  return found
}

const trim = blocks => {
  let from = 0
  let to = blocks.length
  while (from < to && blank(blocks[from])) from++
  while (to > from && blank(blocks[to - 1])) to--
  return blocks.slice(from, to)
}
const asDoc = blocks => ({ type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] })

/** Headings under a title that has gone move up, so the chapter's own numbering starts at x.1. */
function raise(blocks) {
  const levels = blocks.filter(b => b.type === 'heading').map(b => b.attrs?.level ?? 2)
  const by = Math.min(...levels) - 2
  return by > 0 ? blocks.map(b => (b.type === 'heading' ? { ...b, attrs: { ...b.attrs, level: (b.attrs?.level ?? 2) - by } } : b)) : blocks
}

/**
 * @param {object} doc
 * @param {Object<string, number>} starts - { 2: index, 3: index, references: index, appendices: index }
 * @returns {{ stay: object, chapters: Array, references: Array, appendices: Array }}
 */
export function splitAt(doc, starts) {
  const blocks = doc?.content ?? []
  const cuts = Object.entries(starts).map(([what, index]) => {
    // "CHAPTER TWO" on the line above the one they picked belongs with it.
    let from = index
    let above = index - 1
    while (above >= 0 && blank(blocks[above])) above--
    if (above >= 0 && chapterIn(written(blocks[above]))) from = above
    return { what, from, index }
  }).sort((a, b) => a.from - b.from)

  const out = { stay: asDoc(trim(blocks.slice(0, cuts[0]?.from ?? blocks.length))), chapters: [], references: [], appendices: [] }
  cuts.forEach(({ what, index }, i) => {
    let title = written(blocks[index])
    let body = trim(blocks.slice(index + 1, cuts[i + 1]?.from ?? blocks.length))
    if (what === 'references') { out.references = body; return }
    if (what === 'appendices') { out.appendices = [{ title, blocks: body }]; return }
    const marker = chapterIn(title)
    if (marker) {
      title = marker.title
      if (!title && body[0] && titleLike(body[0])) { title = written(body[0]); body = trim(body.slice(1)) }
    }
    const content = asDoc(raise(body))
    out.chapters.push({ key: `chapter-${what}`, number: Number(what), title, content, words: countWords(content) })
  })
  out.chapters.sort((a, b) => a.number - b.number)
  return out
}

/** A comment goes where the line it is about went. Returns what stays, and the moved ones by chapter key. */
export function shareComments(comments, parts, label) {
  const items = comments?.items ?? []
  const texts = parts.map(p => ({ key: p.key, text: (p.content.content ?? []).map(b => inlineText(b, label)).join('\n') }))
  const moved = {}
  const stay = items.filter(item => {
    const home = item.quote && texts.find(t => findQuote(t.text, item.quote))
    if (home) (moved[home.key] ??= []).push(item)
    return !home
  })
  return { stay: { ...comments, items: stay }, moved }
}

const onlyOutline = doc => !doc || isEmpty(doc) || (countWords(doc) === 0 && (doc.content ?? []).every(n => n.type === 'heading' || blank(n)))

/** What a chapter holds after the moved writing arrives. Starter headings give way; writing is never replaced. */
export const joinOn = (there, coming) => (onlyOutline(there) ? coming : { ...there, content: [...there.content, ...coming.content] })
