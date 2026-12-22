import { cleanFigure, figureNumbers, figureText } from './chart.js'

// Pure helpers for the editor's documents. A document is TipTap JSON; the chapter
// title is not part of it. Headings use levels 2 to 4, so the page keeps one h1.

const NUMBER_WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
export const chapterLabel = number => `Chapter ${NUMBER_WORDS[number - 1] ?? number}`

const STANDARD = [
  { title: 'Introduction',                            target: 2000 },
  { title: 'Literature Review',                       target: 4000 },
  { title: 'Research Methodology',                    target: 2500 },
  { title: 'Results and Discussion',                  target: 3000 },
  { title: 'Summary, Conclusion and Recommendations', target: 1500 },
]

const chapterNumber = key => Number(/^chapter-(\d+)$/.exec(key)?.[1]) || null

/**
 * The sections shown in the editor: the abstract, then the chapters from the Chapter
 * Architect (or the usual five). A chapter that has writing in it never disappears,
 * even if a newer plan has fewer chapters.
 * @param {Array}  planned - state.chapterStructure.chapters
 * @param {Object} docs    - saved documents by section key
 */
export function sectionList(planned, docs = {}) {
  const chapters = planned?.length
    ? planned.slice(0, 12).map(c => ({ title: c.title, target: c.word_count_target || 0, question: c.core_question || '', points: c.key_content || [] }))
    : STANDARD.map(c => ({ ...c, question: '', points: [] }))
  const sections = chapters.map((c, i) => ({ key: `chapter-${i + 1}`, number: i + 1, ...c }))
  Object.keys(docs)
    .map(chapterNumber)
    .filter(n => n > sections.length && !isEmpty(docs[`chapter-${n}`].content))
    .sort((a, b) => a - b)
    .forEach(n => sections.push({ key: `chapter-${n}`, number: n, title: docs[`chapter-${n}`].title || 'Untitled', target: 0, question: '', points: [] }))
  return [{ key: 'abstract', number: null, title: 'Abstract', target: 250, question: '', points: [] }, ...sections]
}

// The headings most Nigerian departments expect, so a new chapter isn't a blank page.
const HEADINGS = [
  [/introduc|background/i,              ['Background to the Study', 'Statement of the Problem', 'Aim and Objectives', 'Research Questions', 'Significance of the Study', 'Scope of the Study', 'Definition of Terms']],
  [/literature|theor/i,                 ['Introduction', 'Conceptual Review', 'Theoretical Framework', 'Empirical Review', 'Gap in the Literature']],
  [/method/i,                           ['Introduction', 'Research Design', 'Population of the Study', 'Sample Size and Sampling Technique', 'Instrument for Data Collection', 'Validity and Reliability', 'Method of Data Analysis', 'Ethical Considerations']],
  [/conclusion|recommendation|summary/i, ['Summary of Findings', 'Conclusion', 'Recommendations', 'Limitations of the Study', 'Suggestions for Further Study']],
  [/result|finding|discussion/i,        ['Introduction', 'Presentation of Data', 'Answers to the Research Questions', 'Discussion of Findings']],
]

export function usualHeadings(title) {
  return HEADINGS.find(([pattern]) => pattern.test(title))?.[1] ?? []
}

const textNode = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
export const paragraph = text => ({ type: 'paragraph', ...(text ? { content: [textNode(text)] } : {}) })
export const heading = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [textNode(text)] })

export function headingsDoc(title) {
  return { type: 'doc', content: usualHeadings(title).flatMap(h => [heading(h), paragraph('')]) }
}

export const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] }

// ── Headings and their numbers ───────────────────────────────────────────────

export const TYPED_NUMBER = /^\s*\d+(\.\d+)+\.?\s+/

/**
 * Section numbers (1.1, 1.1.1) for a chapter's headings, in order. A heading where the
 * student typed their own number, or an empty one, gets null.
 * @param {Array<{level: number, text: string}>} headings
 * @param {number|null} chapter - null for the abstract, which is not numbered
 */
