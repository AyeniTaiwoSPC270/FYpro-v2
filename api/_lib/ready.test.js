import { describe, it, expect } from 'vitest'
import { changedSentences, isMust, joinChecks, mostlyNew, rescueReview, sameWork, sentenceMarks, tidyReview } from './ready.js'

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

  it('does not keep a "sign it off" summary when only the second reader found the fault', () => {
    const second = point('Missing models', 'Most of them use mobile money', { added: true })
    const out = joinChecks(fresh(second), {}, TEXT)
    expect(out.summary).toBe('One thing must change before this chapter is ready. Start with “Missing models”.')
    expect(out.comments[0]).not.toHaveProperty('added')
  })

  it('shows what it missed the first time, without holding the chapter back for it', () => {
    const logic = point('Does not follow', 'This proves that trust causes saving', { logic: true })
    expect(joinChecks(fresh(logic), {}, TEXT)).toMatchObject({ ready: false, summary: 'One thing must change before this chapter is ready. Start with “Does not follow”.' })
    const again = joinChecks(fresh(logic), {}, TEXT, memory([]))
    expect(again).toMatchObject({ ready: true, summary: 'Fine.', comments: [{ level: 'could', late: true }] })
    expect(again.comments[0]).not.toHaveProperty('logic')
    const third = joinChecks(fresh(), { last: [{ n: 1, now: 'open' }] }, TEXT, { items: again.comments, seen: again.seen })
    expect(third).toMatchObject({ ready: true, comments: [{ late: true, still: true }] })
  })

  it('holds it back for a problem the student brought in, wherever it shows', () => {
    const text = TEXT.replace('120 traders', '150 traders')
    const clash = over => fresh(point('Two samples', 'Most of them use mobile money', over))
    expect(joinChecks(clash({ from_edit: 'The sample is 150 traders' }), {}, text, memory([]))).toMatchObject({ ready: false, comments: [{ level: 'must' }] })
    expect(joinChecks(clash({ from_edit: 'Traders in Mushin rarely save' }), {}, text, memory([])).ready).toBe(true)
    expect(joinChecks(fresh(point('Wrong number', 'The sample is 150 traders')), {}, text, memory([])).ready).toBe(false)
  })

  it('counts a change in another chapter as theirs too', () => {
    const others = [{ title: 'Chapter Three', text: 'The sample is 120 traders.' }]
    const first = joinChecks(fresh(), {}, TEXT, null, others)
    const clash = fresh(point('Two samples', 'The sample is 120 traders', { from_edit: 'The sample is 90 traders' }))
    expect(joinChecks(clash, {}, TEXT, { items: [], ...first }, [{ title: 'Chapter Three', text: 'The sample is 90 traders.' }]).ready).toBe(false)
    expect(joinChecks(clash, {}, TEXT, { items: [], ...first }, others).ready).toBe(true)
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
  it('says when a paragraph comes back in a later chapter, but only on the first review', () => {
    const para = 'Many owners bought advert slots without a plan. The price of a slot rose from N2,000 to N5,000 within the year, and owners who paid it could not say how many orders it brought them.'
    const text = `CHAPTER TWO\n${para}\nCHAPTER FIVE\n${para}`
    const [found] = tidyReview({ grade: 'Merit', weaknesses: [] }, null, { text }).weaknesses
    expect(found).toMatchObject({ title: 'Same paragraph used twice', level: 'could', quote: 'Many owners bought advert slots without a plan.' })
    expect(tidyReview({ grade: 'Merit', weaknesses: [{ title: 'Repeated paragraph', detail: 'x', rule: 'none', level: 'could' }] }, null, { text }).weaknesses).toHaveLength(1)
    expect(tidyReview({ grade: 'Merit', weaknesses: [] }, null, { text: `One.\n${para}` }).weaknesses).toEqual([])
  })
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
    const out = tidyReview(review([w('weak aim.'), w('New taste', { level: 'could' }), w('From edit', { level: 'could', from_edit: 'a line' })], { same_work: true, last: [{ n: 1, now: 'fixed' }, { n: 2, now: 'open' }] }), last)
    expect(out.weaknesses.map(x => [x.title, x.level, Boolean(x.still)])).toEqual([['Weak aim', 'must', true], ['From edit', 'could', false]])
    expect(out.fixed).toEqual(['No sample size'])
    expect(out).not.toHaveProperty('last')
    expect(out).not.toHaveProperty('same_work')
  })

  it('does not hold a draft back for a point that breaks no rule', () => {
    expect(tidyReview(review([w('Thin section', { rule: 'none' })])).ready).toBe(true)
    expect(tidyReview(review([w('Two dates', { rule: 'contradiction' })])).ready).toBe(false)
  })

  const reviewed = over => ({ grade: 'Merit', score_estimate: '66%', weaknesses: [w('Weak aim')], missing_parts: ['Scope'], seen: sentenceMarks(TEXT), ...over })

  it('locks the list after the first review', () => {
    const text = `${TEXT} Trust proves everything.`
    const out = tidyReview(review([w('Missed before', { quote: 'The sample is 120 traders' }), w('Nowhere'), w('New claim', { quote: 'Trust proves everything' })], { last: [{ n: 1, now: 'fixed' }], missing_parts: ['scope', 'Ethics'] }), reviewed(), { text })
    expect(out.weaknesses.map(x => [x.title, x.level, Boolean(x.late)])).toEqual([['New claim', 'must', false], ['Missed before', 'could', true], ['Nowhere', 'could', true]])
    expect(out).toMatchObject({ ready: false, fixed: ['Weak aim'], missing_parts: ['scope'] })
    expect(tidyReview(review([w('Missed before', { quote: 'The sample is 120 traders' })], { last: [{ n: 1, now: 'fixed' }] }), reviewed(), { text }).ready).toBe(true)
  })

  it('lifts the mark when the only thing left was a placeholder and it was filled in', () => {
    const last = reviewed({ grade: 'Pass', score_estimate: '57%', weaknesses: [w('Fill in the gap', { gaps: true })] })
    const out = tidyReview(review([], { grade: 'Pass', score_estimate: '58%', last: [{ n: 1, now: 'fixed' }] }), last, { text: `${TEXT} More.` })
    expect(out).toMatchObject({ grade: 'Merit', score_estimate: '68%', ready: true, fixed: ['Fill in the gaps'] })
    expect(out.grade_justification).toMatch(/^Up from 57%\. You fixed 1 point /)
  })

  it('lifts the mark as the must-fix points go', () => {
    const last = reviewed({ grade: 'Pass', score_estimate: '57%', weaknesses: [w('One'), w('Two'), w('Three'), w('Four')] })
    const verdicts = (...now) => now.map((n, i) => ({ n: i + 1, now: n }))
    const mark = (parsed, was = last) => { const { grade, score_estimate, grade_justification } = tidyReview(review([], { grade: 'Pass', score_estimate: '58%', grade_justification: 'AI', ...parsed }), was, { text: `${TEXT} More.` }); return [grade, score_estimate, grade_justification] }
    expect(mark({ last: verdicts('fixed', 'fixed', 'fixed', 'open') })).toEqual(['Merit', '65%', 'Up from 57%. You fixed 3 points that had to change. One thing must still change, starting with “Four”.'])
    expect(mark({ last: verdicts('fixed', 'fixed', 'fixed', 'fixed') })).toEqual(['Merit', '68%', 'Up from 57%. You fixed 4 points that had to change. Nothing that must change is left.'])
    // Nothing fixed, a small point fixed, or work the AI fails: its own mark stands. So does a higher one.
    expect(mark({ last: verdicts('open', 'open', 'open', 'open') })).toEqual(['Pass', '58%', 'AI'])
    expect(mark({ last: verdicts('fixed') }, reviewed({ grade: 'Pass', score_estimate: '57%', weaknesses: [w('One', { level: 'could' })] }))).toEqual(['Pass', '58%', 'AI'])
    expect(mark({ grade: 'Fail', score_estimate: '45%', last: verdicts('fixed', 'fixed', 'fixed', 'open') })[0]).not.toBe('Merit')
    expect(mark({ grade: 'Distinction', score_estimate: '72%', last: verdicts('fixed', 'fixed', 'fixed', 'fixed') })).toEqual(['Distinction', '72%', 'AI'])
  })

  describe('when a placeholder is still in the work', () => {
    const text = `${TEXT} Approval number SAMPLE/2026/007.`
    const said = 'It traces each failure to its stage, and states its limits honestly in Sections 4.4.4 and 5.4, so no must-level problem remains.'
    const top = over => review([], { grade: 'Distinction', score_estimate: '74%', grade_justification: said, ...over })

    it('does not call it a Distinction or say nothing is left', () => {
      const out = tidyReview(top(), null, { text })
      expect(out).toMatchObject({ grade: 'Merit', score_estimate: '68%', ready: false })
      expect(out.grade_justification).toBe('It traces each failure to its stage, and states its limits honestly in Sections 4.4.4 and 5.4. One thing must change before you submit, starting with “Fill in the gap”.')
    })
    it('leaves a lower mark alone and still says what is left', () => {
      const out = tidyReview(top({ grade: 'Merit', score_estimate: '64%', grade_justification: 'The tables add up. No serious problem is left.' }), null, { text })
      expect(out).toMatchObject({ grade: 'Merit', score_estimate: '64%', grade_justification: 'The tables add up. One thing must change before you submit, starting with “Fill in the gap”.' })
    })
    it('keeps a sentence that only sounds like it', () => {
      const line = 'Chapter One has no problem statement, and no sample size is given.'
      expect(tidyReview(top({ grade: 'Pass', score_estimate: '55%', grade_justification: line }), null, { text }).grade_justification).toBe(`${line} One thing must change before you submit, starting with “Fill in the gap”.`)
    })
    it('gives the Distinction once it is filled in', () => {
      const last = reviewed({ grade: 'Merit', score_estimate: '68%', weaknesses: [w('Fill in the gap', { gaps: true })] })
      expect(tidyReview(top({ last: [] }), last, { text: `${TEXT} More.` })).toMatchObject({ grade: 'Distinction', score_estimate: '74%', grade_justification: said, ready: true })
    })
    it('does not take back a Distinction it gave before for the same work', () => {
      const last = reviewed({ grade: 'Distinction', score_estimate: '74%', seen: sentenceMarks(text), weaknesses: [w('Fill in the gap', { gaps: true })] })
      expect(tidyReview(top(), last, { text })).toMatchObject({ grade: 'Distinction', score_estimate: '74%', ready: false })
    })
  })

  it('drops a point about a sum that was right, and what it said about the mark', () => {
    const wrong = w('Correction miscalculated', { rule: 'wrong', working: '384.16/(1+383.16/3200)', stated: '343' })
    expect(tidyReview(review([wrong], { score_estimate: '63%', grade_justification: 'The correction is miscalculated.' }))).toMatchObject({ weaknesses: [], ready: true, grade_justification: 'Nothing that must change is left.' })
  })

  it('does not list an open point again under another name', () => {
    const open = w('ANOVA results never reported', { detail: 'Section 3.5 promises a two-way ANOVA but Chapter Four gives no p-value.' })
    const again = { ...open, title: 'ANOVA results not reported', detail: 'Section 3.5 says a two-way ANOVA was applied, but Section 4.3 gives no p-value.' }
    const out = tidyReview(review([again], { last: [{ n: 1, now: 'open' }] }), reviewed({ weaknesses: [open] }), { text: TEXT })
    expect(out.weaknesses.map(x => x.title)).toEqual([open.title])
    // A must is never hidden behind a small point.
    expect(tidyReview(review([again], { last: [{ n: 1, now: 'open' }] }), reviewed({ weaknesses: [{ ...open, level: 'could' }] }), { text: TEXT }).weaknesses).toHaveLength(2)
  })

  it('keeps the finished part of a review that ran out of room', () => {
    const full = JSON.stringify(review([w('One', { detail: 'It says "a { b" here.' }), w('Two')], { missing_parts: [], strengths: [{ title: 's', detail: 'd' }] }))
    const order = JSON.stringify({ grade: 'Merit', weaknesses: JSON.parse(full).weaknesses, missing_parts: [], strengths: [{ title: 's', detail: 'd' }], examiner_questions: [{ question: 'Why?' }] })
    expect(rescueReview(order.slice(0, order.indexOf('"Why')))).toMatchObject({ grade: 'Merit', weaknesses: [{ title: 'One' }, { title: 'Two' }], strengths: [{ title: 's' }], examiner_questions: [], cut_short: true })
    expect(rescueReview(order.slice(0, order.indexOf('"Two"')))).toMatchObject({ weaknesses: [{ title: 'One' }], strengths: [] })
    expect(rescueReview(order.slice(0, order.indexOf('"One"')))).toBeNull()
    expect(rescueReview('')).toBeNull()
    // Never "Ready" on half a list.
    const soft = order.replaceAll('"must"', '"could"')
    expect(rescueReview(soft.slice(0, soft.indexOf('"Two"')))).toBeNull()
    expect(rescueReview(soft.slice(0, soft.indexOf('"Why')))).not.toBeNull()
  })

  it('never lowers the score unless the student brought in a new fault', () => {
    const text = `${TEXT} Trust proves everything.`
    const lower = { score_estimate: '58%', grade: 'Pass', last: [{ n: 1, now: 'fixed' }] }
    expect(tidyReview(review([], lower), reviewed({ grade: 'Distinction', score_estimate: '72%' }), { text })).toMatchObject({ grade: 'Distinction', score_estimate: '72%' })
    expect(tidyReview(review([w('New claim', { quote: 'Trust proves everything' })], lower), reviewed(), { text })).toMatchObject({ grade: 'Pass', score_estimate: '58%' })
    expect(tidyReview(review([], { ...lower, score_estimate: '71%', grade: 'Distinction' }), reviewed(), { text }).score_estimate).toBe('71%')
  })

  it('adds what the second reader found, and only keeps quotes that are really there', () => {
    const out = tidyReview(review([w('A', { quote: 'not in the work' })]), null, { text: TEXT, missed: [{ rule: 'sum', title: 'Wrong total', body: 'b', fix: 'f', quote: 'The sample is 120 traders' }] })
    expect(out.weaknesses).toMatchObject([{ title: 'A', quote: '' }, { title: 'Wrong total', detail: 'b', level: 'must', quote: 'The sample is 120 traders' }])
  })

  it('tells a new version from a different piece of work', () => {
    expect(sameWork(`${TEXT} One more line.`, sentenceMarks(TEXT))).toBe(true)
    expect(sameWork('Concrete was cured in water. Cubes were crushed.', sentenceMarks(TEXT))).toBe(false)
    expect([mostlyNew(TEXT, []), mostlyNew(TEXT, sentenceMarks(TEXT))]).toEqual([true, false])
  })

  it('forgets it for a different document, and leaves a refusal alone', () => {
    expect(tidyReview(review([w('New')], { same_work: false }), { weaknesses: [w('Old')] })).toMatchObject({ weaknesses: [{ title: 'New' }], fixed: [] })
    expect(tidyReview({ relevant: false, reason: 'x' })).toEqual({ relevant: false, reason: 'x' })
  })
})

