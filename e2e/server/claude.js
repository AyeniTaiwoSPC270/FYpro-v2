// Stands in for Claude. The answers are fixed, so a failing test is never the AI having a bad day.
import { REASONING_SYSTEM, SECOND_READER_SYSTEM } from '../../api/_lib/ai-prompts.js'

export const TOPIC = 'Mobile money use and savings habits among market traders in Mushin, Lagos'
export const WRONG_LINE = 'The sample of 120 traders was drawn from a population of 90 traders.'

const topicCheck = {
  verdict: 'Researchable', verdict_reason: 'It names one group, one place and one thing to measure.', refined_topic: TOPIC,
  refined_explanation: 'You can collect this with a questionnaire in a week.', problems: [], alternatives: [],
}
const weakSpots = { flags: ['No reason for the sample', 'No pilot study', 'Old sources'].map(title => ({ title, severity: 'Serious', description: 'You have not said why.', likely_question: 'Why?', advice: 'Have one clear reason ready.' })) }
const EXAMINERS = ['The Methodologist', 'The Subject Expert', 'The External Examiner']
const question = n => `Question ${n}: why did you choose traders in Mushin?`
const opening = { panel_intro: 'Good morning. We have read your project.', opening_examiner: EXAMINERS[0], question: question(1) }
// A student who says "I don't know" should be marked down, so the tests can fail a defence too.
const mark = answer => (/i don.t know/i.test(answer) ? 2 : 8)
const afterAnswer = (answer, next) => ({
  scores: EXAMINERS.map(examiner => ({ examiner, score: mark(answer), score_label: mark(answer) > 5 ? 'Merit' : 'Fail', score_reasoning: mark(answer) > 5 ? 'You gave a reason and an example.' : 'You did not answer.' })),
  next_examiner: EXAMINERS[(next - 1) % 3], next_examiner_reaction: 'Thank you.', next_question: question(next),
})
const verdict = {
  verdicts: EXAMINERS.map(examiner => ({ examiner, overall_score: 8, verdict: 'You knew your own work.' })), panel_score: 8, panel_verdict: 'You defended your choices well.',
  gaps: ['Say why you did not use interviews.'], strengths: ['You explained your sample.'], final_advice: 'Practise your opening once more.',
}
const chapterCheck = text => (text.includes(WRONG_LINE)
  ? {
    summary: 'The chapter is clear. Fix the sample size first.', last: [], repeats: [],
    comments: [{ quote: WRONG_LINE, kind: 'problem', rule: 'contradiction', level: 'must', title: 'Sample too big', body: 'You cannot choose 120 traders out of 90.', fix: 'Check both numbers.' }],
  }
  : { summary: 'The chapter says what was studied and why.', last: [], repeats: [], comments: [] })

const words = message => (typeof message.content === 'string' ? message.content : message.content.map(part => part.text ?? '').join('\n'))

/** @returns {object | null} the JSON Claude would write, or null when these tests have no answer for that prompt */
export function claudeSays({ system, messages }) {
  const prompt = typeof system === 'string' ? system : system.map(part => part.text).join('\n')
  const said = messages.map(words)
  if (prompt === REASONING_SYSTEM) return { comments: [] }
  if (prompt === SECOND_READER_SYSTEM) return { points: [] }
  if (prompt.includes('"refined_topic"')) return topicCheck
  if (prompt.startsWith('You are a strict external examiner')) return weakSpots
  if (prompt.includes('three-person examination panel')) {
    if (messages.length === 1) return opening
    if (said.at(-1).includes('panel_verdict')) return verdict
    return afterAnswer(said.at(-1), (messages.length + 1) / 2)
  }
  if (prompt.includes('"repeats"')) return chapterCheck(said.at(-1))
  return null
}
