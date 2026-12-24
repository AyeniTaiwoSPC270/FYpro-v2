import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const posthog = { init: vi.fn(), opt_in_capturing: vi.fn(), opt_out_capturing: vi.fn(), capture: vi.fn(), identify: vi.fn(), reset: vi.fn() }
vi.mock('posthog-js', () => ({ default: posthog }))

let kept, a
const settle = () => vi.waitFor(() => expect(posthog.init).toHaveBeenCalled())

beforeEach(async () => {
  vi.resetModules()
  Object.values(posthog).forEach(f => f.mockClear())
  vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test')
  kept = new Map([['cookie_consent', 'accepted']])
  vi.stubGlobal('localStorage', { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) })
  a = await import('./analytics')
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('trackPayment', () => {
  it('counts a payment once, however often the page is refreshed', async () => {
    a.trackPayment('REF1', 'student_pack'); a.trackPayment('REF1', 'student_pack'); a.trackPayment('REF2', 'defense_pack')
    await settle()
    await vi.waitFor(() => expect(posthog.capture).toHaveBeenCalledTimes(2))
    expect(posthog.capture.mock.calls).toEqual([['payment_completed', { tier: 'student_pack' }], ['payment_completed', { tier: 'defense_pack' }]])
  })
})

describe('who and what', () => {
  it('sends nothing without a yes, then names the account by id once they agree', async () => {
    kept.set('cookie_consent', 'declined')
    a.identifyUser('user-1'); a.trackEvent('x')
    expect(posthog.init).not.toHaveBeenCalled()
    a.setAnalyticsConsent(true)
    await settle()
    expect(posthog.identify).toHaveBeenCalledWith('user-1')
    expect(posthog.capture).not.toHaveBeenCalled()
  })

  it('says the app version, the plan and whether it is our own device', async () => {
    a.startAnalytics(); await settle()
    const send = posthog.init.mock.calls[0][1].before_send
    expect(send({ event: 'x', properties: { n: 1 } }).properties).toEqual({ n: 1, app_version: '2.1', plan: 'none', visitor: 'public' })
    a.setPlan(['express_defense']); a.markTeamDevice()
    expect(send({ event: 'x', properties: {} }).properties).toEqual({ app_version: '2.1', plan: 'defence', visitor: 'team' })
  })
})