it('reads comments saved before there were levels', () => {
  expect([{ kind: 'problem' }, { kind: 'source' }, { title: 'review point' }, { kind: 'panel' }, { kind: 'good' }, { kind: 'repeat' }].map(isMust)).toEqual([true, true, true, false, false, false])
})

describe('what counts as fixed', () => {
  const old = 'The sample is 120 traders. No test was used. Trust matters here.'
  const last = { grade: 'Pass', score_estimate: '54%', seen: sentenceMarks(old), weaknesses: [{ title: 'No test named', detail: 'Two places disagree.', level: 'must', quote: 'No test was used.' }] }
  const again = (text, verdict) => tidyReview({ grade: 'Pass', score_estimate: '55%', weaknesses: [], last: [{ n: 1, ...verdict }] }, last, { text })
  it('is not enough for the AI to say so when nothing about it changed', () => {
    const out = again(`${old} We asked 12 people more.`, { now: 'fixed', by: '' })
    expect(out.fixed).toEqual([])
    expect(out.weaknesses[0]).toMatchObject({ title: 'No test named', detail: 'Two places disagree.', still: true })
    expect(again(`${old} We asked 12 people more.`, { now: 'fixed', by: 'Trust matters here.' }).fixed).toEqual([])
  })
  it('counts when the line changed, went, or was settled by a new line somewhere else', () => {
    expect(again('The sample is 120 traders. A t-test was used. Trust matters here.', { now: 'fixed', by: '' }).fixed).toEqual(['No test named'])
    expect(again(`${old} The other section now says so too.`, { now: 'fixed', by: 'The other section now says so too.' }).fixed).toEqual(['No test named'])
    expect(again('The sample is 120 traders. No test was used.', { now: 'fixed', by: 'removed: Trust matters here.' }).fixed).toEqual(['No test named'])
    expect(again(old, { now: 'fixed' }).fixed).toEqual(['No test named'])
  })
  it('says what is left when part of it was fixed', () => {
    const left = 'Section 3.7 still says no test was used.'
    expect(again('The sample is 120 traders. A t-test was used. Trust matters here.', { now: 'open', quote: 'Trust matters here.', left }).weaknesses[0].detail).toBe(`Part of this is fixed. ${left}`)
    expect(again(old, { now: 'open', left }).weaknesses[0].detail).toBe('Two places disagree.')
  })
})

