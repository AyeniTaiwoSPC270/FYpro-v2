import { afterEach, describe, it, expect, vi } from 'vitest'

vi.mock('./cache.js', () => ({ getCached: async () => null, setCached: () => {} }))
const { topicParts, fetchPapersForClaim, completeReference, dedupe, onTopic, fetchPapersToCite, referenceExists, sharingTopic } = await import('./papers.js')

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

describe('how a paper is read', () => {
  const read = async item => {
    vi.stubGlobal('fetch', answer({ 'api.crossref.org': { message: { items: [item] } } }))
    return (await fetchPapersForClaim('women market vendors'))[0]
  }
  it('turns web codes back into the letters they stand for', async () => {
    const paper = await read({ title: ['Women&#39;s saving &amp;amp; credit'], 'container-title': ['Economy &amp; finance'], type: 'journal-article' })
    expect(paper.title).toBe("Women's saving & credit")
    expect(paper.venue).toBe('Economy & finance')
  })
  it('does not let a code bring a tag back', async () => {
    expect((await read({ title: ['Saving &lt;script&gt;x&lt;/script&gt; habits'] })).title).toBe('Saving x habits')
  })
  it('drops a repository banner and lines printed twice', async () => {
    const paper = await read({ title: ['DigitalCommons@University of Nebraska - Lincoln DigitalCommons@University of Nebraska - Lincoln Information Needs of Women Market Vendors in Kasangati Town Information Needs of Women Market Vendors in Kasangati Town Council, Wakiso District, Uganda Council, Wakiso District, Uganda'] })
    expect(paper.title).toBe('Information Needs of Women Market Vendors in Kasangati Town Council, Wakiso District, Uganda')
  })
  it('keeps a title that repeats a few words on purpose', async () => {
    expect((await read({ title: ['Step by step, day by day: how traders save'] })).title).toBe('Step by step, day by day: how traders save')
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

describe('whole journal issues', () => {
  const work = (title, extra = {}) => ({ title, publication_year: 2020, authorships: [{ author: { display_name: 'Ada Obi' } }], ...extra })
  it('are left out of what we show as papers', async () => {
    vi.stubGlobal('fetch', answer({ 'api.openalex.org': { results: [
      work('October 2020', { authorships: [], type: 'paratext', is_paratext: true }),
      work('March 2018', { authorships: [] }),
      work('Zamfara International Journal of Education (ZIJE) VOLUME 6 NUMBER 4'),
      work('Electric shocks among students in Nigerian hostels'),
    ] }, 'api.crossref.org': { message: { items: [] } } }))
    const papers = await fetchPapersToCite('electric shocks in Nigerian hostels')
    expect(papers.map(p => p.title)).toEqual(['Electric shocks among students in Nigerian hostels'])
  })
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
  it('wants at least one word that says what the topic is about, not just "app" and "students"', () => {
    const topic = 'an app that helps students report faults in university hostels'
    const good = paper('Staysmart: A Web-Based Hostel Management System for Student Accommodation')
    const off = paper('Use of Social Media Apps for Cyberstalking during Pandemic COVID-19 Lockdown: A Cross-Sectional Survey at University Students of Lahore')
    expect(sharingTopic([good, off], topic)).toEqual([good])
  })
  it('does not find a short word inside a longer one', () => {
    expect(sharingTopic([paper('Washing of concrete mixers'), paper('Ash in concrete')], 'ash concrete')).toEqual([paper('Ash in concrete')])
  })
  it('still works when every word of the topic is a common one', () => {
    expect(sharingTopic([paper('A mobile app for students')], 'mobile app for students')).toHaveLength(1)
  })
  it('asks a one-word topic for that word only', () => {
    expect(sharingTopic([paper('Inflation and growth')], 'inflation in Nigeria')).toHaveLength(1)
  })
})

describe('referenceExists', () => {
  const real = 'Marchant, T. (2002). Socially marketed nets improve malaria in pregnancy. Tropical Medicine, 7(2).'
  const fakes = [1, 2, 3].map(n => `Okonjo, T. (2019). Halving the roll call in polytechnics part ${n}. Imaginary Journal, 4(1).`)
  // Like the real Crossref: one question at a time, or it refuses.
  const services = ({ openalex = [], crossref = [], refuse = 0 } = {}) => {
    let busy = 0
    const calls = []
    vi.stubGlobal('fetch', vi.fn(async url => {
      const host = new URL(url).hostname
      calls.push(host)
      if (host === 'api.openalex.org') return { ok: Boolean(openalex), status: openalex ? 200 : 503, json: async () => ({ results: openalex.map(title => ({ title })) }) }
      if (busy || refuse-- > 0) return { ok: false, status: 429 }
      busy++
      await new Promise(r => setTimeout(r, 5))
      busy--
      return { ok: true, status: 200, json: async () => ({ message: { items: crossref.map(t => ({ title: [t] })) } }) }
    }))
    return calls
  }

  it('gets an answer for every reference when several are asked at once', async () => {
    const calls = services({ crossref: ['Something else entirely'] })
    expect(await Promise.all(fakes.map(f => referenceExists(f)))).toEqual([false, false, false])
    expect(calls.filter(h => h === 'api.crossref.org')).toHaveLength(3)
  })
  it('does not trouble Crossref about a work OpenAlex has', async () => {
    const calls = services({ openalex: ['Socially marketed nets improve malaria in pregnancy'] })
    expect(await referenceExists(real)).toBe(true)
    expect(calls).toEqual(['api.openalex.org'])
  })
  it('knows a title that is listed with a footnote number, or cited without its subtitle', async () => {
    services({ crossref: ['User Acceptance of Information Technology: Toward a Unified View1'] })
    expect(await referenceExists('Venkatesh, V. (2003). User acceptance of information technology: Toward a unified view. MIS Quarterly, 27(3).')).toBe(true)
    expect(await referenceExists('Venkatesh, V. (2003). User acceptance of information technology. MIS Quarterly, 27(3).')).toBe(true)
  })
  it('leaves the edition out of a book title', async () => {
    services({ openalex: ['How to design and evaluate research in education'] })
    expect(await referenceExists('Fraenkel, J. R., & Wallen, N. E. (2009). How to design and evaluate research in education (7th ed.). McGraw-Hill.')).toBe(true)
    expect(decodeURIComponent(fetch.mock.calls[0][0])).not.toContain('7th')
  })
  it('tries again after a refusal', async () => {
    services({ refuse: 1 })
    expect(await referenceExists(fakes[0])).toBe(false)
  })
  it('says it could not look, never no, when one of them is down or time runs out', async () => {
    services({ openalex: null })
    expect(await referenceExists(fakes[0])).toBeNull()
    services()
    expect(await referenceExists(fakes[0], 100)).toBeNull()
  })
})
