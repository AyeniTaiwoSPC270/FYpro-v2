import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import middleware from './middleware.js'

const CLOUDFLARE = '172.70.1.1', STRANGER = '41.58.1.1'
const visit = (url, ip, method = 'GET') => middleware(new Request(url, { method, headers: ip ? { 'x-forwarded-for': ip } : {} }))

describe('one front door', () => {
  beforeEach(() => { vi.stubEnv('VERCEL_ENV', 'production'); vi.stubEnv('VITE_APP_ENV', ''); vi.stubEnv('UPSTASH_REDIS_REST_URL', ''); vi.stubEnv('CLOUDFLARE_OFF', '') })
  afterEach(() => vi.unstubAllEnvs())

  it('lets visits through Cloudflare in', async () => {
    for (const path of ['/', '/api/ai', '/assets/a.js']) expect(await visit(`https://www.fypro.com.ng${path}`, CLOUDFLARE)).toBeUndefined()
  })
  it('sends pages on the Vercel address to the real one, with the same path', async () => {
    const res = await visit('https://f-ypro-v2.vercel.app/guides/x?ref=A', STRANGER)
    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe('https://www.fypro.com.ng/guides/x?ref=A')
  })
  it('refuses the Vercel address for anything else, even through someone’s own Cloudflare', async () => {
    expect((await visit('https://f-ypro-v2.vercel.app/api/auth?action=login', STRANGER, 'POST')).status).toBe(403)
    expect((await visit('https://f-ypro-v2.vercel.app/api/admin?action=ping', CLOUDFLARE)).status).toBe(403)
  })
  it('refuses our own name sent straight to Vercel, and never loops', async () => {
    for (const path of ['/', '/api/ai']) expect((await visit(`https://www.fypro.com.ng${path}`, STRANGER)).status).toBe(403)
  })
  it('leaves certificate renewals alone', async () => {
    expect(await visit('https://www.fypro.com.ng/.well-known/acme-challenge/x', STRANGER)).toBeUndefined()
  })
  it('lets people in when the address is unknown, or when Cloudflare is switched off on purpose', async () => {
    expect(await visit('https://www.fypro.com.ng/')).toBeUndefined()
    vi.stubEnv('CLOUDFLARE_OFF', '1')
    expect(await visit('https://www.fypro.com.ng/', STRANGER)).toBeUndefined()
    expect((await visit('https://f-ypro-v2.vercel.app/', STRANGER)).status).toBe(308)
  })
  it('stays out of the way on previews and staging', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    expect(await visit('https://f-ypro-v2-git-x.vercel.app/api/ai', STRANGER)).toBeUndefined()
    vi.stubEnv('VERCEL_ENV', 'production'); vi.stubEnv('VITE_APP_ENV', 'staging')
    expect(await visit('https://fypro-staging.vercel.app/api/ai', STRANGER)).toBeUndefined()
  })
})
