export const PANEL = [
  { name: 'The Methodologist',      short: 'Methodologist',     line: 'Questions how you got your data and why you chose that method.' },
  { name: 'The Subject Expert',     short: 'Subject Expert',    line: 'Checks that you know the theory and the papers you cite.' },
  { name: 'The External Examiner',  short: 'External Examiner', line: 'Asks what is new here and if your conclusions hold up.' },
]

export const QUESTIONS_PER_DEFENCE = 5
export const ANSWERS_FOR_A_SCORE = 3
export const MIN_ANSWER_WORDS = 15
export const MAX_ANSWER_WORDS = 300
export const CERTIFICATE_SCORE = 7

const WEAK_AVERAGE = 3
const WEAK_ANSWERS_ALLOWED = 3

export function countWords(text) {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length
}

export function trimToWords(text, max = MAX_ANSWER_WORDS) {
  return countWords(text) > max ? text.trim().split(/\s+/).slice(0, max).join(' ') : text
}

// The model does not always write an examiner's name the same way.
export function examinerIndex(name) {
  const n = (name || '').toLowerCase()
  if (n.includes('subject')) return 1
  if (n.includes('external')) return 2
  return 0
}

// One set of bands for the results, past defences and the certificate.
export function scoreBand(score) {
  if (score >= 9) return { label: 'Distinction', tone: 'good' }
  if (score >= CERTIFICATE_SCORE) return { label: 'Merit', tone: 'good' }
  if (score >= 5) return { label: 'Pass', tone: 'mid' }
  return { label: 'Fail', tone: 'bad' }
}

export function isWeakAnswer(scores) {
  if (!scores?.length) return false
  return scores.reduce((sum, s) => sum + (s.score ?? 0), 0) / scores.length <= WEAK_AVERAGE
}

export function whatHappensNext({ answered, weakAnswers }) {
  if (weakAnswers >= WEAK_ANSWERS_ALLOWED) return 'stopped-early'
  if (answered >= QUESTIONS_PER_DEFENCE) return 'finished'
  return 'next-question'
}
