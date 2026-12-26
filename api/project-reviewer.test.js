import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({ ent: null, count: 0, synced: null, deleted: 0 }))
vi.mock('./_lib/supabase-admin.js', () => ({ supabaseAdmin: {
  auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
  from: () => ({ insert: async () => ({}), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.ent, error: null }) }) }) }),
} }))
vi.mock('./_lib/sentry-server.js', () => ({ Sentry: { captureException() {} } }))
vi.mock('./_lib/rate-limit.js', () => ({ rateLimitCheck: async () => ({ allowed: true }) }))
vi.mock('./_lib/usage-tracker.js', () => ({ checkDailyCap: async () => ({ allowed: true }), checkUserCap: async () => ({ allowed: true }), trackUsage: async () => {}, trackUserUsage: async () => {} }))
vi.mock('./_lib/ai-cost-log.js', () => ({ logAiCall: async () => {} }))
vi.mock('./_lib/system-log.js', () => ({ writeSystemLog() {} }))
vi.mock('./_lib/telegram.js', () => ({ sendTelegramAlert: async () => {} }))
vi.mock('./_lib/reviewer-storage.js', () => ({ loadPdfFromStorage: async () => 'JVBERi0=', deleteReviewerUpload: async (_c, p) => { if (p) h.deleted++ }, sweepStaleUploads: async () => {} }))
vi.mock('./_lib/run-reservation.js', () => ({
  reserveRun: async ({ limit }) => h.count >= limit ? { allowed: false, reservedCount: h.count, refund: async () => {} } : { allowed: true, reservedCount: ++h.count, refund: async () => { h.count-- } },
  syncRunCount: async a => { h.synced = a },
}))
const { default: handler } = await import('./project-reviewer.js')

const GOOD = { grade: 'B', strengths: ['a'], weaknesses: ['b'], examiner_questions: ['c'] }
const answer = json => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(json) }], stop_reason: 'end_turn' }))
const streamed = json => new Response(`data: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify(json) } })}\n\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } })}\n\n`)

async function call(body = {}, query = {}) {
  const res = { code: 200, out: null, text: '', headers: {}, headersSent: false, writableEnded: false,
    setHeader(k, v) { this.headers[k] = v }, getHeader(k) { return this.headers[k] }, status(c) { this.code = c; return this },
    json(o) { this.out = o; return this }, write(t) { this.headersSent = true; this.text += t }, end() { this.writableEnded = true } }
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, query, body: { promptType: 'review', messages: [{ role: 'user', content: 'My chapter' }], ...body } }, res)
  return res
}

beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'x'; h.ent = { paid_features: [], run_counts: {} }; h.count = 0; h.synced = null; h.deleted = 0 })
afterEach(() => vi.unstubAllGlobals())

describe('the free review', () => {
  it('gives a free account one review, then stops', async () => {
    const fetch = vi.fn(async () => streamed(GOOD))
    vi.stubGlobal('fetch', fetch)
    const first = await call({}, { stream: '1' })
    expect(first.text).toContain('"type":"done"')
    expect(h.synced).toMatchObject({ dbKey: 'project_reviewer', newCount: 1 })
    const second = await call({ pdf_storage_path: 'user-1/a.pdf' }, { stream: '1' })
    expect(second.code).toBe(403)
    expect(second.out.error).toContain('used your free review')
    expect(h.deleted).toBe(1)
    expect(fetch).toHaveBeenCalledTimes(2) // two readers for one review, and none for the one that was refused
  })

  it('gives it back when the review fails or the file is wrong', async () => {
    const replies = [
      async () => { throw Object.assign(new Error('slow'), { name: 'TimeoutError' }) },
      async () => new Response('{}', { status: 529 }),
      async () => streamed({ relevant: false, reason: 'A receipt.' }),
      async () => new Response('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"sorry"}}\n\n'),
    ]
    for (const reply of replies) {
      vi.stubGlobal('fetch', reply)
      await call({}, { stream: '1' })
      expect(h.count).toBe(0)
    }
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }))
    await call()
    expect(h.count).toBe(0)
    expect(h.synced).toBeNull()
  })

  it('counts without streaming too, and never counts for a paid plan', async () => {
    vi.stubGlobal('fetch', async () => answer(GOOD))
    expect((await call()).code).toBe(200)
    expect(h.count).toBe(1)
    for (const plan of ['student_pack', 'defense_pack', 'express_defense']) {
      h.ent = { paid_features: [plan], run_counts: { project_reviewer: 1 } }
      expect((await call()).code).toBe(200)
    }
    expect(h.count).toBe(1)
  })

  it('does not spend it on the quick check, which stops once it is used', async () => {
    const fetch = vi.fn(async () => answer({ relevant: true }))
    vi.stubGlobal('fetch', fetch)
    expect((await call({ promptType: 'relevance-check', max_tokens: 4096 })).code).toBe(200)
    expect(h.count).toBe(0)
    expect(JSON.parse(fetch.mock.calls[0][1].body).max_tokens).toBeLessThan(5000) // 300, plus room to think
    h.ent.run_counts = { project_reviewer: 1 }
    expect((await call({ promptType: 'relevance-check' })).code).toBe(403)
  })
})
