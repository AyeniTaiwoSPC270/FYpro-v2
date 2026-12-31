// Brings a Word file into the editor. Loaded only when a student imports one.
// Most drafts don't use Word's heading styles, so bold numbered lines count as
// headings, and "CHAPTER TWO" lines split a whole project into its chapters. Without them, main headings
// such as "2.0 LITERATURE REVIEW" do.
import { countWords, PRELIM } from './doc.js'
import { fitPictures, readPicture } from './pictures.js'
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 }
const CHAPTER = /^chapter\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2}|[ivx]{1,4})\b[\s:.-]*(.*)$/i

export function chapterIn(text) {
  const m = CHAPTER.exec(text.trim())
  if (!m || text.length > 160) return null
  const word = m[1].toLowerCase()
  const number = WORDS[word] ?? ROMAN[word] ?? Number(word)
  return number >= 1 && number <= 12 ? { number, title: m[2].trim() } : null
}

// The usual chapters, in order, for files that never say "CHAPTER".
const USUAL = [
  /^(?:general )?introduction$/i,
  /^(?:literature review|review of (?:related )?literature)$/i,
  /^(?:(?:research )?(?:methodology|methods)|materials and methods?|research design and methodology)$/i,
  /^(?:results?(?: and (?:discussions?|analysis))?|data (?:presentation|analysis)\b.*)$/i,
  /^(?:summary|conclusions?)(?:[ ,]+(?:and )?(?:summary|conclusions?|recommendations?))*$/i,
]

const plain = node => node.type === 'text' ? node.text : node.type === 'hardBreak' ? '\n' : node.type === 'equation' ? node.attrs.text : (node.content ?? []).map(plain).join('')
// Needs some bold words: a line that is only an equation or a picture is not a heading.
const allBold = node => (node.content ?? []).some(c => c.text?.trim()) && node.content.every(c => c.type === 'hardBreak' || !c.text?.trim() || c.marks?.some(m => m.type === 'bold'))
// "Table 2.1: Scores" in bold is a caption, not a section of the chapter.
const CAPTION_LINE = /^(?:table|figure|fig\.?|plate|chart)\s*\d/i

// A footnote, equation or picture counts as something even with no words beside it.
const isBlank = node => node.type === 'paragraph' && !plain(node).trim() && !node.content?.some(c => c.type !== 'text' && c.type !== 'hardBreak')

