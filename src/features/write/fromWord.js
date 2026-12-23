// Brings a Word file into the editor. Loaded only when a student imports one.
// Most drafts don't use Word's heading styles, so bold numbered lines count as
// headings, and "CHAPTER TWO" lines split a whole project into its chapters.
import { countWords } from './doc.js'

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

const plain = node => node.type === 'text' ? node.text : node.type === 'hardBreak' ? '\n' : (node.content ?? []).map(plain).join('')
const allBold = node => (node.content ?? []).length > 0 && node.content.every(c => c.type === 'hardBreak' || !c.text?.trim() || c.marks?.some(m => m.type === 'bold'))

/** Turns fake headings into real ones and drops the numbers typed in front, because the editor adds them. */
export function tidyBlocks(blocks) {
  return blocks.flatMap(node => {
    if (node.type !== 'paragraph' && node.type !== 'heading') return [node]
    const text = plain(node).trim()
    if (!text) return []
    const typed = /^(\d{1,2}(?:\.\d{1,2})+)\.?\s+(\S.*)$/s.exec(text)
    const isHeading = node.type === 'heading' || (text.length <= 120 && allBold(node) && !/[.;,]$/.test(text))
    if (!isHeading) return [node]
    if (chapterIn(text) || !/[a-z]/i.test(text)) return [{ type: 'paragraph', content: [{ type: 'text', text }] }]
    const level = typed ? Math.min(typed[1].split('.').length, 4) : Math.min(Math.max(node.attrs?.level ?? 2, 2), 4)
    return [{ type: 'heading', attrs: { level }, content: [{ type: 'text', text: (typed ? typed[2] : text).replace(/\s+/g, ' ') }] }]
  })
}

const FRONT = /^(abstract|references|bibliography|appendix|appendices)\b/i

/**
 * Splits a whole project into sections. A table of contents names every chapter too,
 * so when a chapter number appears twice the one with more writing under it wins.
 * @returns {Array<{ key: string, title: string, content: object }>} empty when there are no chapter lines
 */
export function splitChapters(blocks) {
  const parts = []
  let part = null
  blocks.forEach((node, i) => {
    const text = plain(node).trim()
    const chapter = node.type === 'paragraph' || node.type === 'heading' ? chapterIn(text) : null
    const front = text.length < 40 ? FRONT.exec(text)?.[1].toLowerCase() : null
    if (chapter) {
      part = { key: `chapter-${chapter.number}`, title: chapter.title, blocks: [], start: i }
      parts.push(part)
    } else if (front) {
      part = front === 'abstract' ? { key: 'abstract', title: 'Abstract', blocks: [] } : null
      if (part) parts.push(part)
    } else if (part) {
      part.blocks.push(node)
    }
  })
  const best = new Map()
  for (const p of parts) {
    // "CHAPTER ONE" on its own line, then "INTRODUCTION" on the next.
    const first = p.blocks[0]
    if (p.key !== 'abstract' && !p.title && first && plain(first).length < 90 && !/\.$/.test(plain(first).trim())) {
      p.title = plain(first).trim()
      p.blocks = p.blocks.slice(1)
    }
    const content = { type: 'doc', content: p.blocks.length ? p.blocks : [{ type: 'paragraph' }] }
    const words = countWords(content)
    if (words && (!best.has(p.key) || words > best.get(p.key).words)) best.set(p.key, { key: p.key, title: p.title, content, words })
  }
  const found = [...best.values()].sort((a, b) => (a.key === 'abstract' ? -1 : b.key === 'abstract' ? 1 : Number(a.key.slice(8)) - Number(b.key.slice(8))))
  return found.some(f => f.key !== 'abstract') ? found : []
}

/**
 * @param {File} file - .docx
 * @param {(html: string) => object} toJson - editor schema's HTML reader
 * @returns {Promise<{ whole: object, sections: Array, pictures: number }>}
 */
export async function fromWord(file, toJson) {
  const { default: mammoth } = await import('mammoth')
  let pictures = 0
  const { value } = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    { convertImage: mammoth.images.imgElement(async () => { pictures++; return { src: '' } }) },
  )
  const blocks = tidyBlocks(toJson(value).content ?? [])
  return { whole: { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] }, sections: splitChapters(blocks), pictures }
}
