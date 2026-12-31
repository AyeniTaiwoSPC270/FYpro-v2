// Moves writing that landed in one chapter into the chapters it belongs to. The student says where each one starts.
// Pure: it takes saved JSON and gives saved JSON back. Nothing is rewritten or dropped except the title lines.
import { chapterIn, USUAL } from './chapterLines.js'
import { countWords, inlineText, isEmpty, PRELIM } from './doc.js'
import { findQuote } from '../../../api/_lib/quote.js'

const LAST_USUAL = USUAL.length
const TYPED = /^\d+(?:\.\d+)*\.?\s+/
const REFERENCES = /^(?:list of )?(?:references?|bibliography|works cited)\s*:?$/i
const APPENDIX = /^appendi(?:x|ces)\b/i
// Words that show the lines above Chapter One are a title page or the pages after it.
const COVER = /\b(?:university|faculty|department|project|proposal|declaration|certification|dedication|table of contents)\b/i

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
  const cover = lines.findIndex(l => COVER.test(l.text))
  const chosen = {} // chapter number -> { name, at, strength }
  let other = 0 // how many lines naming some part have gone by
  for (const { index, text } of lines) {
    const plain = text.replace(TYPED, '')
    const number = chapterIn(text)?.number ?? (USUAL.findIndex(r => r.test(plain)) + 1 || null)
    if (number > current && number <= LAST_USUAL) {
      // A chapter's title beats a heading inside one: "CHAPTER" lines first, then capitals. Between equals the later line
      // only wins when it says the same again, or other parts were named in between, as after a contents list.
      const next = { name: plain.toLowerCase(), at: ++other, strength: chapterIn(text) ? 2 : text === text.toUpperCase() ? 1 : 0 }
      const had = chosen[number]
      if (!had || next.strength > had.strength || (next.strength === had.strength && (next.name === had.name || next.at > had.at + 1))) {
        chosen[number] = next
        found[number] = index
      }
    }
    else if (number === 1 && current === 1 && cover >= 0 && index > lines[cover].index) found.front = index
    else if (REFERENCES.test(plain)) { found.references = index; other++ }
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

const CONTENTS = /^(?:table of contents|contents)\s*$/i
const ABSTRACT = /^abstract\s*$/i

/** The lines above Chapter One, sorted: the front pages, and the abstract. A typed contents list is made again on download. */
function sortFront(blocks) {
  const front = []
  const abstract = []
  let into = front
  for (const node of blocks) {
    const text = written(node)
    if (ABSTRACT.test(text)) { into = abstract; continue }
    if (CONTENTS.test(text)) { into = null; continue }
    if (PRELIM.test(text)) into = front
    into?.push(node)
  }
  return { front: trim(front).map(coverLine), abstract: trim(abstract) }
}

// The front pages are not numbered, so their headings become centred bold lines, as a title page has them.
const coverLine = node => (node.type === 'heading'
  ? { type: 'paragraph', attrs: { textAlign: 'center' }, content: (node.content ?? []).map(c => (c.type === 'text' ? { ...c, marks: [{ type: 'bold' }] } : c)) }
  : node)

/**
 * @param {object} doc
 * @param {Object<string, number>} starts - { front: index, 2: index, 3: index, references: index, appendices: index }.
 *   `front` is where this chapter itself begins: what is above it goes to the front pages.
 * @returns {{ front: object, stay: object, chapters: Array, references: Array, appendices: Array }}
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

  const own = cuts.find(c => c.what === 'front')
  const above = sortFront(own ? blocks.slice(0, own.from) : [])
  const out = { front: { type: 'doc', content: above.front }, stay: asDoc(trim(blocks.slice(0, cuts[0]?.from ?? blocks.length))), chapters: [], references: [], appendices: [] }
  cuts.forEach(({ what, index }, i) => {
    let title = written(blocks[index])
    let body = trim(blocks.slice(index + 1, cuts[i + 1]?.from ?? blocks.length))
    if (what === 'front') {
      // The chapter's own title line goes: the editor puts it there already.
      out.stay = asDoc(raise(chapterIn(title) || USUAL[0].test(title.replace(TYPED, '')) ? body : [blocks[index], ...body]))
      return
    }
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
  if (above.abstract.length) {
    const content = asDoc(above.abstract)
    out.chapters.push({ key: 'abstract', number: 0, title: 'Abstract', content, words: countWords(content) })
  }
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
