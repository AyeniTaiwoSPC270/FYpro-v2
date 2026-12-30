import { describe, expect, it, vi } from 'vitest'
import { citationPoints, covers, typedCitations } from './citations.js'

const none = () => Promise.resolve(false)

describe('typed citations', () => {
  it('reads both ways of citing, once for each work', () => {
    const found = typedCitations('Adeyemi (2021) found this. Others agree (Okafor et al., 2019; Bello and Musa, 2020, p. 4). Adeyemi (2021) again.')
    expect(found.map(c => `${c.name} ${c.year}`)).toEqual(['Adeyemi 2021', 'Okafor 2019', 'Bello 2020'])
  })
  it('leaves places, months and years alone', () => {
    expect(typedCitations('The census of Nigeria (2006) and the Act (2023). Data came in (June 2021), in Lagos (2022).')).toEqual([])
  })
  it('knows an organisation by its letters', () => {
    expect(covers('World Health Organization (2023). World malaria report.', { name: 'WHO', year: '2023' })).toBe(true)
    expect(covers('Bello, A. (2023). Nets.', { name: 'Adeyemi', year: '2023' })).toBe(false)
  })
})

describe('citation points', () => {
  it('asks for a reference when there is none', async () => {
    const [p] = await citationPoints('Net use is low in the area (Adeyemi, 2021).', { exists: none })
    expect(p).toMatchObject({ level: 'must', kind: 'source', cites: true, quote: 'Net use is low in the area (Adeyemi, 2021).' })
    expect(p.body).toContain('Adeyemi (2021)')
  })
  it('says nothing about papers added through FYPro or well-known founders', async () => {
    const text = 'Net use is low (Adeyemi, 2021). The Theory of Planned Behaviour (Ajzen, 1991) applies.'
    expect(await citationPoints(text, { known: ['Adeyemi, B. (2021). Bed nets in Ikorodu. Journal, 2.'], exists: none })).toEqual([])
  })
  it('only suggests a look when a listed work cannot be found, and says nothing when it could not be checked', async () => {
    const references = ['Adeyemi, B. (2021). Bed net use among pregnant women. Journal of Health, 2, 1-9.']
    const text = 'Net use is low (Adeyemi, 2021).'
    expect(await citationPoints(text, { references, exists: none })).toMatchObject([{ level: 'could', title: 'Check this source exists' }])
    expect(await citationPoints(text, { references, exists: () => Promise.resolve(null) })).toEqual([])
    const exists = vi.fn().mockResolvedValue(true)
    expect(await citationPoints(text, { references, exists })).toEqual([])
    expect(exists).toHaveBeenCalledWith(references[0])
  })
})

describe('a summary that belongs to another article', () => {
  it('is caught when it shares almost nothing with the title', async () => {
    const { wrongSummary } = await import('./papers.js')
    const water = 'Most urban poor in Kenya rely on overstressed shared standpipes and other sources. This paper explores whether water vending machines could be a solution to cope with water insecurity, drawing from ethnographic research in Nairobi.'
    expect(wrongSummary('Stadt- und Regionalplanung in Entwicklungsländern [Urban and regional planning in developing countries]', water)).toBe(true)
    expect(wrongSummary('Water vending machines and water insecurity in informal settlements of Nairobi', water)).toBe(false)
  })
})
