import { describe, it, expect } from 'vitest'
import { plannedWords, pagesFor, ASSUMED_WORDS } from './words.js'

describe('plannedWords', () => {
  it('assumes a total when the box is left empty, and says it did', () => {
    expect(plannedWords('')).toEqual({ words: ASSUMED_WORDS, assumed: true })
    expect(plannedWords('  ')).toEqual({ words: 15000, assumed: true })
  })
  it('uses what the student typed', () => {
    expect(plannedWords('12000')).toEqual({ words: 12000, assumed: false })
  })
  it('refuses a number that is too small to plan', () => {
    expect(plannedWords('300')).toBeNull()
    expect(plannedWords('0')).toBeNull()
  })
  it('takes pages too, for students who only know the page count', () => {
    expect(plannedWords('60', 'pages')).toEqual({ words: 16500, assumed: false })
    expect(plannedWords('10', 'pages')).toBeNull()
    expect(pagesFor(15000)).toBe(55)
  })
})
