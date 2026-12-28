import { afterEach, describe, it, expect, vi } from 'vitest'

vi.mock('./cache.js', () => ({ getCached: async () => null, setCached: () => {} }))
const { topicParts, fetchPapersForClaim, completeReference, dedupe, onTopic, fetchPapersToCite, sharingTopic } = await import('./papers.js')

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
const answer = byHost => vi.fn(async url => {
  const out = byHost[new URL(url).hostname]
  return { ok: Boolean(out), status: out ? 200 : 429, json: async () => out }
})

describe('topicParts', () => {
  it('gives each thing in the title its own search', () => {
    expect(topicParts('Effect of Solution Treatment and Artificial Ageing Temperature on the Hardness, Tensile Strength and Corrosion of Recycled Al-Si-Cu Alloy')).toEqual([
      'hardness recycled al-si-cu alloy', 'tensile strength recycled al-si-cu alloy', 'corrosion recycled al-si-cu alloy'])
    expect(topicParts('Impact of social media on the academic performance and mental health of undergraduates in Lagos')).toEqual([
      'academic performance social media undergraduates', 'mental health social media undergraduates'])
  })
  it('leaves a title about one thing alone', () => {
    expect(topicParts('Effect of mobile banking on savings of traders')).toEqual([])
    expect(topicParts('Design of a solar dryer')).toEqual([])
    expect(topicParts(null)).toEqual([])
  })
})

describe('fetchPapersForClaim', () => {
  const crossref = { message: { items: [{ title: ['Rust'], abstract: '<jats:title>Abstract</jats:title><jats:p>It rusts.</jats:p>', author: [{ family: 'Obi' }] }] } }
  it('uses the backup when OpenAlex refuses', async () => {
    vi.stubGlobal('fetch', answer({ 'api.crossref.org': crossref }))
    expect((await fetchPapersForClaim('corrosion of alloys')).map(p => p.abstract)).toEqual(['It rusts.'])
  })
  it('says null when it could not look, and nothing when there is nothing', async () => {
    vi.stubGlobal('fetch', answer({}))
    expect(await fetchPapersForClaim('corrosion of alloys')).toBeNull()
    vi.stubGlobal('fetch', answer({ 'api.openalex.org': { results: [] }, 'api.crossref.org': { message: { items: [] } } }))
    expect(await fetchPapersForClaim('corrosion of alloys')).toEqual([])
  })
  it('sends the key when there is one', async () => {
    vi.stubEnv('OPENALEX_API_KEY', 'k1')
    const get = answer({ 'api.openalex.org': { results: [{ title: 'Rust' }] } })
    vi.stubGlobal('fetch', get)
    await fetchPapersForClaim('corrosion of alloys')
    expect(get.mock.calls[0][0]).toContain('api_key=k1')
  })
})

it('completeReference fills only what is missing', async () => {
  vi.stubGlobal('fetch', answer({ 'api.crossref.org': { message: { title: ['Rust'], 'container-title': ['Corrosion'], volume: '7', page: '1-9' } } }))
  expect(await completeReference({ title: 'Rust', doi: '10.1000/a', venue: 'Mine' })).toEqual({ title: 'Rust', doi: '10.1000/a', venue: 'Mine', volume: '7', pages: '1-9' })
})

it('completeReference finds the journal by title when there is no DOI, and only for the same paper', async () => {
  const work = (title, year, name) => ({ title, publication_year: year, doi: 'https://doi.org/10.1/x', authorships: [{ author: { display_name: name } }], primary_location: { source: { type: 'journal', display_name: 'Corrosion' } }, biblio: { volume: '7' } })
  const paper = { title: 'Rust in wet-dry cycles', year: 2018, authors: ['Ada Obi'] }
  const search = results => vi.stubGlobal('fetch', answer({ 'api.openalex.org': { results }, 'api.crossref.org': { message: { items: [] } } }))
  search([work('Rust in wet- dry Cycles', 2018, 'A. Obi')])
  expect(await completeReference(paper)).toMatchObject({ venue: 'Corrosion', volume: '7', doi: '10.1/x' })
  for (const other of [work('Rust in wet-dry cycles', 2011, 'A. Obi'), work('Rust in wet-dry cycles', 2018, 'B. Musa'), work('Rust in dry cycles', 2018, 'A. Obi')]) {
    search([other])
    expect(await completeReference(paper)).toEqual(paper)
  }
})

it('dedupe treats titles that differ only in spaces and punctuation as one paper', () => {
  expect(dedupe([{ title: 'Blended cement-snail shell ash', doi: '10.1/a' }, { title: 'Blended Cement- Snail Shell Ash.', venue: 'IOS' }])).toEqual([{ title: 'Blended cement-snail shell ash', doi: '10.1/a', venue: 'IOS' }])
})

it('titles in capitals are calmed, and short forms are kept', async () => {
  vi.stubGlobal('fetch', answer({ 'api.crossref.org': { message: { title: ['STRENGTH OF M25 CONCRETE WITH SNAIL SHELL ASH (SSA) IN NIGERIA'] } } }))
  expect((await fetchPapersToCite('10.1000/caps'))[0].title).toBe('Strength of M25 concrete with snail shell ash (SSA) in Nigeria')
  vi.stubGlobal('fetch', answer({ 'api.crossref.org': { message: { title: ['Use of ICT in Nigeria'] } } }))
  expect((await fetchPapersToCite('10.1000/mixed'))[0].title).toBe('Use of ICT in Nigeria')
})

describe('onTopic', () => {
  const topic = 'Effect of snail shell ash on the compressive strength of concrete'
  const ash = n => ({ title: `Snail shell ash in concrete ${n}`, abstract: 'Compressive strength rose.' })
  const off = [{ title: 'Recycled brick concrete', abstract: 'Compressive strength fell.' }, { title: 'Sewage sludge ash concrete', abstract: 'Compressive strength.' }]
  it('drops papers that share only the common words', () => {
    expect(onTopic([ash(1), off[0], ash(2), ash(3), off[1], ash(4)], topic, 3)).toEqual([ash(1), ash(2), ash(3), ash(4)])
  })
  it('keeps the best few when little has been written', () => {
    expect(onTopic([...off, ash(1)], topic, 3)).toHaveLength(3)
    expect(onTopic([off[0], ash(1), off[1]], topic, 1)).toEqual([ash(1)])
  })
})

describe('sharingTopic', () => {
  const paper = title => ({ title, abstract: null })
  it('keeps only papers with two of the topic’s words, and none at all rather than unrelated ones', () => {
    const topic = 'Mobile banking adoption among market traders in Ibadan'
    const good = paper('Adoption of mobile money by traders')
    expect(sharingTopic([good, paper('Banking crisis in Europe'), paper('Malaria in children')], topic)).toEqual([good])
    expect(sharingTopic([paper('Malaria in children')], topic)).toEqual([])
  })
  it('asks a one-word topic for that word only', () => {
    expect(sharingTopic([paper('Inflation and growth')], 'inflation in Nigeria')).toHaveLength(1)
  })
})
