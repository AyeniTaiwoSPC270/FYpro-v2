import { describe, it, expect } from 'vitest'
import { changedSentences, isMust, joinChecks, sentenceMarks, tidyReview } from './ready.js'

const TEXT = 'Traders in Mushin rarely save. The sample is 120 traders.\nMost of them use mobile money. This proves that trust causes saving.'
const point = (title, quote, over) => ({ kind: 'problem', level: 'must', title, body: 'Why.', fix: 'Do it.', quote, ...over })
const fresh = (...comments) => ({ summary: 'Fine.', comments })
const memory = (items, text = TEXT) => ({ items, seen: sentenceMarks(text) })

describe('what changed', () => {
  it('finds new and edited sentences, and ignores renumbered citations', () => {
    const before = 'Savings rose [2]. Trust matters.'
    expect(changedSentences('Savings rose [3]. Trust matters a lot.', sentenceMarks(before))).toEqual(['Trust matters a lot.'])
    expect(changedSentences(before, sentenceMarks(before))).toEqual([])
  })
})

describe('joinChecks', () => {
  it('is ready only when nothing must be fixed', () => {
    expect(joinChecks(fresh(point('Vague', 'rarely save', { level: 'could' })), {}, TEXT)).toMatchObject({ ready: true, fixed: [] })
    expect(joinChecks(fresh(point('Too strong', 'This proves')), {}, TEXT).ready).toBe(false)
  })

  it('does not tell a student to fix something in a chapter that is ready', () => {
    expect(joinChecks({ summary: 'The aim is clear. Fix the vague word first.', comments: [] }, {}, TEXT).summary).toBe('The aim is clear.')
  })

  it('keeps an open point in the same words and reports a fixed one', () => {
    const last = memory([point('Too strong', 'This proves that trust causes saving'), point('No sample reason', 'The sample is 120 traders')])
    const text = TEXT.replace('The sample is 120 traders.', 'The sample is 120 traders, from the Yamane formula.')
    const out = joinChecks(fresh(), { last: [{ n: 1, now: 'open' }, { n: 2, now: 'fixed' }] }, text, last)
    expect(out.comments).toMatchObject([{ title: 'Too strong', still: true }])
    expect(out.fixed).toEqual(['No sample reason'])
  })

  it('does not raise a new small point in text it already passed, but does in new text', () => {
    const text = `${TEXT} Many people agree.`
    const out = joinChecks(fresh(point('Vague word', 'rarely save', { level: 'could' }), point('Vague amount', 'Many people agree', { level: 'could' }), point('Contradiction', 'Most of them use mobile money')), {}, text, memory([]))
    expect(out.comments.map(c => c.title)).toEqual(['Contradiction', 'Vague amount'])
  })

  it('does not let a late find by the logic check hold back lines it passed before', () => {
    const logic = point('Does not follow', 'This proves that trust causes saving', { logic: true })
    expect(joinChecks(fresh(logic), {}, TEXT)).toMatchObject({ ready: false, summary: 'One thing must change before this chapter is ready. Start with “Does not follow”.' })
    const again = joinChecks(fresh(logic), {}, TEXT, memory([]))
    expect(again).toMatchObject({ ready: true, summary: 'Fine.', comments: [{ level: 'could' }] })
    expect(Object.keys(again.comments[0])).not.toContain('late')
  })

  it('brings back a must the student closed without fixing it, once', () => {
    const closed = over => memory([point('Too strong', 'This proves that trust causes saving', { closed: true, ...over })])
    const open = { last: [{ n: 1, now: 'open' }] }
    expect(joinChecks(fresh(), open, TEXT, closed()).comments).toMatchObject([{ title: 'Too strong', still: true }])
    expect(joinChecks(fresh(), open, TEXT, closed()).comments[0].closed).toBeUndefined()
    expect(joinChecks(fresh(), open, TEXT, closed({ final: true }))).toMatchObject({ comments: [], ready: true })
    expect(joinChecks(fresh(), open, TEXT, closed({ level: 'could' })).comments).toEqual([])
  })

  it('works from the text when the AI forgets to answer for a point', () => {
    const last = memory([point('Too strong', 'This proves that trust causes saving'), point('Gone', 'A line that was deleted')])
    const out = joinChecks(fresh(), {}, TEXT, last)
    expect([out.comments.map(c => c.title), out.fixed]).toEqual([['Too strong'], ['Gone']])
  })

  it('never calls a chapter with an unfilled gap ready', () => {
    const text = `${TEXT} There were [your figure: number of traders] and [add a source].`
    const first = joinChecks(fresh(), {}, text)
    expect(first).toMatchObject({ ready: false, comments: [{ title: 'Fill in 2 gaps', gaps: true }] })
    expect(joinChecks(fresh(), {}, TEXT, { items: first.comments, seen: first.seen })).toMatchObject({ ready: true, fixed: ['Fill in the gaps'] })
  })

  it('leaves a repeat alone once the student has kept both paragraphs', () => {
    const repeat = { kind: 'repeat', level: 'could', title: 'Says the same thing twice', body: 'x', quote: 'Most of them use mobile money', other: 'Traders in Mushin rarely save' }
    expect(joinChecks(fresh(repeat), {}, TEXT, memory([{ ...repeat, closed: true }])).comments).toEqual([])
    expect(joinChecks(fresh(), {}, TEXT, memory([repeat])).comments).toMatchObject([{ kind: 'repeat', still: true }])
  })
})

