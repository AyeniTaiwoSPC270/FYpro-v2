import { countWords, MAX_ANSWER_WORDS, QUESTIONS_PER_DEFENCE } from '../../api/_lib/defence-rules.js'

export { ANSWERS_FOR_A_SCORE, countWords, MAX_ANSWER_WORDS, nextQuestion, QUESTIONS_PER_DEFENCE } from '../../api/_lib/defence-rules.js'

export const PANEL = [
  { name: 'The Methodologist',      short: 'Methodologist',     line: 'Questions how you got your data and why you chose that method.' },
  { name: 'The Subject Expert',     short: 'Subject Expert',    line: 'Checks that you know the theory and the papers you cite.' },
  { name: 'The External Examiner',  short: 'External Examiner', line: 'Asks what is new here and if your conclusions hold up.' },
]

export const MIN_ANSWER_WORDS = 15
export const CERTIFICATE_SCORE = 7

const WEAK_AVERAGE = 3
const WEAK_ANSWERS_ALLOWED = 3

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

/** Each examiner's own mark for the whole defence: the average of what they gave the answers. */
export function withExaminerMarks(verdicts, answers) {
  return (verdicts ?? []).map(v => {
    const marks = answers.flatMap(a => a ?? []).filter(s => examinerIndex(s.examiner) === examinerIndex(v.examiner) && Number.isFinite(s.score)).map(s => s.score)
    return marks.length ? { ...v, overall_score: Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) } : v
  })
}

export function whatHappensNext({ answered, weakAnswers }) {
  if (weakAnswers >= WEAK_ANSWERS_ALLOWED) return 'stopped-early'
  if (answered >= QUESTIONS_PER_DEFENCE) return 'finished'
  return 'next-question'
}
