// The rules of a practice defence that the page and the server both need. No imports, so it is safe in both.

export const QUESTIONS_PER_DEFENCE = 5
export const ANSWERS_FOR_A_SCORE = 3
export const MAX_ANSWER_WORDS = 300

export function countWords(text) {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length
}

// "You named one study, so tell me what the others found": the asking belongs to the question that follows.
const ASKS = /(?:[,;]|\s+(?:and|but))\s*(?:(?:so|and|but|now|then|please)\s+)*(?:tell|name|explain|show|give|state|describe|justify|walk)\s+(?:me|us|the panel|three|two|one|how|why|what|which|exactly)\b[^.?!]*[.?!]?\s*$/i

/** What an examiner says next: their reaction, without any asking in it, then the question. */
export function nextQuestion(reaction, question) {
  const said = String(reaction ?? '').trim()
  if (!question) return said
  const comment = said.replace(ASKS, '.')
  return [comment.includes('?') ? '' : comment, question].filter(Boolean).join(' ')
}
