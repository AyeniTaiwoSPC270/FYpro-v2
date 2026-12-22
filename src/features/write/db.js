// workspace_documents, through the student's own login (RLS: own rows only).
import { supabase } from '../../lib/supabase'

const COLUMNS = 'section_key, title, content, comments, version'
const TABLE_MISSING = ['42P01', 'PGRST205']

export function documentsDb(projectId, userId) {
  const mine = () => supabase.from('workspace_documents')
  const one = async key => {
    const { data, error } = await mine().select(COLUMNS).eq('project_id', projectId).eq('section_key', key).maybeSingle()
    if (error) throw error
    return data
  }
  return {
    async list() {
      const { data, error } = await mine().select(COLUMNS).eq('project_id', projectId)
      if (error && TABLE_MISSING.includes(error.code)) return null
      if (error) throw error
      return data
    },

    async save(key, doc, version) {
      const row = { title: (doc.title ?? '').slice(0, 300), content: doc.content, comments: doc.comments ?? {}, words: doc.words }
      if (version === null) {
        const { error } = await mine().insert({ ...row, project_id: projectId, user_id: userId, section_key: key, version: 1 })
        if (!error) return { version: 1 }
        if (error.code !== '23505') throw error
      } else {
        const { data, error } = await mine().update({ ...row, version: version + 1 })
          .eq('project_id', projectId).eq('section_key', key).eq('version', version).select('version')
        if (error) throw error
        if (data.length) return { version: version + 1 }
      }
      const theirs = await one(key)
      if (theirs) return { conflict: theirs }
      return this.save(key, doc, null) // the row was deleted elsewhere
    },
  }
}