export function headingNumbers(headings, chapter) {
  if (!chapter) return headings.map(() => null)
  const count = [0, 0, 0]
  return headings.map(({ level, text }) => {
    if (!text.trim()) return null
    const depth = Math.min(Math.max(level - 2, 0), 2)
    for (let d = 0; d < depth; d++) if (count[d] === 0) count[d] = 1
    count[depth]++
    count.fill(0, depth + 1)
    return TYPED_NUMBER.test(text) ? null : [chapter, ...count.slice(0, depth + 1)].join('.')
  })
}

// ── Reading a document ───────────────────────────────────────────────────────

export const citeIds = node => String(node.attrs?.ids ?? '').split(',').filter(Boolean)

/** Text of one block. `label` turns a citation's ids into what the reader sees. */
export function inlineText(node, label = () => '') {
  if (node.type === 'text') return node.text
  if (node.type === 'hardBreak') return '\n'
  if (node.type === 'cite') return label(node.attrs?.ids ?? '', Boolean(node.attrs?.named))
  return (node.content ?? []).map(child => inlineText(child, label)).join('')
}

export function docHeadings(doc) {
  return (doc?.content ?? []).filter(n => n.type === 'heading').map(n => ({ level: n.attrs?.level ?? 2, text: inlineText(n) }))
}

/** The charts and tables of figures in a document, in order. */
export function docFigures(doc) {
  const found = []
  const walk = node => {
    const figure = node.type === 'figure' && cleanFigure(node.attrs?.figure)
    if (figure) found.push(figure)
    node.content?.forEach(walk)
  }
  if (doc) walk(doc)
  return found
}

/** The whole document as plain text, the way the AI and the reviewer read it. */
export function docText(doc, { number = null, label } = {}) {
  const numbers = headingNumbers(docHeadings(doc), number)
  const figures = docFigures(doc)
  const named = figureNumbers(figures, number)
  let h = 0
  let f = 0
  const block = (node, indent = '') => {
    if (node.type === 'figure') return figures[f] ? figureText(figures[f], named[f++]) : ''
    if (node.type === 'heading') {
      const n = numbers[h++]
      return [n, inlineText(node, label)].filter(Boolean).join(' ')
    }
    if (node.type === 'bulletList' || node.type === 'orderedList') {
      return (node.content ?? []).map((item, i) => {
        const mark = node.type === 'orderedList' ? `${(node.attrs?.start ?? 1) + i}.` : '-'
        return `${indent}${mark} ${(item.content ?? []).map(child => block(child, `${indent}  `).trimStart()).join('\n')}`
      }).join('\n')
    }
    if (node.type === 'table') {
      return (node.content ?? []).map(row => (row.content ?? []).map(cell => (cell.content ?? []).map(c => block(c)).join(' ')).join(' | ')).join('\n')
    }
    if (node.type === 'blockquote') return (node.content ?? []).map(c => block(c, indent)).join('\n')
    return indent + inlineText(node, label)
  }
  return (doc?.content ?? []).map(n => block(n)).filter(t => t.trim()).join('\n\n')
}

/** Words the student has written. Headings don't count, so a prefilled chapter starts at 0. */
export function countWords(doc) {
  let words = 0
  const walk = node => {
    if (node.type === 'heading') return
    if (node.type === 'text') words += node.text.split(/\s+/).filter(Boolean).length
    node.content?.forEach(walk)
  }
  if (doc) walk(doc)
  return words
}

export function isEmpty(doc) {
  return countWords(doc) === 0 && docFigures(doc).length === 0 && !docHeadings(doc).some(h => h.text.trim())
}

export function hasDraft(doc) {
  return (doc?.content ?? []).some(n => n.attrs?.draft)
}

export function citedIds(doc) {
  const ids = []
  const walk = node => {
    if (node.type === 'cite') citeIds(node).forEach(id => { if (!ids.includes(id)) ids.push(id) })
    node.content?.forEach(walk)
  }
  if (doc) walk(doc)
  return ids
}

// ── AI drafts ────────────────────────────────────────────────────────────────

