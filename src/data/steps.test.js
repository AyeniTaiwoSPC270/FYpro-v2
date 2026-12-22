import { describe, it, expect } from 'vitest'
import { STEPS, canOpenStep, nextStepIndex, stepNumber } from './steps'

const done = (...idx) => STEPS.map((_, i) => idx.includes(i))

describe('project steps', () => {
  it('opens planning steps in order and always opens the reviewer and simulator', () => {
    expect(STEPS.map((_, i) => canOpenStep(done(), i))).toEqual([true, false, false, true, true])
    expect(canOpenStep(done(0), 1)).toBe(true)
    expect(canOpenStep(done(0), 2)).toBe(false)
  })

  it('points at the first unfinished step, or practice when everything is done', () => {
    expect(nextStepIndex(done())).toBe(0)
    expect(nextStepIndex(done(0, 1, 4))).toBe(2)
    expect(nextStepIndex(done(0, 1, 2, 3, 4))).toBe(4)
  })

  it('numbers a saved step and falls back to the first for an unknown one', () => {
    expect(stepNumber('project_reviewer')).toBe(4)
    expect(stepNumber('writing_planner')).toBe(1)
  })
})
