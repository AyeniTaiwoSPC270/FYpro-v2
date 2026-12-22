import { describe, it, expect } from 'vitest'
import { findQuote } from './quote.js'

const text = 'Traders in Mushin handle cash daily.  “Many of them” do not\nsave regularly — this is a problem.'
const cut = (quote) => { const r = findQuote(text, quote); return r && text.slice(r.from, r.to) }

describe('findQuote', () => {
  it('finds an exact quote', () => {
    expect(cut('handle cash daily')).toBe('handle cash daily')
  })
  it('ignores case, curly quotes, line breaks, double spaces and dash style', () => {
    expect(cut('daily. "many of them" do not save')).toBe('daily.  “Many of them” do not\nsave')
    expect(cut('regularly - this is')).toBe('regularly — this is')
  })
  it('ignores quote marks wrapped around the quote', () => {
    expect(cut('"Traders in Mushin"')).toBe('Traders in Mushin')
  })
  it('returns null for words that are not there, or almost nothing', () => {
    expect(findQuote(text, 'Traders in Oshodi')).toBeNull()
    expect(findQuote(text, 'a')).toBeNull()
    expect(findQuote(text, undefined)).toBeNull()
  })
})
