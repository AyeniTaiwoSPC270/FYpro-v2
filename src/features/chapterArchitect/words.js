// Used when a student doesn't know their department's total. The plan says that it was assumed.
export const ASSUMED_WORDS = 15000

/** The total to plan around, or null when the number typed is too small. */
export function plannedWords(typed) {
  if (!String(typed).trim()) return { words: ASSUMED_WORDS, assumed: true }
  const words = parseInt(typed, 10)
  return words >= 5000 ? { words, assumed: false } : null
}
