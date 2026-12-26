import { initialsLast } from '../../../api/_lib/names.js'
import { titleKey } from '../../../api/_lib/repeats.js'
// Sources the student cites, and how each citation style writes them.

const FIELDS = ['type', 'title', 'year', 'venue', 'volume', 'issue', 'pages', 'publisher', 'doi', 'url', 'accessed']

export const STYLES = [['apa', 'APA 7'], ['harvard', 'Harvard'], ['ieee', 'IEEE']]
export const SOURCE_TYPES = [['article', 'Journal article'], ['book', 'Book'], ['thesis', 'Thesis or project'], ['report', 'Report'], ['website', 'Website']]

export function sourceId(paper) {
  const base = paper.doi || `${paper.title} ${paper.year ?? ''}`
  return base.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90)
}

export function toSource(paper) {
  const source = { id: sourceId(paper), authors: paper.authors ?? [] }
  for (const f of FIELDS) if (paper[f] != null && paper[f] !== '') source[f] = paper[f]
  return source
}

/** Adds papers to the library without repeating one. Returns the new library and each paper's id. */
export function addSources(library, papers) {
  const items = [...library]
  const ids = papers.map(p => {
    const source = toSource(p)
    // A database sometimes leaves out the DOI, so the same paper can arrive under another id.
    const known = items.find(s => s.id === source.id)
      ?? items.find(s => titleKey(s.title) === titleKey(source.title) && s.year === source.year && !(s.doi && source.doi))
    if (!known) items.push(source)
    return (known ?? source).id
  })
  return { items, ids }
}

// ── Names ────────────────────────────────────────────────────────────────────

const PARTICLE = /^(van|von|de|der|den|da|dos|del|la|le|el|al|bin|ibn)$/i
const ORGANISATION = /\b(of|for|and|the|bank|organi[sz]ation|ministry|bureau|commission|university|department|government|association|institute|agency|council|union|nations|group|company|limited|ltd|plc|inc|federal|foundation|board|committee|unicef|unesco|who|cbn|nbs)\b/i

// Some databases shout: "\u015E\u0130M\u015EEK" becomes "\u015Eim\u015Fek". Only a full name is changed, so short forms such as NAFDAC stay.
const calm = word => (/^\p{Lu}[\p{Lu}'\u2019-]+$/u.test(word) ? word.replace(/\u0130/g, 'I').toLowerCase().replace(/(^|[-'\u2019])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase()) : word)
const calmName = name => name.split(' ').map(calm).join(' ')

/** Splits "Adaeze N. Okonkwo" or "Okonkwo, A. N." into a surname and initials. An organisation stays whole. */
export function splitName(name) {
  const whole = String(name ?? '').replace(/\s+/g, ' ').trim()
  let surname, given
  if (ORGANISATION.test(whole)) return { surname: whole, initials: '' }
  const clean = initialsLast(whole)
  if (clean.includes(',')) {
    [surname, given = ''] = clean.split(/,\s*/)
  } else {
    const parts = clean.split(' ')
    let cut = parts.length - 1
    while (cut > 1 && PARTICLE.test(parts[cut - 1])) cut--
    surname = parts.slice(cut).join(' ')
    given = parts.slice(0, cut).join(' ')
  }
  const initials = given.split(/[\s.]+/).filter(Boolean)
    .map(part => part.split('-').filter(Boolean).map(p => `${p[0].toUpperCase()}.`).join('-')).join(' ')
  return { surname: initials ? calmName(surname) : surname, initials }
}

const surnames = s => (s.authors ?? []).map(a => splitName(a).surname)
const lastFirst = a => { const { surname, initials } = splitName(a); return initials ? `${surname}, ${initials}` : surname }
const firstLast = a => { const { surname, initials } = splitName(a); return initials ? `${initials} ${surname}` : surname }
const listed = (names, and) => names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')}${and}${names.at(-1)}`

