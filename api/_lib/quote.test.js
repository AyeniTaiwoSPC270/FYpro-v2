import { describe, it, expect } from 'vitest'
import { findQuote, sentences, sentenceRange } from './quote.js'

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

describe('sentences', () => {
  it('splits and joins back to the same text', () => {
    const text = 'Obi et al. (2021) saw it, e.g. in Fig. 3. It rose by 4.5% [P1]. Cost fell. [add a source: cost] Why? [your figure: n] people said so.'
    expect(sentences(text)).toEqual(['Obi et al. (2021) saw it, e.g. in Fig. 3. ', 'It rose by 4.5% [P1]. ', 'Cost fell. [add a source: cost] ', 'Why? ', '[your figure: n] people said so.'])
    expect(sentences(text).join('')).toBe(text)
  })

  it('starts a new sentence at a source that is its subject', () => {
    const text = 'Models explain why groups last. [P5] shows that members gain. [P6] finds less. Costs fell. [P2] They rose.'
    expect(sentences(text)).toEqual(['Models explain why groups last. ', '[P5] shows that members gain. ', '[P6] finds less. ', 'Costs fell. [P2] ', 'They rose.'])
  })
})

it('sentenceRange widens to whole sentences', () => {
  const text = 'One is here. Two is there. Three ends.'
  const at = (from, to) => { const r = sentenceRange(text, { from, to }); return text.slice(r.from, r.to) }
  expect(at(17, 20)).toBe('Two is there.')
  expect(at(4, 16)).toBe('One is here. Two is there.')
  expect(at(30, 35)).toBe('Three ends.')
})
