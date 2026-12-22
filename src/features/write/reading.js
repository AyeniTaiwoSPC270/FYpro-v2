// What the student has written in the editor, as text, for the tools that read it.
import { chapterLabel, citedIds, docText, isEmpty, sectionList } from './doc.js'
import { citeLabel, referenceList } from './sources.js'

/** Every section with text in it, as plain text in the project's order, plus the references. */
export function writtenSections(planned, docs) {
  const sources = docs.sources?.content?.items ?? []
  const label = ids => citeLabel(ids, sources)
  return sectionList(planned, docs).filter(s => !isEmpty(docs[s.key]?.content)).map(s => ({
    key: s.key,
    title: s.number ? `${chapterLabel(s.number)}: ${s.title}` : s.title,
    text: docText(docs[s.key].content, { number: s.number, label }),
    ids: citedIds(docs[s.key].content),
  }))
}

/** The whole project as one text, for a full review. */
export function projectText(sections, docs) {
  const references = referenceList(sections.flatMap(s => s.ids), docs.sources?.content?.items ?? [])
  return [...sections.map(s => `${s.title.toUpperCase()}\n\n${s.text}`), references.length ? `REFERENCES\n\n${references.join('\n')}` : ''].filter(Boolean).join('\n\n\n')
}

/** Shares `max` characters between the sections. Short ones pass on what they don't need. */
export function shareOut(sections, max) {
  let left = max
  const room = {}
  ;[...sections].sort((a, b) => a.text.length - b.text.length).forEach((s, i, all) => {
    room[s.key] = Math.min(s.text.length, Math.floor(left / (all.length - i)))
    left -= room[s.key]
  })
  return sections.map(({ key, title, text }) => {
    if (text.length <= room[key]) return { title, text }
    const cut = text.slice(0, room[key])
    return { title, text: `${cut.slice(0, Math.max(cut.lastIndexOf('. ') + 1, room[key] * 0.8))} [...]` }
  })
}
