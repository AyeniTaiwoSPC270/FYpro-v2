import { describe, it, expect } from 'vitest'
import { isNearCopy, nearCopies } from './repeats.js'

const one = 'Aluminium alloys are chosen for engines because they combine low density with useful strength, and scrap engines are a cheap source of the metal for local foundries in Lagos.'
const same = 'Aluminium alloys are chosen for car engines because they combine low density with useful strength, and scrap engines are a cheap source of metal for local foundries in Lagos (Bello, 2020).'
const other = 'The ageing temperature decides how fine the precipitates are, and a temperature that is too high makes them coarse, which lowers the hardness that the alloy can reach.'

describe('near copies', () => {
  it('pairs a paragraph with its earlier copy, whatever it cites', () => {
    expect(nearCopies([one, other, same, one])).toEqual([{ first: 0, second: 2 }, { first: 0, second: 3 }])
    expect(isNearCopy(one, other)).toBe(false)
  })
  it('ignores short lines, which often match by chance', () => {
    expect(nearCopies(['The study was carried out in Lagos.', 'The study was carried out in Lagos.', '', undefined])).toEqual([])
  })
})
