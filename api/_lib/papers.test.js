import { afterEach, describe, it, expect, vi } from 'vitest'

vi.mock('./cache.js', () => ({ getCached: async () => null, setCached: () => {} }))
const { topicParts, fetchPapersForClaim, completeReference } = await import('./papers.js')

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
