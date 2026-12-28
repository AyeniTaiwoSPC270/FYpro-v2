// Used when a student doesn't know their department's total. The plan says that it was assumed.
export const ASSUMED_WORDS = 15000
// A4, 12 point, double spaced. Pictures and tables add pages on top.
export const WORDS_PER_PAGE = 275

export const pagesFor = words => Math.max(1, Math.round(words / WORDS_PER_PAGE))

/**
 * The total to plan around, or null when the number typed is too small.
 * @param {string} typed
 * @param {'words'|'pages'} unit - what the number counts
 */
export function plannedWords(typed, unit = 'words') {
  if (!String(typed).trim()) return { words: ASSUMED_WORDS, assumed: true }
  const number = parseInt(typed, 10)
  const words = unit === 'pages' ? number * WORDS_PER_PAGE : number
  return words >= 5000 ? { words, assumed: false } : null
}
