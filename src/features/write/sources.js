// Papers the student cites, and how a citation reads in the text and in the references.

export function sourceId(paper) {
  const base = paper.doi || `${paper.title} ${paper.year ?? ''}`
  return base.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90)
}

/** Adds papers to the library without repeating one. Returns the new library and each paper's id. */
export function addSources(library, papers) {
  const items = [...library]
  const ids = papers.map(p => {
    const id = sourceId(p)
    if (!items.some(s => s.id === id)) items.push({ id, title: p.title, authors: p.authors ?? [], year: p.year ?? null, doi: p.doi ?? null, url: p.url ?? null })
    return id
  })
  return { items, ids }
}

const PARTICLE = /^(van|von|de|der|den|da|dos|del|la|le|el|al|bin|ibn)$/i

/** Splits "Adaeze N. Okonkwo" or "Okonkwo, A. N." into a surname and initials. */
export function splitName(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim()
  let surname, given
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
  return { surname, initials }
}

function apaInText(source) {
  const names = source.authors.map(a => splitName(a).surname)
  const who = names.length === 0 ? `“${source.title.split(' ').slice(0, 4).join(' ')}”`
    : names.length === 1 ? names[0]
    : names.length === 2 ? `${names[0]} & ${names[1]}`
    : `${names[0]} et al.`
  return `${who}, ${source.year ?? 'n.d.'}`
}

function apaReference(source) {
  const names = source.authors.map(a => { const { surname, initials } = splitName(a); return initials ? `${surname}, ${initials}` : surname })
  const who = names.length > 20 ? `${names.slice(0, 19).join(', ')}, ... ${names.at(-1)}`
    : names.length > 1 ? `${names.slice(0, -1).join(', ')}, & ${names.at(-1)}`
    : names[0] ?? ''
  const year = `(${source.year ?? 'n.d.'}).`
  const title = source.title.replace(/\.$/, '')
  const link = source.doi ? `https://doi.org/${source.doi}` : source.url ?? ''
  return (who ? `${who.replace(/\.?$/, '.')} ${year} ${title}.` : `${title}. ${year}`) + (link ? ` ${link}` : '')
}

/** What a citation says. `ids` can hold several papers. A deleted source shows as a visible gap. */
export function citeLabel(ids, library) {
  const found = ids.split(',').map(id => library.find(s => s.id === id)).filter(Boolean)
  return found.length ? `(${found.map(apaInText).sort().join('; ')})` : '(source missing)'
}

/** The reference list for the papers that are actually cited, in alphabetical order. */
export function referenceList(ids, library) {
  return library.filter(s => ids.includes(s.id)).map(apaReference).sort((a, b) => a.localeCompare(b))
}
