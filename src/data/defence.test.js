import { describe, it, expect } from 'vitest'
import { countWords, trimToWords, examinerIndex, scoreBand, isWeakAnswer, whatHappensNext, nextQuestion } from './defence'

describe('defence rules', () => {
  it('counts and trims words', () => {
    expect(countWords('   ')).toBe(0)
    expect(countWords(' one  two\nthree ')).toBe(3)
    expect(trimToWords('a b c d', 3)).toBe('a b c')
    expect(trimToWords('a b ', 3)).toBe('a b ')
  })

  it('finds the examiner however the model writes the name', () => {
    expect(examinerIndex('the subject expert')).toBe(1)
    expect(examinerIndex('External Examiner')).toBe(2)
    expect(examinerIndex(undefined)).toBe(0)
  })

  it('gives a certificate band only from 7', () => {
    expect([10, 9, 7, 6, 5, 4].map(s => scoreBand(s).label)).toEqual(['Distinction', 'Distinction', 'Merit', 'Pass', 'Pass', 'Fail'])
  })

  it('treats an average of 3 or less as weak, and no scores as not weak', () => {
    expect(isWeakAnswer([{ score: 2 }, { score: 4 }])).toBe(true)
    expect(isWeakAnswer([{ score: 3 }, { score: 4 }])).toBe(false)
    expect(isWeakAnswer([])).toBe(false)
  })

  it('always ends in a score: after five answers or three weak ones', () => {
    expect(whatHappensNext({ answered: 2, weakAnswers: 2 })).toBe('next-question')
    expect(whatHappensNext({ answered: 3, weakAnswers: 3 })).toBe('stopped-early')
    expect(whatHappensNext({ answered: 5, weakAnswers: 0 })).toBe('finished')
  })

  it('asks a question once, without the reaction asking it first', () => {
    const q = 'Name one study and what it found.'
    expect(nextQuestion('You say no study has looked at Benin City, yet your only example is Malaysian, so tell me which studies you reviewed and what they found.', q)).toBe(`You say no study has looked at Benin City, yet your only example is Malaysian. ${q}`)
    expect(nextQuestion("I will not accept 'covers everything' as a gap, so name three of the studies in your Chapter Two.", q)).toBe(`I will not accept 'covers everything' as a gap. ${q}`)
    expect(nextQuestion('That is clear.', q)).toBe(`That is clear. ${q}`)
    expect(nextQuestion('Which test did you run?', q)).toBe(q)
    expect(nextQuestion('', q)).toBe(q)
  })
})
