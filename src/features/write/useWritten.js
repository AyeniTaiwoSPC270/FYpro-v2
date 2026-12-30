import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { countWords } from './doc.js'
import { isPageKey } from './endMatter.js'
import { projectText, writtenSections } from './reading.js'
import { findQuote } from '../../../api/_lib/quote.js'

// Matches the prefix useWriting gives the store.
const devicePrefix = (projectId, userId) => `fypro_write:${userId}:${projectId}:`

/** Copies kept on this device that the database doesn't have yet. */
function deviceCopies(projectId, userId, storage = localStorage) {
  const prefix = devicePrefix(projectId, userId)
  const found = {}
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i)
    if (!name?.startsWith(prefix)) continue
    try { found[name.slice(prefix.length)] = JSON.parse(storage.getItem(name)) } catch { /* unreadable */ }
  }
  return found
}

/**
 * The student's writing in this project. `written` is null while loading, then a list
 * of sections, empty when nothing is written or it can't be read. `sectionWith` finds the section a quote is in.
 */
export function useWritten(projectId, userId, planned) {
  const [docs, setDocs] = useState(null)
  useEffect(() => {
    if (!projectId || !userId) return
    let cancelled = false
    supabase.from('workspace_documents').select('section_key, title, content').eq('project_id', projectId).then(({ data }) => {
      if (cancelled) return
      const saved = Object.fromEntries((data ?? []).map(r => [r.section_key, r]))
      setDocs({ ...saved, ...deviceCopies(projectId, userId) })
    })
    return () => { cancelled = true }
  }, [projectId, userId])
  const written = docs && writtenSections(planned, docs)
  return { written, text: () => (written ? projectText(written, docs) : ''), sectionWith: quote => (quote ? written?.find(s => findQuote(s.text, quote)) ?? null : null) }
}

/** How many words are written in all, without downloading the chapters. Null while loading. */
export function useWordTotal(projectId, userId) {
  const [total, setTotal] = useState(null)
  useEffect(() => {
    if (!projectId || !userId) return
    let cancelled = false
    const rows = () => supabase.from('workspace_documents')
    Promise.all([
      rows().select('section_key, words').eq('project_id', projectId),
      rows().select('content').eq('project_id', projectId).eq('section_key', 'settings').maybeSingle(),
    ]).then(([{ data }, settings]) => {
      if (cancelled) return
      const removed = (settings.data?.content?.removed ?? []).map(r => `chapter-${r.n}`)
      const words = Object.fromEntries((data ?? []).map(r => [r.section_key, r.words]))
      for (const [key, copy] of Object.entries(deviceCopies(projectId, userId))) words[key] = countWords(copy.content)
      // The certification and other pages aren't the student's own writing.
      setTotal(Object.entries(words).reduce((sum, [key, n]) => sum + (isPageKey(key) || removed.includes(key) ? 0 : n), 0))
    })
    return () => { cancelled = true }
  }, [projectId, userId])
  return total
}
