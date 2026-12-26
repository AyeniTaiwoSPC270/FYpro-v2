import { describe, it, expect } from 'vitest'
import { addSources, citer, plainReference, sourceId, splitName } from './sources.js'

const article = { id: 'a', type: 'article', title: 'Mobile money and savings', authors: ['Adaeze N. Okonkwo', 'Kofi Mensah'], year: 2021, venue: 'Journal of African Finance', volume: '12', issue: '3', pages: '10-24', doi: '10.1000/a1' }
const book = { id: 'b', type: 'book', title: 'Research Methods', authors: ['Tunde Bello', 'Ada Obi', 'Ngozi Eze', 'Femi Ade'], year: 2019, publisher: 'Spectrum Books' }
const site = { id: 'w', type: 'website', title: 'Payment statistics', authors: ['Central Bank of Nigeria'], year: 2023, url: 'https://www.cbn.gov.ng/stats', accessed: '2027-01-03' }
const thesis = { id: 't', type: 'thesis', title: 'Trust in agents', authors: ['Musa Ibrahim'], year: 2020, publisher: 'University of Lagos' }
const lib = [article, book, site, thesis]
const all = ['b', 'a', 'w', 't']
const refs = style => citer(lib, all, style).references.map(plainReference)

describe('names', () => {
  it('handles both orders, particles, initials and organisations', () => {
    expect(splitName('Okonkwo, Adaeze N.')).toEqual({ surname: 'Okonkwo', initials: 'A. N.' })
    expect(splitName('Jean-Paul van der Berg')).toEqual({ surname: 'van der Berg', initials: 'J.-P.' })
    expect(splitName('World Health Organization').surname).toBe('World Health Organization')
    expect(splitName('Ministry of Health, Nigeria').surname).toBe('Ministry of Health, Nigeria')
  })
})

describe('APA', () => {
  const { label } = citer(lib, all, 'apa')
  it('cites in brackets and in the sentence', () => {
    expect(label('a')).toBe('(Okonkwo & Mensah, 2021)')
    expect(label('a', true)).toBe('Okonkwo and Mensah (2021)')
    expect(label('a,b')).toBe('(Bello et al., 2019; Okonkwo & Mensah, 2021)')
    expect(label('gone')).toBe('(source missing)')
  })
  it('writes the list in alphabetical order', () => {
    expect(refs('apa')).toEqual([
      'Bello, T., Obi, A., Eze, N., & Ade, F. (2019). Research Methods. Spectrum Books.',
      'Central Bank of Nigeria. (2023). Payment statistics. https://www.cbn.gov.ng/stats',
      'Ibrahim, M. (2020). Trust in agents [Thesis, University of Lagos].',
      'Okonkwo, A. N., & Mensah, K. (2021). Mobile money and savings. Journal of African Finance, 12(3), 10–24. https://doi.org/10.1000/a1',
    ])
  })
  it('puts the journal and volume in italics, not the article', () => {
    expect(citer(lib, ['a'], 'apa').references[0].filter(p => p.i).map(p => p.i)).toEqual(['Journal of African Finance', '12'])
  })
})

describe('Harvard', () => {
  it('follows its own rules', () => {
    const { label } = citer(lib, all, 'harvard')
    expect(label('a')).toBe('(Okonkwo and Mensah, 2021)')
    expect(label('b', true)).toBe('Bello et al. (2019)')
    expect(refs('harvard')).toEqual([
      'Bello, T. et al. (2019) Research Methods. Spectrum Books.',
      'Central Bank of Nigeria (2023) Payment statistics. Available at: https://www.cbn.gov.ng/stats (Accessed: 3 January 2027).',
      'Ibrahim, M. (2020) Trust in agents. Thesis. University of Lagos.',
      'Okonkwo, A. N. and Mensah, K. (2021) ‘Mobile money and savings’, Journal of African Finance, 12(3), pp. 10–24. Available at: https://doi.org/10.1000/a1.',
    ])
  })
})