describe('tidyReview', () => {
  const w = (title, over) => ({ title, detail: 'd', fix: 'f', level: 'must', ...over })
  const review = (weaknesses, over) => ({ grade: 'Merit', strengths: [], weaknesses, examiner_questions: [], ...over })

  it('puts must-fix first, stops at ten, and says when a draft is ready', () => {
    const out = tidyReview(review([w('Small', { level: 'could' }), ...Array.from({ length: 11 }, (_, i) => w(`Big ${i}`))]))
    expect(out.weaknesses).toHaveLength(10)
    expect(out.weaknesses[0].title).toBe('Big 0')
    expect(out.ready).toBe(false)
    expect(tidyReview(review([w('Small', { level: 'could' })])).ready).toBe(true)
    expect(tidyReview(review([], { grade: 'Fail' })).ready).toBe(false)
  })

  it('remembers the last review of the same work', () => {
    const last = { weaknesses: [w('No sample size'), w('Weak aim')] }
    const out = tidyReview(review([w('weak aim.'), w('New taste', { level: 'could' }), w('From edit', { level: 'could', from_edit: true })], { same_work: true, last: [{ n: 1, now: 'fixed' }, { n: 2, now: 'open' }] }), last)
    expect(out.weaknesses.map(x => [x.title, x.level, Boolean(x.still)])).toEqual([['Weak aim', 'must', true], ['From edit', 'could', false]])
    expect(out.fixed).toEqual(['No sample size'])
    expect(out).not.toHaveProperty('last')
    expect(out).not.toHaveProperty('same_work')
  })

  it('does not hold a draft back for a point that breaks no rule', () => {
    expect(tidyReview(review([w('Thin section', { rule: 'none' })])).ready).toBe(true)
    expect(tidyReview(review([w('Two dates', { rule: 'contradiction' })])).ready).toBe(false)
  })

  it('forgets it for a different document, and leaves a refusal alone', () => {
    expect(tidyReview(review([w('New')], { same_work: false }), { weaknesses: [w('Old')] })).toMatchObject({ weaknesses: [{ title: 'New' }], fixed: [] })
    expect(tidyReview({ relevant: false, reason: 'x' })).toEqual({ relevant: false, reason: 'x' })
  })
})

it('reads comments saved before there were levels', () => {
  expect([{ kind: 'problem' }, { kind: 'source' }, { title: 'review point' }, { kind: 'panel' }, { kind: 'good' }, { kind: 'repeat' }].map(isMust)).toEqual([true, true, true, false, false, false])
})
