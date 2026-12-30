// The student's own supervisor's corrections. They live beside the AI Supervisor's comments, chapter by chapter,
// but only the student ever clears them.

export const isCorrection = c => c.kind === 'supervisor'

/** A chapter's comments after a new check or a new import: the corrections stay, the rest is replaced. */
export const keepCorrections = (comments, next = {}) => {
  const kept = (comments?.items ?? []).filter(isCorrection)
  const items = [...kept, ...(next.items ?? [])]
  return items.length ? { ...next, items } : next
}

/**
 * Sorts new corrections into their chapters. One that is already there word for word is not added twice.
 * @param {object[]} corrections - from the server, each with the key of its chapter
 * @param {(key: string) => object|undefined} commentsOf
 * @returns {{ key: string, comments: object, added: number }[]} chapters that gained something, in the order they were met
 */
export function placeCorrections(corrections, commentsOf, newId = () => crypto.randomUUID()) {
  const byChapter = new Map()
  for (const { chapter, ...c } of corrections) byChapter.set(chapter, [...(byChapter.get(chapter) ?? []), c])
  return [...byChapter].map(([key, list]) => {
    const before = commentsOf(key) ?? {}
    const items = before.items ?? []
    const fresh = list.filter(c => !items.some(i => isCorrection(i) && !i.done && i.original === c.original && i.title === c.title))
    return { key, added: fresh.length, comments: { ...before, items: [...items.filter(isCorrection), ...fresh.map(c => ({ ...c, cannot: c.cannot || undefined, draft: c.draft || undefined, id: newId() })), ...items.filter(i => !isCorrection(i))] } }
  }).filter(p => p.added > 0)
}
