import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map()
vi.mock('./rate-limit.js', () => ({ redis: {
  set: async (key, value, opts) => (opts?.nx && store.has(key) ? null : (store.set(key, value), 'OK')),
  incr: async key => (store.set(key, (store.get(key) ?? 0) + 1), store.get(key)),
  expire: async () => 1,
} }))

const { deviceFor, rememberDevice, shouldAnnounceLogin } = await import('./login-alert.js')

const call = cookie => {
  const headers = {}
  const id = deviceFor({ headers: { cookie } }, { setHeader: (k, v) => { headers[k] = v } })
  return { id, set: headers['Set-Cookie'] }
}

beforeEach(() => store.clear())

describe('new device warning', () => {
  it('gives a browser an id once and reads it back among other cookies', () => {
    const first = call(undefined)
    expect(first.id).toMatch(/^[0-9a-f]{32}$/)
    expect(first.set).toContain('HttpOnly')
    expect(call(`a=1; fy_device=${first.id}; b=2`).id).toBe(first.id)
    expect(call('fy_device=not-one-of-ours').id).not.toBe('not-one-of-ours')
  })
  it('warns once for a browser, however often it signs in', async () => {
    expect(await shouldAnnounceLogin('u', 'phone')).toBe(true)
    expect(await shouldAnnounceLogin('u', 'phone')).toBe(false)
    expect(await shouldAnnounceLogin('u', 'laptop')).toBe(true)
  })
  it('says nothing about the browser the account was made on', async () => {
    await rememberDevice('u', 'phone')
    expect(await shouldAnnounceLogin('u', 'phone')).toBe(false)
  })
  it('stops at five a day when cookies keep being cleared', async () => {
    const results = []
    for (let i = 0; i < 7; i++) results.push(await shouldAnnounceLogin('u', `d${i}`))
    expect(results.filter(Boolean)).toHaveLength(5)
  })
})
