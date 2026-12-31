import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { passedHumanCheck } from './human-check.js'

describe('the human check on our own forms', () => {
  beforeEach(() => { process.env.TURNSTILE_SECRET_KEY = 'secret' })
  afterEach(() => { delete process.env.TURNSTILE_SECRET_KEY; vi.unstubAllGlobals() })
  const answers = (body, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

  it('lets a person through', async () => {
    answers({ success: true })
    expect(await passedHumanCheck('token', '1.2.3.4')).toBe(true)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ secret: 'secret', response: 'token', remoteip: '1.2.3.4' })
  })
  it('stops a made-up or used check', async () => {
    answers({ success: false, 'error-codes': ['timeout-or-duplicate'] })
    expect(await passedHumanCheck('token', '1.2.3.4')).toBe(false)
  })
  it.each([undefined, '', 5, 'x'.repeat(2049)])('stops a request without a real check (%#), without asking Cloudflare', async (token) => {
    answers({ success: true })
    expect(await passedHumanCheck(token, '1.2.3.4')).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('lets people through while Cloudflare is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    expect(await passedHumanCheck('token', '1.2.3.4')).toBe(true)
    answers({}, 500)
    expect(await passedHumanCheck('token', '1.2.3.4')).toBe(true)
  })
  it('is off until the key is set', async () => {
    delete process.env.TURNSTILE_SECRET_KEY
    expect(await passedHumanCheck(undefined, '1.2.3.4')).toBe(true)
  })
})
