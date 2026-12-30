import { describe, expect, it } from 'vitest'
import { findPlaceholders } from './placeholders.js'

const words = text => findPlaceholders(text).map(p => p.words)

describe('findPlaceholders', () => {
  it('finds words that were only holding a place', () => {
    expect(words('Approval was given (SAMPLE/2026/014) by the committee.')).toEqual(['SAMPLE/2026/014'])
    expect(words('Approval number UI/EC/XXX/2026 was issued.')).toEqual(['UI/EC/XXX/2026'])
    expect(words('Ref XX/14, SAMPLE/014.')).toEqual(['XX/14', 'SAMPLE/014'])
    expect(words('The study took place at XXX Hospital. Call 0803 xxx xxxx.')).toEqual(['XXX', 'xxx', 'xxxx'])
    expect(words('Signed by [Insert name here] and (insert your supervisor name here).')).toEqual(['[Insert name here]', 'insert your supervisor name here'])
    expect(words('[your figure: sample size], [Write your dedication here], TBD, Lorem ipsum dolor')).toEqual(['[your figure: sample size]', '[Write your dedication here]', 'TBD', 'Lorem ipsum'])
  })
  it('leaves ordinary writing alone', () => {
    for (const text of [
      'Sample 1 and SAMPLE A were cut from the plate. SAMPLE-1 failed first.', 'The SAMPLE/CONTROL ratio was 2.', 'Lagos Journal, Volume XXX, pages 1-9. Vol. XXX.',
      'MATRIC NUMBER: ....................', 'Name: ______', 'She said "[the economy] is weak" [2, 3].', 'Users insert the card here to pay.', 'An example/sample question is in Appendix A.',
      'See https://example.com/sample/2026/014.', 'Sizes ran from S to XXXL. The XX/XY ratio was equal.', 'Tuberculosis (TB) was common. [enters the room]',
    ]) expect(words(text), text).toEqual([])
  })
})
