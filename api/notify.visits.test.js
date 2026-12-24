import { describe, it, expect, vi } from 'vitest'

const siteNumbers = vi.fn()
vi.mock('./_lib/posthog.js', () => ({ siteNumbers: (...a) => siteNumbers(...a), RANGES: [1, 7, 30, 90] }))
vi.mock('./_lib/supabase-admin.js', () => ({ supabaseAdmin: {} }))
vi.mock('./_lib/sentry-server.js', () => ({ Sentry: {} }))
vi.stubEnv('RESEND_API_KEY', 're_test')
const { cmdVisits } = await import('./notify.js')

const row = (name, n) => ({ name, views: n, visitors: n, visits: n })
const numbers = days => ({ ready: true, days, total: { views: days * 10, visitors: days, visits: days * 2 }, sources: [row('Instagram', 4), row('<b>odd', 1)], pages: [row('Home', 9)], tools: [], path: [row('Visited', 7)] })

describe('/visits', () => {
  it('shows today and the last 7 days, and never lets a page name become code', async () => {
    siteNumbers.mockImplementation(async d => numbers(d))
    const text = await cmdVisits()
    expect(text).toContain('Today: <b>2</b> visits, <b>1</b> visitors, <b>10</b> page views')
    expect(text).toContain('Last 7 days: <b>14</b> visits')
    expect(text).toContain('• Instagram: <b>4</b>')
    expect(text).toContain('&lt;b&gt;odd')
    expect(text).toContain('• Nothing yet')
  })
  it('takes another period, and falls back to 7 for one it does not offer', async () => {
    expect(await cmdVisits(['30'])).toContain('Last 30 days')
    expect(await cmdVisits(['12'])).toContain('Last 7 days')
  })
  it('says what to do when there is no key, and says when PostHog is down', async () => {
    siteNumbers.mockResolvedValue({ ready: false })
    expect(await cmdVisits()).toContain('POSTHOG_PERSONAL_API_KEY')
    siteNumbers.mockResolvedValue({ ready: true, error: 'PostHog did not answer.' })
    expect(await cmdVisits()).toContain('did not answer')
  })
})