// ── Building a reference ─────────────────────────────────────────────────────
// A reference is a list of pieces, plain strings or { i: 'in italics' }.

const i = text => ({ i: text })
const range = pages => String(pages).replace(/\s*[-\u2013]+\s*/, '\u2013')
const bareTitle = s => s.title.replace(/\.$/, '')
const link = s => (s.doi ? `https://doi.org/${s.doi}` : s.url ?? '')
const day = (iso, options) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options })
const stop = text => (/[.?!]$/.test(text) ? text : `${text}.`)
const isWhole = s => ['book', 'thesis', 'report', 'website'].includes(s.type)

const apa = {
  who: names => names.length === 1 ? names[0] : names.length === 2 ? names.join(' & ') : `${names[0]} et al.`,
  whoInText: names => names.length === 2 ? names.join(' and ') : null,
  reference(s, year) {
    const names = (s.authors ?? []).map(lastFirst)
    const who = names.length > 20 ? `${names.slice(0, 19).join(', ')}, ... ${names.at(-1)}` : listed(names, ', & ')
    const title = isWhole(s) ? [i(bareTitle(s))] : [bareTitle(s)]
    if (s.type === 'thesis') title.push(` [Thesis${s.publisher ? `, ${s.publisher}` : ''}]`)
    const out = who ? [`${stop(who)} (${year}). `, ...title, '. '] : [...title, `. (${year}). `]
    if (s.venue) {
      out.push(i(s.venue))
      if (s.volume) out.push(', ', i(s.volume))
      if (s.issue) out.push(`${s.volume ? '' : ', '}(${s.issue})`)
      if (s.pages) out.push(`, ${range(s.pages)}`)
      out.push('. ')
    } else if (s.publisher && s.type !== 'thesis' && s.publisher !== s.authors?.[0]) out.push(`${stop(s.publisher)} `)
    return [...out, link(s)]
  },
}

const harvard = {
  who: names => names.length < 4 ? listed(names, ' and ') : `${names[0]} et al.`,
  reference(s, year) {
    const names = (s.authors ?? []).map(lastFirst)
    const who = names.length > 3 ? `${names[0]} et al.` : listed(names, ' and ')
    const title = isWhole(s) ? [i(bareTitle(s))] : [`\u2018${bareTitle(s)}\u2019`]
    const out = who ? [`${who} (${year}) `, ...title] : [...title, ` (${year})`]
    if (s.venue) {
      out.push(', ', i(s.venue))
      if (s.volume || s.issue) out.push(`, ${s.volume ?? ''}${s.issue ? `(${s.issue})` : ''}`)
      if (s.pages) out.push(`, ${/[-\u2013,]/.test(s.pages) ? 'pp.' : 'p.'} ${range(s.pages)}`)
      out.push('.')
    } else {
      out.push('.')
      if (s.type === 'thesis') out.push(' Thesis.')
      if (s.publisher && s.publisher !== s.authors?.[0]) out.push(` ${stop(s.publisher)}`)
    }
    if (link(s)) out.push(` Available at: ${link(s)}${s.accessed && !s.doi ? ` (Accessed: ${day(s.accessed, { day: 'numeric', month: 'long', year: 'numeric' })})` : ''}.`)
    return out
  },
}