describe('IEEE', () => {
  it('numbers sources in the order they are cited', () => {
    const { label } = citer(lib, all, 'ieee')
    expect(label('b')).toBe('[1]')
    expect(label('w,a')).toBe('[2], [3]')
    expect(label('a', true)).toBe('Okonkwo and Mensah [2]')
    expect(refs('ieee')).toEqual([
      '[1] T. Bello, A. Obi, N. Eze, and F. Ade, Research Methods, Spectrum Books, 2019.',
      '[2] A. N. Okonkwo and K. Mensah, “Mobile money and savings,” Journal of African Finance, vol. 12, no. 3, pp. 10–24, 2021, doi: 10.1000/a1.',
      '[3] Central Bank of Nigeria, “Payment statistics,” 2023. Accessed: 3 Jan 2027. [Online]. Available: https://www.cbn.gov.ng/stats',
      '[4] M. Ibrahim, Trust in agents, thesis, University of Lagos, 2020.',
    ])
  })
})

describe('awkward sources', () => {
  it('tells apart two works by the same people in one year', () => {
    const twin = { ...article, id: 'a2', title: 'Another paper', doi: null }
    const { label } = citer([article, twin], ['a', 'a2'], 'apa')
    expect([label('a'), label('a2')]).toEqual(['(Okonkwo & Mensah, 2021b)', '(Okonkwo & Mensah, 2021a)'])
  })
  it('copes with no author, no year and no journal', () => {
    const bare = { id: 'x', title: 'A page about something useful', authors: [] }
    expect(citer([bare], ['x'], 'apa').label('x')).toBe('(“A page about something”, n.d.)')
    for (const style of ['apa', 'harvard', 'ieee']) expect(plainReference(citer([bare], ['x'], style).references[0])).not.toMatch(/undefined|null|, ,|\.\./)
  })
  it('lists only cited sources and never repeats one in the library', () => {
    expect(citer(lib, ['a'], 'apa').references).toHaveLength(1)
    const { items, ids } = addSources([], [article, { ...article, doi: 'https://doi.org/10.1000/A1' }])
    expect(items).toHaveLength(1)
    expect(ids[0]).toBe(sourceId(article))
    expect(items[0].venue).toBe('Journal of African Finance')
  })
})

it('calms names written in capitals, but not short forms', () => {
  expect(splitName('Ahmet ŞİMŞEK').surname).toBe('Şimşek')
  expect(splitName("Ada O'BRIEN-OKORO").surname).toBe("O'Brien-Okoro")
  expect(splitName('NAFDAC').surname).toBe('NAFDAC')
  expect(splitName('John McDonald').surname).toBe('McDonald')
})

it('does not take initials written last for the surname', () => {
  expect(splitName('Raheem S.B')).toEqual({ surname: 'Raheem', initials: 'S. B.' })
  expect(splitName('BABA B.')).toEqual({ surname: 'Baba', initials: 'B.' })
  expect(splitName('Adetoye Olubunmi A')).toEqual({ surname: 'Adetoye', initials: 'O. A.' })
  expect(splitName('Oluwabango D. A.')).toEqual({ surname: 'Oluwabango', initials: 'D. A.' })
  expect(splitName('M.T. Abdulwahab')).toEqual({ surname: 'Abdulwahab', initials: 'M. T.' })
  expect(splitName('Wei LI')).toMatchObject({ initials: 'W.' })
})

it('lists a paper once when several chapters cite it', () => {
  const { items } = addSources([], [{ title: 'Ash in concrete', authors: ['Ada Obi'], year: 2021 }, { title: 'Peel ash', authors: ['Bola Ade'], year: 2020 }])
  const ids = items.map(i => i.id)
  const words = citer(items, [...ids, ids[0], ids[1], ids[0]], 'apa')
  expect(words.references).toHaveLength(2)
  expect(words.label(ids[0])).toBe('(Obi, 2021)')
  expect(citer(items, [ids[0], ids[0], ids[1]], 'ieee').label(ids[1])).toBe('[2]')
})

it('knows the same paper with and without its DOI', () => {
  const first = addSources([], [{ title: 'Ash in Concrete', authors: ['Ada Obi'], year: 2021 }])
  const again = addSources(first.items, [{ title: 'Ash in concrete.', authors: ['Ada Obi'], year: 2021, doi: '10.1/abc' }])
  expect(again.items).toHaveLength(1)
  expect(again.ids).toEqual(first.ids)
})