describe('the summary', () => {
  it('never gives another number than the list', () => {
    const three = ['One', 'Two', 'Three'].map((t, i) => point(t, ['Traders in Mushin rarely save.', 'The sample is 120 traders.', 'Most of them use mobile money.'][i]))
    const out = joinChecks({ summary: 'The method is clear. Two things must be fixed first: the sample and the aim. Fix those two, then the rest.', comments: three }, {}, TEXT)
    expect(out.summary).toBe('The method is clear. 3 things must change before this chapter is ready. Start with “One”.')
    expect(joinChecks({ summary: 'The design is now stated, which closes two earlier gaps. There are still two must-fix gaps: the aim and the sample.', comments: three }, {}, TEXT).summary)
      .toBe('The design is now stated, which closes two earlier gaps. 3 things must change before this chapter is ready. Start with “One”.')
    expect(joinChecks({ summary: 'The aim is not clear. Fix it first.', comments: three }, {}, TEXT).summary).toBe('The aim is not clear. Fix it first.')
  })
})

describe('placeholders in a project review', () => {
  const work = ref => `Traders in Lagos were asked about saving. Ethical approval was given with the number ${ref} before any data were collected. The results are in Chapter Four.`
  const review = (weaknesses = [], more = {}) => ({ grade: 'Merit', score_estimate: '64%', weaknesses, strengths: [], ...more })
  it('are a must, whatever the AI said about them', () => {
    const quote = 'Ethical approval was given with the number SAMPLE/2026/014 before any data were collected.'
    const out = tidyReview(review([{ title: 'Approval number unclear', detail: 'It looks odd.', level: 'could', rule: 'none', quote }]), null, { text: work('SAMPLE/2026/014') })
    expect(out.ready).toBe(false)
    expect(out.weaknesses).toHaveLength(1)
    expect(out.weaknesses[0]).toMatchObject({ title: 'Fill in the gap', level: 'must', gaps: true, quote: 'SAMPLE/2026/014' })
    expect(out.weaknesses[0].detail).toContain('“SAMPLE/2026/014” is a placeholder')
  })
  it('stay until the real detail is in, and are then listed as fixed', () => {
    const first = tidyReview(review(), null, { text: work('SAMPLE/2026/014') })
    const same = { same_work: true, last: [{ n: 1, now: 'fixed', by: 'removed' }] }
    const still = tidyReview(review([], same), first, { text: work('SAMPLE/2026/014') })
    expect(still).toMatchObject({ ready: false, fixed: [] })
    expect(still.weaknesses).toHaveLength(1)
    expect(tidyReview(review([], same), first, { text: work('UI/EC/26/0412') })).toMatchObject({ ready: true, fixed: ['Fill in the gaps'], weaknesses: [] })
  })
})
