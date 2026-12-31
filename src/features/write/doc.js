import { cleanFigure, figureNumbers, figureText } from './chart.js'
import { GAP, countGaps } from './gaps.js'
import { nearCopies } from '../../../api/_lib/repeats.js'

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
 * The sections shown in the editor: the abstract, then the chapters. They come from the Chapter
 * Architect (or the usual five) until the student adds, renames or deletes one; their own list is
 * then kept in the settings document. Numbers follow the order, keys stay with their writing.
 * A chapter that has writing in it never disappears unless the student deleted it.
 * @param {Array}  planned - state.chapterStructure.chapters
 * @param {Object} docs    - saved documents by section key
 */
export function sectionList(planned, docs = {}) {
  const usual = planned?.length
    ? planned.slice(0, MAX_CHAPTERS).map(c => ({ title: c.title, target: c.word_count_target || 0, question: c.core_question || '', points: c.key_content || [] }))
    : STANDARD.map(c => ({ ...c, question: '', points: [] }))
  const { chapters: own, removed = [] } = docs.settings?.content ?? {}
  const sections = own?.length
    ? own.map(({ n, title }) => ({ key: `chapter-${n}`, ...(usual.find(c => c.title === title) ?? { target: 0, question: '', points: [] }), title }))
    : usual.map((c, i) => ({ key: `chapter-${i + 1}`, ...c }))
  const listed = new Set([...sections.map(s => chapterNumber(s.key)), ...removed.map(r => r.n)])
  Object.keys(docs)
    .map(chapterNumber)
    .filter(n => n && !listed.has(n) && !isEmpty(docs[`chapter-${n}`].content))
    .sort((a, b) => a - b)
    .forEach(n => sections.push({ key: `chapter-${n}`, ...(!own?.length && { number: n }), title: docs[`chapter-${n}`].title || 'Untitled', target: 0, question: '', points: [] }))
  return [{ key: 'abstract', number: null, title: 'Abstract', target: 250, question: '', points: [] }, ...sections.map((s, i) => ({ ...s, number: s.number ?? i + 1 }))]
}

// ── The student's own list of chapters ───────────────────────────────────────

export const MAX_CHAPTERS = 12

/** The list as it is saved, from what the editor is showing. */
const listOf = sections => sections.filter(s => s.number).map(s => ({ n: chapterNumber(s.key), title: s.title }))

/** A number no chapter is using, keeping clear of deleted ones while there is room. Null when the project is full. */
function freeNumber(chapters, docs, removed) {
  if (chapters.length >= MAX_CHAPTERS) return null
  const free = Array.from({ length: MAX_CHAPTERS }, (_, i) => i + 1).filter(n => !chapters.some(c => c.n === n))
  return free.find(n => !removed.some(r => r.n === n) && isEmpty(docs[`chapter-${n}`]?.content)) ?? free.find(n => isEmpty(docs[`chapter-${n}`]?.content)) ?? null
}

/** Each of these returns the settings to save: { chapters, removed }, or null when it can't be done. */
export function addChapter(sections, docs, title) {
  const chapters = listOf(sections)
  const removed = docs.settings?.content?.removed ?? []
  const n = freeNumber(chapters, docs, removed)
  return n && { chapters: [...chapters, { n, title }], removed: removed.filter(r => r.n !== n), key: `chapter-${n}` }
}

export function moveChapter(sections, docs, key, by) {
  const chapters = listOf(sections)
  const from = chapters.findIndex(c => c.n === chapterNumber(key))
  const to = from + by
  if (from < 0 || to < 0 || to >= chapters.length) return null
  chapters.splice(to, 0, ...chapters.splice(from, 1))
  return { chapters, removed: docs.settings?.content?.removed ?? [] }
}

export function renameChapter(sections, docs, key, title) {
  return { chapters: listOf(sections).map(c => (c.n === chapterNumber(key) ? { ...c, title } : c)), removed: docs.settings?.content?.removed ?? [] }
}

