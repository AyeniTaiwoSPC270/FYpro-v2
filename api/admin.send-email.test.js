import { describe, it, expect, vi, beforeEach } from 'vitest'

const send = vi.fn()
const verifyAdmin = vi.fn()
vi.mock('resend', () => ({ Resend: class { emails = { send: (...a) => send(...a) } } }))
vi.mock('./_lib/admin-auth.js', () => ({ verifyAdmin: (...a) => verifyAdmin(...a) }))
vi.mock('./_lib/rate-limit.js', () => ({ rateLimitCheck: async () => ({ allowed: true }), redis: {}, freeRunKey: () => '' }))
vi.mock('./_lib/supabase-admin.js', () => ({ supabaseAdmin: {} }))
vi.mock('./_lib/sentry-server.js', () => ({ Sentry: { captureException: vi.fn() } }))
const { handleSendEmail } = await import('./admin.js')

const call = async (body, method = 'POST') => {
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this } }
  await handleSendEmail({ method, body, headers: {} }, res)
  return res
}
const good = { to: 'student@example.com', subject: 'Your payment', message: 'Hello <b>there</b>\nSecond line' }

describe('sending one email from admin', () => {
  beforeEach(() => { send.mockReset().mockResolvedValue({ error: null }); verifyAdmin.mockReset().mockResolvedValue({ id: 'me' }) })

  it('sends from the hello address to one person, with typed tags kept as text', async () => {
    expect((await call(good)).statusCode).toBe(200)
    const mail = send.mock.calls[0][0]
    expect(mail).toMatchObject({ from: 'FYPro <hello@fypro.com.ng>', to: 'student@example.com', subject: 'Your payment', text: good.message })
    expect(mail.html).toContain('Hello &lt;b&gt;there&lt;/b&gt;<br>Second line')
  })
  it('sends nothing for someone who is not the admin', async () => {
    verifyAdmin.mockResolvedValue(null)
    await call(good)
    expect(send).not.toHaveBeenCalled()
  })
  it.each([
    ['two addresses', { ...good, to: 'a@example.com, b@example.com' }],
    ['a list', { ...good, to: ['a@example.com'] }],
    ['no subject', { ...good, subject: ' ' }],
    ['a subject on two lines', { ...good, subject: 'One\nBcc: x@example.com' }],
    ['no message', { ...good, message: '' }],
  ])('refuses %s', async (_, body) => {
    expect((await call(body)).statusCode).toBe(400)
    expect(send).not.toHaveBeenCalled()
  })
  it('says so when the email service refuses', async () => {
    send.mockResolvedValue({ error: { message: 'no' } })
    expect((await call(good)).statusCode).toBe(502)
  })
})
