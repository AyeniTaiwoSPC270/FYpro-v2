import { describe, it, expect } from 'vitest'
import { keepCheck, knownAnswer } from './lastCheck.js'

const answer = { verdict: 'Needs Refinement', verdict_reason: 'Too wide.', problems: ['No place'], refined_topic: 'Mobile Money and Savings among Traders in Mushin Market', refined_explanation: 'It names a place.', alternatives: [{ topic: 'Trust in POS Agents in Yaba', explanation: 'Small.' }], papers: [{ title: 'P' }] }
const last = keepCheck(answer, 'mobile money', null)

describe('topic check memory', () => {
  it('passes the wording FYPro suggested, whatever the capitals and full stops', () => {
    expect(knownAnswer('mobile money and savings among traders in Mushin market.', last)).toMatchObject({ verdict: 'Researchable', problems: [], refined_topic: 'mobile money and savings among traders in Mushin market.', papers: [{ title: 'P' }] })
    expect(knownAnswer('Trust in POS Agents in Yaba', last)).toMatchObject({ verdict: 'Researchable', refined_explanation: 'Small.', papers: [] })
  })

  it('gives the same answer for the same words, and checks anything else', () => {
    expect(knownAnswer('Mobile money', last)).toBe(last)
    expect(knownAnswer('Mobile money and savings among traders', last)).toBeNull()
    expect(knownAnswer('Mobile money', { verdict: 'Researchable', refined_topic: 'Mobile money' })).toBeNull()
  })

  it('still knows older suggestions after other topics are checked', () => {
    const next = keepCheck({ verdict: 'Not Suitable', refined_topic: 'Something else' }, 'crypto', last)
    expect(knownAnswer(answer.refined_topic, next)?.verdict).toBe('Researchable')
  })
})