/** Deleting sets a chapter aside. Its writing stays saved, so it can be brought back. The last one stays. */
export function removeChapter(sections, docs, key) {
  const chapters = listOf(sections)
  const at = chapters.findIndex(c => c.n === chapterNumber(key))
  if (at < 0 || chapters.length < 2) return null
  const removed = (docs.settings?.content?.removed ?? []).filter(r => r.n !== chapters[at].n)
  return { chapters: chapters.filter((_, i) => i !== at), removed: [...removed, { ...chapters[at], at }] }
}

export function restoreChapter(sections, docs, n) {
  const chapters = listOf(sections)
  const removed = docs.settings?.content?.removed ?? []
  const back = removed.find(r => r.n === n)
  if (!back || chapters.length >= MAX_CHAPTERS) return null
  chapters.splice(Math.min(back.at, chapters.length), 0, { n, title: back.title })
  return { chapters, removed: removed.filter(r => r.n !== n), key: `chapter-${n}` }
}

/**
 * A Word file says "Chapter Three", which is whichever chapter is third now. One past the end
 * gets a new place. Returns the parts under their real keys, and the list to save if it grew.
 */
export function placeImport(parts, sections, docs) {
  const chapters = listOf(sections)
  const removed = docs.settings?.content?.removed ?? []
  const added = []
  const placed = parts.flatMap(part => {
    const number = chapterNumber(part.key)
    if (!number) return [part]
    if (number <= chapters.length) return [{ ...part, key: `chapter-${chapters[number - 1].n}`, number }]
    const n = freeNumber([...chapters, ...added], docs, removed)
    if (!n) return []
    added.push({ n, title: part.title || 'Untitled' })
    return [{ ...part, key: `chapter-${n}`, number: chapters.length + added.length }]
  })
  return { parts: placed, settings: added.length ? { chapters: [...chapters, ...added], removed: removed.filter(r => !added.some(a => a.n === r.n)) } : null }
}

// ── Sections inside a chapter ────────────────────────────────────────────────

/** Where each heading's section starts and ends among the top blocks: up to the next heading as big or bigger. */
export function headingSections(doc) {
  const blocks = doc?.content ?? []
  return blocks.flatMap((node, start) => {
    if (node.type !== 'heading') return []
    const level = node.attrs?.level ?? 2
    let end = start + 1
    while (end < blocks.length && !(blocks[end].type === 'heading' && (blocks[end].attrs?.level ?? 2) <= level)) end++
    return [{ start, end, level, title: inlineText(node).trim(), words: countWords({ content: blocks.slice(start + 1, end) }) }]
  })
}

// The headings most Nigerian departments expect, so a new chapter isn't a blank page.
const HEADINGS = [
  [/introduc|background/i,              ['Background to the Study', 'Statement of the Problem', 'Aim and Objectives', 'Research Questions', 'Significance of the Study', 'Scope of the Study', 'Definition of Terms']],
  [/literature|theor/i,                 ['Introduction', 'Conceptual Review', 'Theoretical Framework', 'Empirical Review', 'Gap in the Literature']],
  // Projects that build something: "System Design and Methodology" needs no questionnaire headings.
  [/\b(?:system|software|application|database|prototype)\b.*\b(?:analysis|design|methodology|requirements?|architecture)\b|\bdesign and methodology\b/i,
    ['Introduction', 'Research Design', 'Requirements Analysis', 'System Architecture', 'Database Design', 'Interface Design', 'Testing Procedure', 'Ethical Considerations']],
  [/\bimplementation\b/i,               ['Introduction', 'System Implementation', 'Testing and Results', 'Answers to the Research Questions', 'Discussion of Findings']],
  [/\bmaterials?\b.*\bmethods?\b/i,      ['Introduction', 'Materials and Equipment', 'Sample Preparation', 'Experimental Procedure', 'Method of Data Analysis']],
  [/method/i,                           ['Introduction', 'Research Design', 'Population of the Study', 'Sample Size and Sampling Technique', 'Instrument for Data Collection', 'Validity and Reliability', 'Method of Data Analysis', 'Ethical Considerations']],
  [/conclusion|recommendation|summary/i, ['Summary of Findings', 'Conclusion', 'Recommendations', 'Limitations of the Study', 'Suggestions for Further Study']],
  [/result|finding|discussion/i,        ['Introduction', 'Presentation of Data', 'Answers to the Research Questions', 'Discussion of Findings']],
]

