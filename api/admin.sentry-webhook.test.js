import { describe, it, expect, vi } from 'vitest'
import { Readable } from 'node:stream'
import crypto from 'node:crypto'

const insert = vi.fn(async () => ({ error: null }))
const alert = vi.fn(async () => {})
vi.mock('./_lib/supabase-admin.js', () => ({ supabaseAdmin: { from: () => ({ insert }) } }))
vi.mock('./_lib/telegram.js', () => ({ escapeTgHtml: s => s, sendTelegramAlert: alert, sendTelegramAlertOnce: vi.fn() }))
vi.mock('./_lib/sentry-server.js', () => ({ captureServerError: vi.fn() }))
vi.stubEnv('SENTRY_WEBHOOK_SECRET', 'secret')
vi.stubEnv('RESEND_API_KEY', 'test')
const { default: handler } = await import('./admin.js')

async function send(issue) {
  const body = JSON.stringify({ action: 'triggered', data: { issue: { level: 'error', title: 'TypeError: Failed to fetch', ...issue } } })
  const req = Object.assign(Readable.from([Buffer.from(body)]), {
    method: 'POST', query: { action: 'sentry_webhook' },
    headers: { 'sentry-hook-signature': crypto.createHmac('sha256', 'secret').update(body).digest('hex') },
  })
  const res = { setHeader() {}, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, end() { return this } }
  await handler(req, res)
  return res
}

describe('Sentry webhook', () => {
  it('logs and alerts a new error', async () => {
    insert.mockClear(); alert.mockClear()
    expect((await send({ status: 'unresolved' })).code).toBe(200)
    expect(insert).toHaveBeenCalledTimes(1)
    expect(alert).toHaveBeenCalledTimes(1)
  })
  it('stays quiet when an error is only being resolved or ignored', async () => {
    insert.mockClear(); alert.mockClear()
    for (const status of ['resolved', 'ignored']) expect((await send({ status })).body).toEqual({ ok: true, skipped: true })
    expect(insert).not.toHaveBeenCalled()
    expect(alert).not.toHaveBeenCalled()
  })
})
