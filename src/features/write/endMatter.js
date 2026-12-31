// The preliminary pages, reference list and appendices of an imported Word file. The editor doesn't show them,
// but the whole-project download puts them back, so nothing a student typed goes missing.
// Saved in workspace_documents under this key: { front: [blocks], references: [blocks], appendices: [{ title, blocks }] }
import { inlineText, PRELIM } from './doc.js'
import { plainReference } from './sources.js'

export const END_KEY = 'endmatter'

const flat = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const lines = nodes => (nodes ?? []).flatMap(node => (node.type === 'paragraph' || node.type === 'heading' ? [node] : lines(node.content)))

/** One typed reference as strings and { i: 'italics' }, like the ones citer() makes. */
const pieces = node => (node.content ?? []).map(c => (c.marks?.some(m => m.type === 'italic') ? { i: inlineText(c) } : inlineText(c)))

/** The reference list the student typed, one string for each entry. */
export const typedReferences = end => lines(end?.references).map(node => plainReference(pieces(node)).trim()).filter(Boolean)

/**
 * The typed reference list joined with the papers cited through FYPro. A paper in both is listed once.
 * @param {object|null} end   - the saved document's content
 * @param {Array} cited       - references from citer()
 * @param {Array} papers      - the sources those came from
 * @param {string} style
 */
export function allReferences(end, cited, papers, style) {
  const titles = papers.map(s => flat(s.title ?? '')).filter(t => t.length > 12)
  const typed = lines(end?.references).map(pieces).filter(ref => {
    const text = flat(plainReference(ref))
    return text && !titles.some(t => text.includes(t))
  })
  if (!typed.length) return cited
  // IEEE is numbered in the order things are cited, so the typed list keeps its own order after ours.
  return style === 'ieee' ? [...cited, ...typed] : [...cited, ...typed].sort((a, b) => plainReference(a).localeCompare(plainReference(b)))
}

const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** "preliminary pages, 11 references and 4 appendices", or an empty string. */
export function endWords(end) {
  const references = lines(end?.references).length
  const appendices = end?.appendices?.length ?? 0
  const parts = [end?.front?.length && 'preliminary pages', references && plural(references, 'reference', 'references'), appendices && plural(appendices, 'appendix', 'appendices')].filter(Boolean)
  return [parts.slice(0, -1).join(', '), parts.at(-1)].filter(Boolean).join(' and ')
}

// ── The pages around the chapters ──
// Each is saved under its own key, like a chapter, but stays out of sectionList so no check or draft reads it.
// Until the student types on one, it shows what their imported file had, or wording to fill in.

export const FRONT_PAGES = [
  { key: 'titlepage',        title: 'Title Page',            match: /(?!)/ }, // has no heading of its own in a file
  { key: 'declaration',      title: 'Declaration',           match: /^declaration/i },
  { key: 'certification',    title: 'Certification',         match: /^(?:certification|approval|attestation)/i },
  { key: 'dedication',       title: 'Dedication',            match: /^dedication/i },
  { key: 'acknowledgements', title: 'Acknowledgements',      match: /^acknowledge?ment/i },
  { key: 'abbreviations',    title: 'List of Abbreviations', match: /^list of abbreviations/i },
]
export const END_PAGES = [{ key: 'appendices', title: 'Appendices' }]
export const PAGE_KEYS = [...FRONT_PAGES, ...END_PAGES].map(page => page.key)

// Pages the student adds themselves go before Chapter One. Anything for the end is an appendix.
const OWN_PAGE = /^front-(\d{1,2})$/
export const isPageKey = key => PAGE_KEYS.includes(key) || OWN_PAGE.test(key)

/** The student's own pages. A removed one has no name. */
export const ownPages = docs => {
  const order = docs.settings?.content?.pageOrder ?? []
  const place = key => (order.includes(key) ? order.indexOf(key) : order.length + Number(key.slice(6)))
  return Object.keys(docs).filter(key => OWN_PAGE.test(key) && docs[key].title)
    .sort((a, b) => place(a) - place(b)).map(key => ({ key, title: docs[key].title }))
}

/** The order to save after moving one of the student's pages, or null when it is already at that end. */
export function movePage(docs, key, by) {
  const order = ownPages(docs).map(page => page.key)
  const from = order.indexOf(key)
  const to = from + by
  if (from < 0 || to < 0 || to >= order.length) return null
  order.splice(to, 0, ...order.splice(from, 1))
  return order
}

/** A free key for a new page, or null when there are 99. */
export const nextPageKey = docs => Array.from({ length: 99 }, (_, i) => `front-${i + 1}`).find(key => !docs[key]?.title) ?? null

const line = (text, attrs = {}) => ({ type: 'paragraph', attrs: { textAlign: 'left', ...attrs }, content: text ? [{ type: 'text', text }] : [] })
const DOTS = '.'.repeat(60)
const signed = who => [line(''), line(DOTS), line(`${who} (name, signature and date)`)]
const title = text => ({ type: 'heading', attrs: { level: 2, textAlign: 'center', newPage: true }, content: [{ type: 'text', text: text.toUpperCase() }] })

