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

const INLINE = new RegExp(`((?:\\[P\\d+\\]\\s*)+|\\[S\\d+\\]|\\[add a source[^\\]]*\\]|${GAP.source})`, 'i')

// "…, and [P1] estimates that" needs "Obi (2021) estimates", not "(Obi, 2021) estimates".
const IS_SUBJECT = /(?:^|[.!?;:]\s+|\b(?:and|but|while|whereas|although|that|because|where|when)\s+|,\s+)$/i
const DOES = /^\s+(?:also |further |both |later )?(?:report|find|found|show|estimate|note|argue|state|recommend|observe|suggest|conclude|describe|test|stud|use|compare|measure|examine|investigate|identif|attribute|propose|demonstrate|record|obtain|warn|achieve|explain|is |was |are |were |did |does |do |has |have )/i
const AFTER_BY = /\b(?:by|according to)\s+$/i

// "[P1][P2]" becomes one citation; "[add a source]" and "[your figure: ...]" are highlighted.
// In new wording for a passage, "[S1]" is a source it already cited.
// `lines` holds the paper's words behind each [P1] in reading order. It is used up as the draft is read.
export function draftInline(text, ids, cites = [], lines = []) {
  const all = text.split(INLINE)
  return all.flatMap((part, i) => {
    if (!part) return []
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
  })
}

/**
 * @param {Array}  blocks - from /api/ai?action=workspace, mode draft
 * @param {Array}  ids    - source id for [P1], [P2] ...
 * @param {number} level  - heading level for headings inside the draft
 * @param {Array}  lines  - the paper's words behind each citation, in reading order
 */
export function draftToNodes(blocks, ids, level = 3, lines = []) {
  const left = [...lines]
  const attrs = { draft: true }
  return blocks.map(b => {
    if (b.type === 'heading') return { type: 'heading', attrs: { ...attrs, level }, content: [textNode(b.text)] }
    if (b.type === 'list') {
      return {
        type: b.ordered ? 'orderedList' : 'bulletList', attrs,
        content: b.items.map(item => ({ type: 'listItem', content: [{ type: 'paragraph', content: draftInline(item, ids, [], left) }] })),
      }
    }
    return { type: 'paragraph', attrs, content: draftInline(b.text, ids, [], left) }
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
export function draftSection(title, blocks, ids, { level, add }, lines) {
  const nodes = draftToNodes(blocks, ids, Math.min((level ?? add) + 1, 4), lines)
  return level === null ? [heading(title, add), ...nodes] : nodes
}

// A chart or table the student made is never thrown away with the words around it.
export const isOwnFigure = type => type === 'figure' || type === 'table' || type === 'picture'

/** Adds a draft to a chapter that isn't open in the editor. */
export function addDraft(doc, title, blocks, ids, options) {
  const content = doc?.content ?? []
  const place = draftPlace(outline(doc), title, options)
  const { from, to } = place
  return { type: 'doc', content: [...content.slice(0, from), ...draftSection(title, blocks, ids, place, options?.lines), ...content.slice(from, to).filter(n => isOwnFigure(n.type)), ...content.slice(to)] }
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
  const usual = countWords(doc) > 0 ? missingSections(doc, title) : []
  const empty = countWords(doc) > 0 ? docHeadings(doc).filter(h => sectionOf(doc, h.text).words === 0 && !usual.some(part => EXPECTED[part].test(h.text))) : []
  const missing = [...usual, ...empty.map(h => h.text)]
  const repeats = repeatedBlocks(doc).length + reworded
  return [
    corrections > 0 && `${name}: ${corrections} ${corrections === 1 ? 'correction' : 'corrections'} from your supervisor not done yet`,
    missing.length > 0 && `${name}: nothing yet for ${missing.join(', ')}`,
    hasDraft(doc) && `${name}: an AI draft you have not checked yet`,
    repeats > 0 && `${name}: ${repeats} ${repeats === 1 ? 'paragraph says' : 'paragraphs say'} something you have already said`,
    sources > 0 && `${name}: ${sources} ${sources === 1 ? 'place needs' : 'places need'} a source`,
    gaps > 0 && `${name}: ${gaps} ${gaps === 1 ? 'gap' : 'gaps'} to fill in yourself`,
  ].filter(Boolean)
}
