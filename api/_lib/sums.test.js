import { describe, expect, it } from 'vitest'
import { checkSums, disproved, workOut } from './sums.js'

describe('workOut', () => {
  it('does the arithmetic a student would', () => {
    expect(workOut('384.16 / (1 + 383.16/3,200)')).toBeCloseTo(343.08, 2)
    expect(workOut('(1.96² × 0.5 × 0.5) ÷ 0.05²')).toBeCloseTo(384.16, 2)
    expect(workOut('400/(1+400(0.05)^2)')).toBeNull()
    expect(workOut('400/(1+400*0.05^2)')).toBe(200)
    expect(workOut('128 / 200 x 100 = 74')).toBe(64)
    expect(workOut('10 - 2 - 3')).toBe(5)
  })

  it('refuses anything that is not a sum', () => {
    for (const x of ['', '200', 'n / 2', '4 / 0', '(2 + 3', 'process.exit(1)', '2 + ', null, undefined]) expect(workOut(x)).toBeNull()
  })
})

describe('checkSums', () => {
  const point = over => ({ rule: 'wrong', level: 'must', title: 'Wrong figure', detail: 'The figure is wrong.', fix: 'Correct it.', quote: 'about 343 women', ...over })

  it('drops a point when the figure in the draft is right', () => {
    expect(checkSums([point({ working: '384.16/(1+383.16/3200)', stated: 'about 343' })])).toEqual([])
    expect(checkSums([point({ working: '167/268', stated: '62.3%' })])).toEqual([])
    expect(checkSums([point({ working: '33.3+33.3+33.3', stated: '100' })])).toEqual([])
    // The real one, which came with no working of its own.
    expect(checkSums([point({ detail: 'The correction gives 384.16 / (1 + 383.16/3,200), which is about 321, not about 343, so the stated figure is wrong.' })])).toEqual([])
  })

  it('keeps a figure that really is wrong', () => {
    const [kept] = checkSums([point({ rule: 'sum', working: '128/200*100', stated: '74', detail: '128 out of 200 is 64 per cent, not 74.' })])
    expect(kept).toMatchObject({ level: 'must', detail: '128 out of 200 is 64 per cent, not 74.' })
    expect(kept).not.toHaveProperty('working')
    expect(kept).not.toHaveProperty('stated')
  })

  it('never passes on a wrong answer of its own', () => {
    const [kept] = checkSums([point({ working: '128/200*100', stated: '74%', detail: 'It should be 68%.' })])
    expect(kept.detail).toBe('128/200*100 comes to 64, but the draft says 74%.')
  })

  it('asks the student to work it out when there is nothing to check', () => {
    expect(checkSums([point({ rule: 'sum' })])[0].fix).toBe('Correct it. Work it out yourself before you change it.')
    expect(checkSums([point()])[0].fix).toBe('Correct it.')
  })

  it('leaves other points and odd input alone', () => {
    const other = { rule: 'source', title: 'No source', detail: 'Between 2019 - 2021 it rose to 40.', quote: 'rose to 40' }
    expect(checkSums([other, null, 'x'])).toEqual([other])
    expect(checkSums(undefined)).toEqual([])
    expect(disproved({ detail: '128/200 is 64, but Chapter Five says 74.', quote: 'the other 64 owners' })).toBe(false)
  })
})
