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

// ── Pages every project needs before Chapter One ──

const line = (text, attrs = {}) => ({ type: 'paragraph', attrs: { textAlign: 'left', ...attrs }, content: text ? [{ type: 'text', text }] : [] })
const DOTS = '.'.repeat(60)
const signed = who => [line(''), line(DOTS), line(`${who} (name, signature and date)`)]

/**
 * Certification, dedication and acknowledgements pages for the student to fill in, leaving out any their own file already has.
 * Nothing is claimed for them: signatures are dotted lines, and the rest is in square brackets, which our checks look for.
 * @param {Array} front - the preliminary pages of an imported file
 * @param {{ topic, name, department, university }} cover
 */
export function blankPages(front, { topic, name, department, university }) {
  const has = front.map(node => inlineText(node).trim()).filter(text => PRELIM.test(text)).join('\n')
  const place = [department && `Department of ${department}`, university].filter(Boolean).join(', ')
  return [
    [/certification|approval|attestation/i, 'CERTIFICATION', [
      line(`This is to certify that this project, titled “${topic}”, was carried out by ${name} (matric number: ....................)${place && ` of the ${place},`} under my supervision.`),
      ...signed('Supervisor'), ...signed('Head of Department'), ...signed('External Examiner'),
    ]],
    [/dedication/i, 'DEDICATION', [line('[Write your dedication here]')]],
    [/acknowledge?ment/i, 'ACKNOWLEDGEMENTS', [line('[Write your acknowledgements here]')]],
  ].filter(([found]) => !found.test(has))
    .flatMap(([, title, body]) => [{ type: 'heading', attrs: { level: 2, textAlign: 'center', newPage: true }, content: [{ type: 'text', text: title }] }, ...body])
}
