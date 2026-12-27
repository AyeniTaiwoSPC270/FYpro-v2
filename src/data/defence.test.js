import { describe, it, expect } from 'vitest'
import { countWords, trimToWords, examinerIndex, scoreBand, isWeakAnswer, whatHappensNext, nextQuestion, withExaminerMarks } from './defence'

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

describe('withExaminerMarks', () => {
  const said = [{ examiner: 'The Methodologist', verdict: 'Ready.', overall_score: 3 }, { examiner: 'The External Examiner', verdict: 'Ready.', overall_score: 5 }]
  const marks = (m, x) => [{ examiner: 'The Methodologist', score: m }, { examiner: 'External Examiner', score: x }]
  it('is the average of the marks the student saw, not a new one', () => {
    expect(withExaminerMarks(said, [marks(7, 8), marks(8, 8), null, marks(8, 6)]).map(v => v.overall_score)).toEqual([8, 7])
  })
  it('keeps what came back when no answer was marked', () => {
    expect(withExaminerMarks(said, [])).toEqual(said)
    expect(withExaminerMarks(undefined, [])).toEqual([])
  })
})