export function usualHeadings(title) {
  return HEADINGS.find(([pattern]) => pattern.test(title))?.[1] ?? []
}

// The parts a panel looks for in any department, and the other names they go by. Kept short, so that an
// engineering project isn't told off for having no questionnaire.
const EXPECTED = {
  'Background to the Study':   /background|introduction|overview/i,
  'Statement of the Problem':  /problem/i,
  'Aim and Objectives':        /\b(aims?|objectives?|purpose)\b/i,
  'Significance of the Study': /significance|justification|importance|relevance|motivation/i,
  'Scope of the Study':        /scope|limitation/i,
  'Empirical Review':          /empiric|previous|related|past|review of|existing/i,
  'Gap in the Literature':     /\bgaps?\b|summary/i,
  'Research Design':           /design|approach|materials?|procedure|architecture/i,
  'Method of Data Analysis':   /analy|statistic|test|evaluat|characteri[sz]/i,
  'Discussion of Findings':    /discuss/i,
  'Summary of Findings':       /summary/i,
  Conclusion:                  /conclusion/i,
  Recommendations:             /recommend/i,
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
// The titles of the pages before Chapter One, used when a Word file comes in and goes out.
export const PRELIM = /^(?:declaration|certification|approval(?: page)?|attestation|dedication|acknowledge?ments?|title page|table of contents|contents|list of [a-z &]{3,40})\s*$/i

export function inlineText(node, label = () => '') {
  if (node.type === 'text') return node.text
  if (node.type === 'hardBreak') return '\n'
  if (node.type === 'equation') return node.attrs?.text ?? ''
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

/**
 * "Figure 4.1" and "Table 4.2" for everything that is numbered in a chapter: charts, pictures with a
 * caption and tables with a caption. A Map from each of those nodes to { table, chart }.
 */
export function numbering(doc, chapter) {
  return new Map(numbered(doc, chapter).map(({ node, ...names }) => [node, names]))
}

/** The same, as a list in order. Takes saved JSON or the editor's own nodes. */
export function numbered(doc, chapter) {
  const found = []
  const walk = node => {
    const type = node.type?.name ?? node.type
    const figure = type === 'figure' && cleanFigure(node.attrs?.figure)
    if (figure) found.push({ node, show: figure.show })
    else if (type === 'picture' && node.attrs?.caption != null) found.push({ node, show: 'chart' })
    else if (type === 'table' && node.attrs?.caption != null) found.push({ node, show: 'table' })
    node.content?.forEach(walk)
  }
  if (doc) walk(doc)
  const named = figureNumbers(found, chapter)
  return found.map(({ node }, i) => ({ node, ...named[i] }))
}

export const captionLine = (word, number, caption) => (caption?.trim() ? `${word} ${number}: ${caption.trim()}` : `${word} ${number}`)

/** The whole document as plain text, the way the AI and the reviewer read it. */
export function docText(doc, { number = null, label } = {}) {
  const numbers = headingNumbers(docHeadings(doc), number)
  const named = numbering(doc, number)
  let h = 0
  const block = (node, indent = '') => {
    if (node.type === 'figure') return named.has(node) ? figureText(cleanFigure(node.attrs.figure), named.get(node)) : ''
    if (node.type === 'picture') return named.has(node) ? captionLine('Figure', named.get(node).chart, node.attrs.caption) : ''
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
      const rows = (node.content ?? []).map(row => (row.content ?? []).map(cell => (cell.content ?? []).map(c => block(c)).join(' ')).join(' | '))
      if (named.has(node)) rows.unshift(captionLine('Table', named.get(node).table, node.attrs.caption))
      return rows.join('\n')
    }
    if (node.type === 'blockquote') return (node.content ?? []).map(c => block(c, indent)).join('\n')
    return indent + inlineText(node, label)
  }
  return (doc?.content ?? []).map(n => block(n)).filter(t => t.trim()).join('\n\n')
}

/** How the Word file is laid out. A student changes these to match their school. Margins are in inches. */
export const DEFAULT_PAGE = {
  font: 'Times New Roman', size: 12, spacing: 2,
  start: 'chapter', abstract: 'after', number: 'centre',
  top: 1, bottom: 1, left: 1.25, right: 1,
}

/** Citations that sit side by side become one: (A, 2014)(B, 2020) is written (A, 2014; B, 2020). "Smith (2020)" stays as it is. */
export function joinCites(content = []) {
  const out = []
  for (let i = 0; i < content.length; i++) {
    let node = content[i]
    if (node.type === 'cite' && !node.attrs.named) {
      let next = i + 1
      const ids = node.attrs.ids.split(',')
      for (;;) {
        const blank = content[next]?.type === 'text' && !content[next].text.trim() ? 1 : 0
        const other = content[next + blank]
        if (other?.type !== 'cite' || other.attrs.named) break
        ids.push(...other.attrs.ids.split(','))
        i = next + blank
        next = i + 1
      }
      node = { ...node, attrs: { ...node.attrs, ids: [...new Set(ids)].join() } }
    }
    out.push(node)
  }
  return out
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

/** The highlighted sentences the student has not decided on yet, in order: [{ text, why }]. */
export function openDoubts(doc) {
  const found = []
  const walk = node => {
    let last = null
    for (const child of node.content ?? []) {
      const why = child.marks?.find(m => m.type === 'doubt')?.attrs?.why
      if (why === undefined) { last = null; walk(child); continue }
      if (last?.why !== why) found.push(last = { why, text: '' })
      last.text += child.text ?? ''
    }
  }
  if (doc) walk(doc)
  return found.map(d => ({ ...d, text: d.text.replace(/\s+([.,;:?!])/g, '$1').replace(/\s+/g, ' ').trim() })) // without its citations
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

const INLINE = new RegExp(`((?:\\[P\\d+\\]\\s*)+|\\[S\\d+\\]|\\[add a source[^\\]]*\\]|${GAP.source})`, 'i')

// "…, and [P1] estimates that" needs "Obi (2021) estimates", not "(Obi, 2021) estimates".
const IS_SUBJECT = /(?:^|[.!?;:]\s+|\b(?:and|but|while|whereas|although|that|because|where|when)\s+|,\s+)$/i
const DOES = /^\s+(?:also |further |both |later )?(?:[a-z]{2,}ed\b|report|find|found|show|estimate|note|argue|state|recommend|observe|suggest|conclude|describe|test|stud|use|compare|measure|examine|investigate|identif|attribute|propose|demonstrate|record|obtain|warn|achieve|explain|is |was |are |were |did |does |do |has |have )/i
const AFTER_BY = /\b(?:by|according to)\s+$/i

// "[P1][P2]" becomes one citation; "[add a source]" and "[your figure: ...]" are highlighted.
// In new wording for a passage, "[S1]" is a source it already cited.
// `lines` holds the paper's words behind each [P1] in reading order. It is used up as the draft is read.
// `flags` are the sentences the student has to decide on, [{ quote, why }], with the quote as it stands in the text.
export function draftInline(text, ids, cites = [], lines = [], flags = []) {
  const all = text.split(INLINE)
  const doubted = flags.flatMap(({ quote, why }) => { const from = text.indexOf(quote); return quote && from >= 0 ? [{ from, to: from + quote.length, mark: { type: 'doubt', attrs: { why } } }] : [] })
  let start = 0
  return all.flatMap((part, i) => {
    if (!part) return []
    const nodes = inlineNodes(part, i, all, ids, cites, lines)
    const from = start
    start += part.length
    if (!doubted.length) return nodes
    // Words from the draft are cut where a doubted sentence starts or ends. Anything else is in it or not.
    if (nodes.length === 1 && nodes[0].text === part) {
      const ends = [...new Set([0, ...doubted.flatMap(d => [d.from - from, d.to - from]), part.length])].filter(n => n >= 0 && n <= part.length).sort((a, b) => a - b)
      return ends.slice(1).map((to, n) => withDoubt(textNode(part.slice(ends[n], to), nodes[0].marks), doubted.find(d => d.from <= from + ends[n] && d.to >= from + to)))
    }
    return nodes.map(n => withDoubt(n, doubted.find(d => d.from <= from && d.to > from)))
  })
}

const withDoubt = (node, found) => (found ? { ...node, marks: [...(node.marks ?? []), found.mark] } : node)

const inlineNodes = (part, i, all, ids, cites, lines) => {
  const old = /^\[S(\d+)\]$/.exec(part)
  const kept = old && cites[old[1] - 1]
  if (old) return kept ? [kept.node ?? { type: 'cite', attrs: kept }] : []
  const found = [...part.matchAll(/\[P(\d+)\]/g)].map(m => [ids[Number(m[1]) - 1], lines.shift()])
  const cited = [...new Set(found.map(([id]) => id).filter(Boolean))]
  const proof = Object.fromEntries(found.filter(([id, line]) => id && line))
  const named = IS_SUBJECT.test(all.slice(0, i).join('')) && DOES.test(`${/\s*$/.exec(part)[0]}${all[i + 1] ?? ''}`) || AFTER_BY.test(all.slice(0, i).join(''))
  if (cited.length) return [{ type: 'cite', attrs: { ids: cited.join(','), ...(named && { named }), ...(Object.keys(proof).length && { lines: proof }) } }, ...(/\s$/.test(part) ? [textNode(' ')] : [])]
  if (/^\[P\d/.test(part)) return []
  return [textNode(part, part.startsWith('[') && INLINE.test(part) ? [{ type: 'highlight' }] : undefined)]
}

/**
 * @param {Array}  blocks - from /api/ai?action=workspace, mode draft
 * @param {Array}  ids    - source id for [P1], [P2] ...
 * @param {number} level  - heading level for headings inside the draft
 * @param {Array}  lines  - the paper's words behind each citation, in reading order
 * @param {Array}  flags  - sentences the student has to decide on, [{ quote, why }]
 */
export function draftToNodes(blocks, ids, level = 3, lines = [], flags = []) {
  const left = [...lines]
  const attrs = { draft: true }
  return blocks.map(b => {
    if (b.type === 'heading') return { type: 'heading', attrs: { ...attrs, level }, content: [textNode(b.text)] }
    if (b.type === 'list') {
      return {
        type: b.ordered ? 'orderedList' : 'bulletList', attrs,
        content: b.items.map(item => ({ type: 'listItem', content: [{ type: 'paragraph', content: draftInline(item, ids, [], left, flags) }] })),
      }
    }
    return { type: 'paragraph', attrs, content: draftInline(b.text, ids, [], left, flags) }
  })
}

const bare = t => t.replace(/^\d+(\.\d+)*\.?\s+/, '').trim().toLowerCase()

const outline = doc => (doc?.content ?? []).map(n => ({ type: n.type, level: n.attrs?.level, text: inlineText(n) }))

// The blocks under a heading, sub-sections included.
function sectionRange(blocks, title) {
  const start = blocks.findIndex(b => b.type === 'heading' && bare(b.text) === bare(title))
  // An abstract is one piece with no heading of its own, so all of it is "Abstract".
  if (start === -1) return bare(title) === 'abstract' && !blocks.some(b => b.type === 'heading') ? { start, end: blocks.length } : null
  const next = blocks.findIndex((b, i) => i > start && b.type === 'heading' && b.level <= blocks[start].level)
  return { start, end: next === -1 ? blocks.length : next }
}

/** What is already under a heading. */
export function sectionOf(doc, title) {
  const range = sectionRange(outline(doc), title)
  const content = range ? (doc?.content ?? []).slice(range.start + 1, range.end) : [] // an abstract nobody has started is still a section
  return { doc: { type: 'doc', content }, words: countWords({ content }), parts: content.filter(n => n.type === 'heading').length }
}

/** The chapter with nothing under that heading, for a draft that takes its place. */
export function withoutSection(doc, title) {
  const range = sectionRange(outline(doc), title)
  return range ? { ...doc, content: [...(doc?.content ?? []).slice(0, range.start + 1), ...(doc?.content ?? []).slice(range.end)] } : doc
}

/** The expected parts of this chapter that have no writing yet, in order. */
export function missingSections(doc, title) {
  const headings = docHeadings(doc)
  return usualHeadings(title).filter(part => EXPECTED[part] && !headings.some(h => EXPECTED[part].test(h.text) && sectionOf(doc, h.text).words > 0))
}

// Parts that close a chapter, so a section the student named goes in front of them.
const CLOSING = /\bgaps?\b|summary|conclusion|recommend|limitation|further (?:study|studies|research)|ethic|discussion|definitions? of|organi[sz]ation of/i

// The review a student's own heading belongs inside, such as "Mobile Money" under the Conceptual Review.
function reviewFor(title) {
  if (/conceptual framework/i.test(title) || CLOSING.test(title)) return null
  if (/theor|\bmodels?\b/i.test(title)) return 'Theoretical Framework'
  return /empiric|previous|related|studies/i.test(title) ? 'Empirical Review' : 'Conceptual Review'
}

/**
 * Where a drafted section goes. Under its heading: in place of what is there, or after it (over its blank
 * line if it ends in one). With no such heading: before the first part that usually comes later. A heading of the
 * student's own goes inside the review it belongs to, after the questions if it is the hypotheses, or before the
 * parts that close the chapter.
 * @param {Array<{type, level, text}>} blocks - the chapter's top-level blocks
 * @param {{ replace?: boolean, order?: string[] }} [options] - order = the chapter's usual headings
 * @returns {{ from: number, to: number, level: number|null, add: number }} block indexes; level null = heading must be added, at level `add`
 */
export function draftPlace(blocks, title, { replace = false, order = [] } = {}) {
  const blank = i => i >= 0 && blocks[i].type === 'paragraph' && !blocks[i].text.trim()
  const range = sectionRange(blocks, title)
  const level = range ? blocks[range.start]?.level ?? 2 : null
  if (range && replace) return { from: range.start + 1, to: range.end, level, add: 2 }
  let to = range ? range.end : blocks.length
  let add = 2
  if (!range) {
    const usual = order.findIndex(h => bare(h) === bare(title))
    const review = usual === -1 && order.includes('Conceptual Review') ? sectionRange(blocks, reviewFor(title) ?? '') : null
    const questions = usual === -1 && /hypothes/i.test(title) ? sectionRange(blocks, 'Research Questions') : null
    if (review ?? questions) {
      to = (review ?? questions).end
      if (review) add = 3
    } else if (usual !== -1) {
      const later = order.slice(usual + 1)
      const next = blocks.findIndex(b => b.type === 'heading' && b.level === 2 && later.some(h => EXPECTED[h]?.test(b.text) || bare(h) === bare(b.text)))
      if (next !== -1) to = next
    } else if (!CLOSING.test(title)) {
      const parts = blocks.flatMap((b, i) => (b.type === 'heading' && b.level === 2 ? [i] : []))
      while (parts.length > 1 && CLOSING.test(blocks[parts.at(-1)].text)) to = parts.pop()
    }
  }
  return { from: blank(to - 1) ? to - 1 : to, to, level, add }
}

/** Everything the draft adds, starting with its heading when the chapter doesn't have one. */
export function draftSection(title, blocks, ids, { level, add }, lines, flags) {
  const nodes = draftToNodes(blocks, ids, Math.min((level ?? add) + 1, 4), lines, flags)
  return level === null ? [heading(title, add), ...nodes] : nodes
}

// A chart or table the student made is never thrown away with the words around it.
export const isOwnFigure = type => type === 'figure' || type === 'table' || type === 'picture' || type === 'codeBlock'

/** Adds a draft to a chapter that isn't open in the editor. */
export function addDraft(doc, title, blocks, ids, options) {
  const content = doc?.content ?? []
  const place = draftPlace(outline(doc), title, options)
  const { from, to } = place
  return { type: 'doc', content: [...content.slice(0, from), ...draftSection(title, blocks, ids, place, options?.lines, options?.flags), ...content.slice(from, to).filter(n => isOwnFigure(n.type)), ...content.slice(to)] }
}

/** Paragraphs that are near copies of each other, as pairs of top-level block indexes. Needs no AI. */
export function repeatedBlocks(doc, label) {
  const at = []
  const texts = []
  doc?.content?.forEach((node, i) => { if (node.type === 'paragraph') { at.push(i); texts.push(inlineText(node, label)) } })
  return nearCopies(texts).map(({ first, second }) => ({ first: at[first], second: at[second] }))
}

// Openings that only make sense after the sentence before them.
const POINTS_BACK = /^(?:this|these|that|those|it|they|such|however|therefore|thus|hence|similarly|likewise|moreover|furthermore|in contrast|as a result|the (?:same|above|latter|former|other|second|third))\b/i
// "The cost problem is linked to..." needs a cost problem before it.
const NAMES_SOMETHING = /^the (?:[\w-]+ ){0,3}(?:problem|difficulty|challenge|issue|effect|result|finding|approach|figure|gap)\b/i

/**
 * What taking a paragraph out would do to the words around it, in a sentence for the student. Null when nothing breaks.
 * @param {number} index - top-level block index of the paragraph
 */
export function removalWarning(doc, index) {
  const blocks = (doc?.content ?? []).map((n, i) => ({ i, type: n.type, text: inlineText(n).trim() })).filter(b => b.text || b.type !== 'paragraph')
  const at = blocks.findIndex(b => b.i === index)
  if (at === -1) return null
  const before = blocks[at - 1]
  const after = blocks[at + 1]
  const opens = !before || before.type === 'heading'
  if (opens && before && (!after || after.type === 'heading')) return `This is the only paragraph under “${before.text}”. Without it, that heading has nothing under it.`
  if (after?.type !== 'paragraph' || !(POINTS_BACK.test(after.text) || (opens && NAMES_SOMETHING.test(after.text)))) return null
  const next = `${after.text.split(/\s+/).slice(0, 8).join(' ')}…`
  return opens && before
    ? `This opens “${before.text}”. Without it, that section would start with “${next}”, which points back to it.`
    : `The next paragraph starts with “${next}”, which points back to this one.`
}

/**
 * What the student still has to do before handing this chapter in.
 * @param {number} [reworded] - repeats the Supervisor found that they haven't dealt with
 * @param {number} [corrections] - their supervisor's corrections that aren't done
 */
export function leftToDo(doc, name, title = '', reworded = 0, corrections = 0) {
  if (!doc) return []
  const text = docText(doc)
  const count = pattern => (text.match(pattern) ?? []).length
  // "(P13)" is a paper number an older draft left behind.
  const sources = count(/\[add a source[^\]]*\]|\(P\d{1,2}(?:[,;] ?P?\d{1,2})*\)/gi)
  const gaps = countGaps(text)
  const doubts = openDoubts(doc).length
  const usual = countWords(doc) > 0 ? missingSections(doc, title) : []
  const empty = countWords(doc) > 0 ? docHeadings(doc).filter(h => sectionOf(doc, h.text).words === 0 && !usual.some(part => EXPECTED[part].test(h.text))) : []
  const missing = [...usual, ...empty.map(h => h.text)]
  const repeats = repeatedBlocks(doc).length + reworded
  return [
    corrections > 0 && `${name}: ${corrections} ${corrections === 1 ? 'correction' : 'corrections'} from your supervisor not done yet`,
    missing.length > 0 && `${name}: nothing yet for ${missing.join(', ')}`,
    hasDraft(doc) && `${name}: an AI draft you have not checked yet`,
    doubts > 0 && `${name}: ${doubts} highlighted ${doubts === 1 ? 'line' : 'lines'} to decide on`,
    repeats > 0 && `${name}: ${repeats} ${repeats === 1 ? 'paragraph says' : 'paragraphs say'} something you have already said`,
    sources > 0 && `${name}: ${sources} ${sources === 1 ? 'place needs' : 'places need'} a source`,
    gaps > 0 && `${name}: ${gaps} ${gaps === 1 ? 'gap' : 'gaps'} to fill in yourself`,
  ].filter(Boolean)
}