// Nothing is claimed for the student: signatures are dotted lines, and the rest is in square brackets, which our checks look for.
const centre = (text, bold = true) => ({ type: 'paragraph', attrs: { textAlign: 'center' }, content: text ? [{ type: 'text', text, ...(bold && { marks: [{ type: 'bold' }] }) }] : [] })
const gap = n => Array.from({ length: n }, () => centre(''))

const BLANK = {
  titlepage: ({ topic, name, department, university }) => [
    centre(topic.toUpperCase()), ...gap(2), centre('BY'), ...gap(1), centre(name.toUpperCase()), centre('MATRIC NUMBER: ....................'), ...gap(3),
    centre([department && `DEPARTMENT OF ${department.toUpperCase()}`, university?.toUpperCase()].filter(Boolean).join(', ')), ...gap(2),
    centre(new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }).toUpperCase()),
  ],
  declaration: ({ topic, name }) => [
    line(`I declare that this project, titled “${topic}”, is my own work, carried out under the supervision of [insert your supervisor’s name]. Every source I used is acknowledged, and it has not been submitted for any other award.`),
    line(''), line(DOTS), line(`${name} (signature and date)`),
  ],
  certification: ({ topic, name, department, university }) => {
    const place = [department && `Department of ${department}`, university].filter(Boolean).join(', ')
    return [
      line(`This is to certify that this project, titled “${topic}”, was carried out by ${name} (matric number: ....................)${place && ` of the ${place},`} under my supervision.`),
      ...signed('Supervisor'), ...signed('Head of Department'), ...signed('External Examiner'),
    ]
  },
  dedication: () => [line('[Write your dedication here]')],
  acknowledgements: () => [line('[Write your acknowledgements here]')],
}

/** An imported file's preliminary pages cut at each title: [{ key, head, body }]. The title page has no head. */
function cut(front) {
  const parts = [{ key: null, head: null, body: [] }]
  for (const node of front) {
    const text = inlineText(node).trim()
    if (PRELIM.test(text)) parts.push({ key: FRONT_PAGES.find(page => page.match.test(text))?.key ?? null, head: node, body: [] })
    else parts.at(-1).body.push(node)
  }
  return parts
}

const hasWords = blocks => blocks.some(node => node.type !== 'paragraph' || inlineText(node).trim())

/** Appendices kept from a file, as one page: each starts with its own heading. */
export const appendixDoc = appendices => ({
  type: 'doc',
  content: appendices.flatMap(a => [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: a.title }] }, ...a.blocks]),
})

/** The Appendices page cut back into appendices, at each heading that says "Appendix". */
export function splitAppendices(doc) {
  const out = []
  for (const node of doc?.content ?? []) {
    const text = inlineText(node).trim()
    if (node.type === 'heading' && /^appendi(?:x|ces)\b/i.test(text)) out.push({ title: text, blocks: [] })
    else {
      if (!out.length) out.push({ title: 'Appendix', blocks: [] })
      out.at(-1).blocks.push(node)
    }
  }
  return out.filter(a => a.title !== 'Appendix' || hasWords(a.blocks))
}

/**
 * What a page holds now, without its title.
 * @param {string} key      - one of PAGE_KEYS
 * @param {object} docs     - saved documents by section key
 * @param {object|null} end - what an imported file had around its chapters
 * @param {{ topic, name, department, university }} cover
 */
export function pageContent(key, docs, end, cover) {
  if (docs[key]?.content) return docs[key].content.content ?? []
  if (key === 'appendices') return appendixDoc(end?.appendices ?? []).content
  const parts = cut(end?.front ?? [])
  const inFile = key === 'titlepage' ? (hasWords(parts[0].body) ? parts[0].body : null) : parts.find(part => part.key === key)?.body
  return inFile ?? BLANK[key]?.(cover) ?? []
}

/** True when an imported file has this page, so bringing the file in replaces what was typed here. */
export function inImport(key, end) {
  if (key === 'appendices') return Boolean(end?.appendices?.length)
  const parts = cut(end?.front ?? [])
  return key === 'titlepage' ? hasWords(parts[0].body) : parts.some(part => part.key === key)
}

/**
 * The pages before Chapter One, as the Word file gets them. `cover` is the title page, `kept` is the imported file's own pages with any the
 * student changed put back in place; `added` is what their file didn't have. A page they cleared is left out.
 */
export function frontForWord(front, cover, docs = {}) {
  const [first, ...parts] = cut(front)
  const typed = docs.titlepage?.content?.content
  const own = typed ?? (hasWords(first.body) ? first.body : BLANK.titlepage(cover))
  const kept = parts.flatMap(({ key, head, body }) => {
    const mine = key && docs[key]?.content?.content
    if (!mine) return [...(head ? [head] : []), ...body]
    return hasWords(mine) ? [head, ...mine] : []
  })
  const usual = FRONT_PAGES.filter(page => page.key !== 'titlepage' && !parts.some(part => part.key === page.key))
  const added = [...usual, ...ownPages(docs)].flatMap(page => {
    const body = docs[page.key]?.content?.content ?? BLANK[page.key]?.(cover) ?? []
    return hasWords(body) ? [title(page.title), ...body] : []
  })
  return { cover: hasWords(own) ? own : [], kept, added }
}

/** True while a page still shows what the imported file had: the student has not typed on it. */
export const stillFromFile = (key, docs, end) => !docs[key]?.content && inImport(key, end)
