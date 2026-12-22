const KEY = 'fypro_draft_topic'

export function saveDraftTopic(topic) {
  const text = topic.trim().slice(0, 300)
  if (!text) return
  try { localStorage.setItem(KEY, text) } catch { /* private window: the student types it again */ }
}

export function readDraftTopic() {
  try { return localStorage.getItem(KEY) || '' } catch { return '' }
}

export function clearDraftTopic() {
  try { localStorage.removeItem(KEY) } catch { /* nothing was stored */ }
}