// The heading's words without the typed number. Italics and footnotes stay; bold is the heading itself.
function headingContent(node, cut) {
  const out = []
  for (const child of node.content ?? []) {
    if (child.type !== 'text') { out.push(child); continue }
    const skip = Math.min(cut, child.text.length)
    cut -= skip
    const text = child.text.slice(skip).replace(/\s+/g, ' ')
    if (!text) continue
    const marks = (child.marks ?? []).filter(m => m.type !== 'bold')
    const last = out.at(-1)
    if (last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += text
    else out.push({ type: 'text', text, ...(marks.length && { marks }) })
  }
  if (out.at(-1)?.type === 'text') out.at(-1).text = out.at(-1).text.trimEnd()
  return out.filter(c => c.type !== 'text' || c.text)
}

/** Turns fake headings into real ones and drops the numbers typed in front, because the editor adds them. */
export function tidyBlocks(blocks, keepEmpty = false) {
  return blocks.flatMap(node => {
    if (node.type !== 'paragraph' && node.type !== 'heading') return [node]
    const raw = plain(node)
    const text = raw.trim()
    if (!text) return keepEmpty || !isBlank({ ...node, type: 'paragraph' }) ? [node] : []
    const typed = /^(\d{1,2}(?:\.\d{1,2})+)\.?\s+(\S.*)$/s.exec(text)
    const isHeading = node.type === 'heading' || (text.length <= 120 && allBold(node) && !/[.;,]$/.test(text) && !CAPTION_LINE.test(text))
    if (!isHeading) return [node]
    const { newPage, textAlign } = node.attrs ?? {}
    const kept = { ...(newPage && { newPage }), ...(textAlign && { textAlign }) }
    if (chapterIn(text) || !/[a-z]/i.test(text)) return [{ type: 'paragraph', ...(Object.keys(kept).length && { attrs: kept }), content: [{ type: 'text', text }] }]
    // "2.0" is a chapter's own number. It is remembered so a project without CHAPTER lines can still be split.
    const main = typed && /^[1-9]\.0$/.test(typed[1]) && { chapterNumber: Number(typed[1][0]) }
    const level = typed ? Math.min(typed[1].split('.').length, 4) : Math.min(Math.max(node.attrs?.level ?? 2, 2), 4)
    const cut = raw.length - raw.trimStart().length + (typed ? text.length - typed[2].length : 0)
    return [{ type: 'heading', attrs: { level, ...kept }, content: headingContent(node, cut), ...main }]
  })
}

const REFERENCES = /^(?:\d+(?:\.\d+)*\.?\s*)?(?:references|reference list|list of references|bibliography|works cited)[\s.:\d]*$/i
const APPENDIX = /^(?:appendix|appendices)\b/i
const CONTENTS = /^(?:table of contents|contents)\s*$/i

const isText = node => node.type === 'paragraph' || node.type === 'heading'

/** The title page, declaration and so on, as they were typed. The abstract is a section and the contents are made again. */
function frontPages(blocks) {
  let state = 'front'
  const out = []
  for (const node of blocks) {
    const text = isText(node) ? plain(node).trim() : ''
    if (/^abstract\b/i.test(text) && text.length < 40) { state = 'abstract'; continue }
    if (CONTENTS.test(text)) { state = 'contents'; continue }
    const title = PRELIM.test(text)
    if (title) state = 'front'
    if (state !== 'front') continue
    if (isBlank(node) && (!out.length || out.slice(-4).every(isBlank))) continue
    out.push(title ? { ...node, attrs: { ...node.attrs, textAlign: 'center', ...(out.length && { newPage: true }) } } : node)
  }
  // A list of tables or figures with its entries gone is one Word made. It is made again on download.
  const emptyList = (node, i) => {
    if (!isText(node) || !/^list of (?:tables|figures)$/i.test(plain(node).trim())) return false
    const next = out.slice(i + 1).find(n => !isBlank(n))
    return !next || (isText(next) && PRELIM.test(plain(next).trim()))
  }
  const found = out.filter((node, i) => !emptyList(node, i))
  while (found.length && isBlank(found.at(-1))) found.pop()
  return found
}

/** 'abstract', 'references' or 'appendix' when this line opens one. A sentence that starts with the word doesn't. */
function partOutside(node, text) {
  if (/^abstract\b/i.test(text) && text.length < 40) return 'abstract'
  if (REFERENCES.test(text)) return 'references'
  if (!APPENDIX.test(text) || text.length > 120 || /[.;,]$/.test(text)) return null
  return node.type === 'heading' || text.length < 40 || !/[a-z]/.test(text) || allBold(node) ? 'appendix' : null
}

/**
 * The chapter headings of a file with no CHAPTER lines: "2.0 LITERATURE REVIEW", or a usual chapter name in capitals.
 * Only trusted when there is an introduction and a literature review or method too, so one chapter is never cut up.
 */
function mainHeadings(blocks) {
  const found = new Map()
  const usual = new Set()
  for (const node of blocks) {
    if (!isText(node)) continue
    const text = plain(node).trim()
    if (chapterIn(text)) return new Map()
    const typed = /^([1-9])\.0\.?\s+(?=\S)/.exec(text)
    const title = typed ? text.slice(typed[0].length).trim() : text
    if (title.length > 90 || !/[a-z]/i.test(title) || /[.;,:]$/.test(title)) continue
    const name = USUAL.findIndex(r => r.test(title)) + 1
    const own = typed ? Number(typed[1]) : node.chapterNumber
    const capitals = title === title.toUpperCase()
    const number = own && (name || capitals) ? own : capitals ? name : 0
    if (!number) continue
    found.set(node, { number, title })
    if (name && number === name) usual.add(name)
  }
  return usual.has(1) && (usual.has(2) || usual.has(3)) ? found : new Map()
}

/**
 * Splits a whole project into sections. A table of contents names every chapter too,
 * so when a chapter number appears twice the one with more writing under it wins.
 * @returns {Array<{ key: string, title: string, content: object }>} empty when there are no chapters to tell apart
 */
export function splitChapters(blocks) {
  return splitProject(blocks).sections
}

/** The chapters, and what is around them: `{ sections, end: { front, references, appendices } }`. */
export function splitProject(blocks) {
  const parts = []
  const after = []
  let part = null
  const headings = mainHeadings(blocks)
  blocks.forEach((node, i) => {
    const text = plain(node).trim()
    const chapter = node.type === 'paragraph' || node.type === 'heading' ? headings.get(node) ?? chapterIn(text) : null
    const front = node.type === 'paragraph' || node.type === 'heading' ? partOutside(node, text) : null
    if (chapter) {
      part = { key: `chapter-${chapter.number}`, title: chapter.title, blocks: [], start: i }
      parts.push(part)
    } else if (front) {
      part = { key: front, title: front === 'abstract' ? 'Abstract' : text, blocks: [], start: i }
      ;(front === 'abstract' ? parts : after).push(part)
    } else if (part?.key === 'abstract' && isText(node) && PRELIM.test(text)) {
      part = null
    } else if (part) {
      part.blocks.push(node)
    }
  })
  const best = new Map()
  for (const p of [...parts, ...after]) p.blocks = p.blocks.filter(b => !isBlank(b))
  for (const p of parts) {
    // "CHAPTER ONE" on its own line, then "INTRODUCTION" on the next.
    const first = p.blocks[0]
    if (p.key !== 'abstract' && !p.title && first && plain(first).length < 90 && !/\.$/.test(plain(first).trim())) {
      p.title = plain(first).trim()
      p.blocks = p.blocks.slice(1)
    }
    const content = { type: 'doc', content: p.blocks.length ? p.blocks : [{ type: 'paragraph' }] }
    const words = countWords(content)
    if (words && (!best.has(p.key) || words > best.get(p.key).words)) best.set(p.key, { key: p.key, title: p.title, content, words, start: p.start })
  }
  const found = [...best.values()].sort((a, b) => (a.key === 'abstract' ? -1 : b.key === 'abstract' ? 1 : Number(a.key.slice(8)) - Number(b.key.slice(8))))
  const chapters = found.filter(f => f.key !== 'abstract')
  if (!chapters.length) return { sections: [], end: { front: [], references: [], appendices: [] } }
  // The contents page names the references and appendices too, but it comes before the chapters.
  const first = Math.min(...chapters.map(c => c.start))
  const kept = after.filter(p => p.start > first && p.blocks.length)
  return {
    sections: found.map(({ key, title, content, words }) => ({ key, title, content, words })),
    end: {
      front: frontPages(blocks.slice(0, first)),
      references: kept.filter(p => p.key === 'references').flatMap(p => p.blocks),
      appendices: kept.filter(p => p.key === 'appendix').map(p => ({ title: p.title, blocks: p.blocks })),
    },
  }
}

/**
 * @param {File} file - .docx
 * @param {(html: string) => object} toJson - editor schema's HTML reader
 * @returns {Promise<{ whole: object, sections: Array, end: object, leftOut: number }>}
 */
export async function fromWord(file, toJson) {
  const [{ default: mammoth }, { prepare, restore }] = await Promise.all([import('mammoth'), import('./wordExtras.js')])
  const { buffer, extras } = await prepare(await file.arrayBuffer())
  let leftOut = 0
  const { value } = await mammoth.convertToHtml(
    { arrayBuffer: buffer },
    {
      styleMap: ['u => u', 'highlight => mark'],
      ignoreEmptyParagraphs: false, // the spacing on a title page
      convertImage: mammoth.images.imgElement(async image => {
        const src = await readPicture(await image.read('base64'), image.contentType)
        if (!src) leftOut++
        return { src: src ?? '' }
      }),
    },
  )
  const all = tidyBlocks(restore(toJson(value).content ?? [], extras), true)
  const { sections, end } = splitProject(all)
  all.forEach(b => delete b.chapterNumber)
  const blocks = all.filter(b => !isBlank(b))
  const whole = { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] }
  // One row in the database holds 3 MB, so very large pictures are made smaller.
  for (const content of [whole, ...sections.map(s => s.content), end]) leftOut += await fitPictures(content)
  return { whole, sections, end, leftOut }
}
