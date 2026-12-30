// The topic a student typed but hasn't checked yet. The database only holds a topic once it has
// been checked, so without this a signed-in student loses theirs on a reload.
const KEY = 'fypro_autosave_rough_topic'

export function saveRoughTopic(projectId, topic) {
  try { localStorage.setItem(KEY, JSON.stringify({ project: projectId ?? '', topic })) } catch { /* private window */ }
}

/** @param {{ orUnclaimed?: boolean }} [options] - also take one typed before there was any project */
export function readRoughTopic(projectId, { orUnclaimed = false } = {}) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!saved) return ''
    return saved.project === (projectId ?? '') || (orUnclaimed && saved.project === '') ? saved.topic : ''
  } catch { return '' }
}
