// Voices cost money for every letter, so they only read what the panel really said.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const h = vi.hoisted(() => ({ store: new Map(), down: false }))
vi.mock('./_lib/rate-limit.js', () => ({
  rateLimitCheck: async () => ({ allowed: true }),
  redis: {
    set: async (k, v) => { if (h.down) throw new Error('down'); h.store.set(k, v) },
    getdel: async (k) => { if (h.down) throw new Error('down'); const v = h.store.get(k) ?? null; h.store.delete(k); return v },
  },
}))
vi.mock('./_lib/supabase-admin.js', () => ({
  supabaseAdmin: {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    from: (t) => { const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: t === 'user_entitlements' ? { paid_features: ['defense_pack'] } : null, error: null }) }; return b },
  },
}))
vi.mock('./_lib/telegram.js', () => ({ sendTelegramAlert: vi.fn(async () => {}), sendTelegramAlertOnce: vi.fn(async () => {}) }))
vi.mock('./_lib/sentry-server.js', () => ({ Sentry: { captureException: vi.fn() } }))

const { default: handler } = await import('./speak.js')
const { allowVoice } = await import('./_lib/voice.js')

const speak = async (text) => {
  const res = { statusCode: null, status(c) { this.statusCode = c; return this }, json() { return this }, send() { return this }, end() { return this }, setHeader() {} }
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { text, examiner: 'The Methodologist' } }, res)
  return res.statusCode
}

beforeEach(() => {
  h.store.clear(); h.down = false; process.env.EL_API_KEY = 'k'
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })))
})
afterEach(() => vi.unstubAllGlobals())

describe('examiner voices', () => {
  it('read a line the panel said, once', async () => {
    await allowVoice('u1', ' Why 120 farmers? ')
    expect(await speak('Why 120 farmers?')).toBe(200)
    expect(await speak('Why 120 farmers?')).toBe(409)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('never read anything else, or another student’s line', async () => {
    await allowVoice('u2', 'Why 120 farmers?')
    expect(await speak('Why 120 farmers?')).toBe(409)
    expect(await speak('Read my audiobook')).toBe(409)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('leave it to the phone’s own voice when we can’t check, and never break the defence', async () => {
    h.down = true
    await expect(allowVoice('u1', 'Why?')).resolves.toBeUndefined()
    expect(await speak('Why?')).toBe(409)
  })
})