const ieee = {
  who: names => names.length < 3 ? names.join(' and ') : `${names[0]} et al.`,
  reference(s, year) {
    const names = (s.authors ?? []).map(firstLast)
    const who = names.length > 6 ? `${names[0]} et al.` : names.length > 2 ? listed(names, ', and ') : names.join(' and ')
    const out = who ? [`${who}, `] : []
    let dated = s.year ? `, ${year}` : ''
    if (s.type === 'website') {
      out.push(`\u201c${bareTitle(s)},\u201d`, [s.publisher, s.year && year].filter(Boolean).map((part, n) => `${n ? ',' : ''} ${part}`).join(''))
      dated = ''
    } else if (isWhole(s)) {
      out.push(i(bareTitle(s)))
      out.push(s.type === 'thesis' ? `, thesis${s.publisher ? `, ${s.publisher}` : ''}` : s.publisher ? `, ${s.publisher}` : '')
    } else {
      out.push(`\u201c${bareTitle(s)},\u201d `)
      if (s.venue) out.push(i(s.venue))
      out.push([s.volume && `, vol. ${s.volume}`, s.issue && `, no. ${s.issue}`, s.pages && `, pp. ${range(s.pages)}`].filter(Boolean).join(''))
      if (!s.venue && s.publisher) out.push(s.publisher)
    }
    out.push(dated)
    if (s.doi) out.push(`, doi: ${s.doi}.`)
    else if (s.url) out.push(`. ${s.accessed ? `Accessed: ${day(s.accessed, { day: 'numeric', month: 'short', year: 'numeric' })}. ` : ''}[Online]. Available: ${s.url}`)
    else out.push('.')
    return out
  },
}

const RULES = { apa, harvard, ieee }

/** One source written out in a style, whether or not it is cited yet. */
export const describeSource = (source, style = 'apa') => (RULES[style] ?? apa).reference(source, String(source.year ?? 'n.d.'))

export const plainReference = pieces => pieces.map(p => (typeof p === 'string' ? p : p.i)).join('').replace(/\s+/g, ' ').trim()

/**
 * Everything one project needs to write its citations.
 * @param {Array}    library  - all the student's sources
 * @param {string[]} citedIds - in the order they first appear, which decides IEEE's numbers
 * @param {string}   style    - 'apa' | 'harvard' | 'ieee'
 * @returns {{ label: (ids: string, named?: boolean) => string, references: Array<Array<string|{i: string}>> }}
 */
export function citer(library, citedIds = [], style = 'apa') {
  const rules = RULES[style] ?? apa
  const byId = new Map(library.map(s => [s.id, s]))
  const cited = [...new Set(citedIds)].map(id => byId.get(id)).filter(Boolean) // several chapters can cite one paper
  const number = s => { const at = cited.indexOf(s); return at === -1 ? cited.length + 1 : at + 1 }
  const name = (s, named) => {
    const names = surnames(s)
    if (!names.length) return `\u201c${s.title.split(' ').slice(0, 4).join(' ')}\u201d`
    return (named && rules.whoInText?.(names)) || rules.who(names)
  }

  // Two works by the same people in the same year become 2021a and 2021b.
  const letters = new Map()
  const same = {}
  for (const s of cited) (same[`${name(s)}|${s.year ?? ''}`] ??= []).push(s)
  for (const group of Object.values(same)) {
    if (group.length > 1) [...group].sort((a, b) => a.title.localeCompare(b.title)).forEach((s, n) => letters.set(s.id, String.fromCharCode(97 + n)))
  }
  const year = s => s.year ? `${s.year}${letters.get(s.id) ?? ''}` : letters.has(s.id) ? `n.d.-${letters.get(s.id)}` : 'n.d.'

  function label(ids, named = false) {
    const found = String(ids).split(',').map(id => byId.get(id)).filter(Boolean)
    if (!found.length) return '(source missing)'
    if (style === 'ieee') {
      const marks = found.map(number).sort((a, b) => a - b).map(n => `[${n}]`).join(', ')
      return named ? `${found.map(s => name(s, true)).join(', ')} ${marks}` : marks
    }
    if (named) return found.map(s => `${name(s, true)} (${year(s)})`).join('; ')
    return `(${found.map(s => `${name(s)}, ${year(s)}`).sort((a, b) => a.localeCompare(b)).join('; ')})`
  }

  const references = style === 'ieee'
    ? cited.map((s, n) => [`[${n + 1}] `, ...rules.reference(s, String(s.year ?? ''))])
    : cited.map(s => rules.reference(s, year(s))).sort((a, b) => plainReference(a).localeCompare(plainReference(b)))

  return { label, references }
}