// "[P1][P2]" becomes one citation; "[add a source]" and "[your figure: ...]" are highlighted.
function draftInline(text, ids) {
  return text.split(/((?:\[P\d+\]\s*)+|\[(?:add a source|your [^\]]{1,160})\])/i).flatMap(part => {
    if (!part) return []
    const cited = [...part.matchAll(/\[P(\d+)\]/g)].map(m => ids[Number(m[1]) - 1]).filter(Boolean)
    if (cited.length) return [{ type: 'cite', attrs: { ids: cited.join(',') } }, ...(/\s$/.test(part) ? [textNode(' ')] : [])]
    if (/^\[P\d/.test(part)) return []
    return [textNode(part, /^\[(add a source|your )/i.test(part) ? [{ type: 'highlight' }] : undefined)]
  })
}

/**
 * @param {Array}  blocks - from /api/ai?action=workspace, mode draft
 * @param {Array}  ids    - source id for [P1], [P2] ...
 * @param {number} level  - heading level for headings inside the draft
 */
export function draftToNodes(blocks, ids, level = 3) {
  const attrs = { draft: true }
  return blocks.map(b => {
    if (b.type === 'heading') return { type: 'heading', attrs: { ...attrs, level }, content: [textNode(b.text)] }
    if (b.type === 'list') {
      return {
        type: b.ordered ? 'orderedList' : 'bulletList', attrs,
        content: b.items.map(item => ({ type: 'listItem', content: [{ type: 'paragraph', content: draftInline(item, ids) }] })),
      }
    }
    return { type: 'paragraph', attrs, content: draftInline(b.text, ids) }
  })
}

const bare = t => t.replace(/^\d+(\.\d+)*\.?\s+/, '').trim().toLowerCase()

/**
 * Where a drafted section goes: at the end of the section with that heading, over its
 * blank line if it ends in one. With no such heading it goes at the end of the chapter.
 * @param {Array<{type, level, text}>} blocks - the chapter's top-level blocks
 * @returns {{ from: number, to: number, level: number|null }} block indexes; level null = heading must be added
 */
export function draftPlace(blocks, title) {
  const blank = i => i >= 0 && blocks[i].type === 'paragraph' && !blocks[i].text.trim()
  const start = blocks.findIndex(b => b.type === 'heading' && bare(b.text) === bare(title))
  const level = start === -1 ? null : blocks[start].level
  let to = blocks.length
  if (start !== -1) {
    const next = blocks.findIndex((b, i) => i > start && b.type === 'heading' && b.level <= level)
    if (next !== -1) to = next
  }
  return { from: blank(to - 1) ? to - 1 : to, to, level }
}

/** Everything the draft adds, starting with its heading when the chapter doesn't have one. */
export function draftSection(title, blocks, ids, level) {
  const nodes = draftToNodes(blocks, ids, Math.min((level ?? 2) + 1, 4))
  return level === null ? [heading(title), ...nodes] : nodes
}

/** Adds a draft to a chapter that isn't open in the editor. */
export function addDraft(doc, title, blocks, ids) {
  const content = doc?.content ?? []
  const { from, to, level } = draftPlace(content.map(n => ({ type: n.type, level: n.attrs?.level, text: inlineText(n) })), title)
  return { type: 'doc', content: [...content.slice(0, from), ...draftSection(title, blocks, ids, level), ...content.slice(to)] }
}

/** What the student still has to do before handing this chapter in. */
export function leftToDo(doc, name) {
  if (!doc) return []
  const text = docText(doc)
  const count = pattern => (text.match(pattern) ?? []).length
  const sources = count(/\[add a source\]/gi)
  const gaps = count(/\[your [^\]]+\]/gi)
  return [
    hasDraft(doc) && `${name}: an AI draft you have not checked yet`,
    sources > 0 && `${name}: ${sources} ${sources === 1 ? 'place needs' : 'places need'} a source`,
    gaps > 0 && `${name}: ${gaps} ${gaps === 1 ? 'gap' : 'gaps'} to fill with your own figures`,
  ].filter(Boolean)
}
