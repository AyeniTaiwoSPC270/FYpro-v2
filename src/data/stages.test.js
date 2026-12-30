import { describe, it, expect } from 'vitest'
import { stageReady, startFrom } from './stages'

const now = over => ({ stage: 'topic', topic: '  Mobile money among traders  ', method: '', ...over })

describe('startFrom', () => {
  it('starts at the topic check when they still need one', () => {
    expect(startFrom(now())).toEqual({ have: {}, step: 0, path: '/app' })
  })
  it('keeps an approved topic word for word and opens chapter planning', () => {
    expect(startFrom(now({ stage: 'approved', method: 'Qualitative' }))).toEqual({ have: { topic: 'Mobile money among traders' }, step: 1, path: '/app' })
  })
  it('opens the editor for work in progress, and leaves the method open when there is none', () => {
    expect(startFrom(now({ stage: 'writing' }))).toEqual({ have: { topic: 'Mobile money among traders', plan: true }, step: 3, path: '/write?start=writing' })
    expect(startFrom(now({ stage: 'corrections', method: 'Quantitative' })).have.method).toBe('Quantitative')
  })
  it('needs the topic of anyone who says they have one', () => {
    expect(stageReady(now({ topic: '' }))).toBe(true)
    expect(stageReady(now({ stage: 'writing', topic: ' ' }))).toBe(false)
  })
})
