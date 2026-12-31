// What a line that opens a chapter looks like. Used when a Word file comes in, and when a chapter is split in the editor.

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 }
const CHAPTER = /^chapter\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2}|[ivx]{1,4})\b[\s:.-]*(.*)$/i

export function chapterIn(text) {
  const m = CHAPTER.exec(text.trim())
  if (!m || text.length > 160) return null
  const word = m[1].toLowerCase()
  const number = WORDS[word] ?? ROMAN[word] ?? Number(word)
  return number >= 1 && number <= 12 ? { number, title: m[2].trim() } : null
}

// The usual chapters, in order, for files that never say "CHAPTER".
export const USUAL = [
  /^(?:general )?introduction$/i,
  /^(?:literature review|review of (?:related )?literature)$/i,
  /^(?:(?:research )?(?:methodology|methods)|materials and methods?|research design and methodology)$/i,
  /^(?:results?(?: and (?:discussions?|analysis))?|data (?:presentation|analysis)\b.*)$/i,
  /^(?:summary|conclusions?)(?:[ ,]+(?:and )?(?:summary|conclusions?|recommendations?))*$/i,
]
