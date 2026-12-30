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

// "Review my chapter free" on the landing page. Project setup then opens the Project
// Reviewer instead of the first step. It lasts a day, long enough to confirm an email.
const REVIEW_KEY = 'fypro_review_first'

export function saveReviewFirst() {
  try { localStorage.setItem(REVIEW_KEY, String(Date.now())) } catch { /* they start at step one */ }
}

// The link in bio page (links/) is on another address, so it asks with /signup?next=review.
export function saveReviewFirstFrom(search) {
  if (new URLSearchParams(search).get('next') === 'review') saveReviewFirst()
}

export function takeReviewFirst() {
  try {
    const saved = Number(localStorage.getItem(REVIEW_KEY))
    localStorage.removeItem(REVIEW_KEY)
    return saved > 0 && Date.now() - saved < 24 * 60 * 60 * 1000
  } catch { return false }
}
