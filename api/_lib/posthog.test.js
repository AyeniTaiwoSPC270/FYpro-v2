import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const store = new Map()
vi.mock('./rate-limit.js', () => ({ redis: { get: async k => store.get(k) ?? null, set: async (k, v) => { store.set(k, v) } } }))
const { shape, siteNumbers, sourceName } = await import('./posthog.js')

const ROWS = [
  ['total', 'all', 40, 11, 28],
  ['day', '2026-12-24', 15, 3, 5], ['day', '2026-12-23', 25, 9, 23],
  ['page', '/', 20, 9, 15], ['page', '/write', 12, 3, 4], ['page', '/guides/science-and-engineering', 8, 2, 2],
  ['source', '$direct', 5, 7, 11], ['source', 'www.fypro.com.ng', 5, 6, 8], ['source', 'www.google.com', 5, 4, 6], ['source', 'google.com.ng', 5, 1, 1],
  ['tool', 'comment_fix', 15, 2, 2], ['tool', 'chapter_draft', 8, 3, 4], ['tool', 'something_new', 1, 1, 1],
  ['step', 'signed_up', 1, 1, 1], ['step', 'payment_initiated', 4, 2, 2], ['step', 'payment_closed', 3, 2, 2],
]

describe('shape', () => {
  const out = shape(ROWS, 7, Date.parse('2026-12-25T10:00:00Z'))

  it('gives totals, and every day since the relaunch, quiet ones too', () => {
    expect(out.total).toEqual({ views: 40, visitors: 11, visits: 28 })
    expect(out.by_day.map(d => [d.date, d.visits])).toEqual([['2026-12-23', 23], ['2026-12-24', 5], ['2026-12-25', 0]])
    expect(shape(ROWS, 7, Date.parse('2027-02-10T10:00:00Z')).by_day.map(d => d.date)).toHaveLength(7)
  })
  it('names pages and keeps a guide as its address', () => {
    expect(out.pages.map(p => p.name)).toEqual(['Home', 'Editor', '/guides/science-and-engineering'])
  })
  it('puts the same source together without counting a person twice', () => {
    expect(out.sources).toEqual([
      { name: 'Typed it in or came back', views: 10, visitors: 7, visits: 19 },
      { name: 'Google', views: 10, visitors: 4, visits: 7 },
    ])
  })
  it('puts the tool most people use first, and still shows one it does not know', () => {
    expect(out.tools.map(t => t.name)).toEqual(['Section drafts', 'Fixes for comments', 'something_new'])
  })
  it('counts people, not clicks, on the way to paying', () => {
    expect(out.path.map(p => p.visitors)).toEqual([11, 1, 0, 2, 0])
    expect(out.left).toEqual({ closed: 2, declined: 0, defence: 0 })
  })
  it('copes with nothing at all', () => {
    expect(shape([], 1)).toMatchObject({ total: { views: 0, visitors: 0, visits: 0 }, pages: [], tools: [] })
  })
})

describe('sourceName', () => {
  it('knows our tagged links and the usual sites', () => {
    expect(['instagram', 'l.instagram.com', 'x', 't.co', 'whatsapp', 'lnkd.in', 'www.facebook.com', 'accounts.google.com', 'unilag.edu.ng'].map(sourceName))
      .toEqual(['Instagram', 'Instagram', 'X', 'X', 'WhatsApp', 'LinkedIn', 'Facebook', 'Typed it in or came back', 'unilag.edu.ng'])
  })
})

describe('siteNumbers', () => {
  beforeEach(() => { store.clear(); vi.stubEnv('POSTHOG_PERSONAL_API_KEY', 'test-key'); vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('says it is not set up without a key, and asks nobody', async () => {
    vi.stubEnv('POSTHOG_PERSONAL_API_KEY', '')
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
    expect(await siteNumbers(7)).toEqual({ ready: false })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('asks once, then uses the kept answer', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ results: ROWS }) })); vi.stubGlobal('fetch', fetch)
    expect((await siteNumbers('30')).total.visits).toBe(28)
    await siteNumbers(30)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0][1].body).variables).toEqual({ days: 30 })
  })
  it('only ever asks for a range it offers', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ results: [] }) })); vi.stubGlobal('fetch', fetch)
    expect((await siteNumbers('7); DROP')).days).toBe(7)
  })
  it('explains a refused key and a failure, and keeps neither', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403 })))
    expect((await siteNumbers(7)).error).toMatch(/refused the key/)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    expect((await siteNumbers(7)).error).toMatch(/did not answer/)
    expect(store.size).toBe(0)
  })
})
