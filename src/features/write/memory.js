// What the AI Supervisor remembers about a chapter between checks. Kept with the chapter's comments:
//   seen   = a fingerprint of every sentence it read last time
//   closed = comments the student marked as done, or that a new import replaced
//   asked  = a fingerprint of everything that was sent, so nothing is checked twice for the same answer
import { isCorrection, keepCorrections } from './corrections.js'

const MAX_CLOSED = 30
const FIELDS = ['kind', 'level', 'title', 'body', 'fix', 'quote', 'other', 'gaps']
const slim = item => Object.fromEntries(FIELDS.filter(f => item[f] !== undefined).map(f => [f, item[f]]))
const ours = comments => (comments?.items ?? []).filter(c => !isCorrection(c) && c.kind !== 'good')

/** Takes a comment off the list and remembers it. Closing one that came back a second time settles it for good. */
export function closeComment(comments, id) {
  const item = comments.items.find(c => c.id === id)
  if (!item) return comments
  const items = comments.items.filter(c => c.id !== id)
  if (isCorrection(item) || item.kind === 'good') return { ...comments, items }
  return { ...comments, items, closed: [...(comments.closed ?? []), { ...slim(item), closed: true, ...(item.still && { final: true }) }].slice(-MAX_CLOSED) }
}

/** What the next check is told about this one, or null when the chapter has not been checked before. */
export function lastCheck(comments) {
  if (!comments?.seen) return null
  return { items: [...ours(comments).map(slim), ...(comments.closed ?? [])], seen: comments.seen }
}

/** The comments after a new check. Points the student has settled for good are carried along. */
export function afterCheck(comments, next) {
  const settled = (comments?.closed ?? []).filter(c => c.final || c.level === 'could')
  return { ...keepCorrections(comments, next), ...(settled.length && { closed: settled }) }
}

/** After a new import the lines are different, so the comments come off the page. The next check still knows about them. */
export function afterImport(comments) {
  const kept = keepCorrections(comments)
  if (!comments?.seen) return kept
  return { ...kept, seen: comments.seen, closed: lastCheck(comments).items.slice(-MAX_CLOSED) }
}
