import { describe, it, expect, vi, beforeEach } from 'vitest'

const send = vi.fn(async () => ({ data: { id: 'r' }, error: null }))
const recent = [{ id: 'yes', email: 'yes@example.com', full_name: 'Ada' }, { id: 'no', email: 'no@example.com', full_name: 'Bola' }]
let logged = []
const table = (name) => {
  const result = name === 'users' ? { data: recent } : name === 'email_log' ? { data: logged } : { data: [] }
  const q = { select: () => q, gte: () => q, lte: () => q, in: () => q, insert: async () => ({}), then: (r) => r(result) }
  return q
}
const listUsers = vi.fn(async () => ({ data: { users: [{ id: 'yes', email_confirmed_at: '2026-12-31' }, { id: 'no', email_confirmed_at: null }] }, error: null }))
vi.mock('resend', () => ({ Resend: class { emails = { send: (...a) => send(...a) } } }))
vi.mock('./_lib/cron-auth.js', () => ({ verifyCronSecret: () => true }))
vi.mock('./_lib/rate-limit.js', () => ({ rateLimitCheck: async () => ({ allowed: true }), redis: {}, freeRunKey: () => '' }))
vi.mock('./_lib/supabase-admin.js', () => ({ supabaseAdmin: { from: (t) => table(t), auth: { admin: { listUsers: (...a) => listUsers(...a) } } } }))
vi.mock('./_lib/sentry-server.js', () => ({ Sentry: { captureException: vi.fn() } }))
const { handleDispatchNurtureEmails } = await import('./admin.js')

const run = async () => {
  const res = { status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this } }
  await handleDispatchNurtureEmails({ method: 'POST', headers: {} }, res)
  return res
}

describe('emails we send on a timer', () => {
  beforeEach(() => { send.mockClear(); listUsers.mockClear(); logged = [] })

  it('go only to confirmed email addresses', async () => {
    expect((await run()).statusCode).toBe(200)
    expect(new Set(send.mock.calls.map(([m]) => m.to))).toEqual(new Set(['yes@example.com']))
  })
  it('don’t look anyone up when there is nothing to send', async () => {
    logged = recent.flatMap(u => ['welcome', 'defense_nudge', 'urgency_reminder'].map(email_type => ({ user_id: u.id, email_type })))
    await run()
    expect(listUsers).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })
})
