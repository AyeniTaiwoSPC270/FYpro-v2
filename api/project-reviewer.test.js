import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({ ent: null, count: 0, synced: null, deleted: 0, days: [], givenBack: [], costs: [] }))
vi.mock('./_lib/supabase-admin.js', () => ({ supabaseAdmin: {
  auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
  from: () => ({ insert: async () => ({}), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.ent, error: null }) }) }) }),
} }))
vi.mock('./_lib/sentry-server.js', () => ({ Sentry: { captureException() {} } }))
vi.mock('./_lib/rate-limit.js', () => ({ rateLimitCheck: async (_r, l) => { h.days.push(l.prefix); return { allowed: true } }, giveBackRequest: async (_r, l) => { h.givenBack.push(l.prefix) } }))
vi.mock('./_lib/usage-tracker.js', () => ({ checkDailyCap: async () => ({ allowed: true }), checkUserCap: async () => ({ allowed: true }), trackUsage: async () => {}, trackUserUsage: async (_u, tin, tout) => { h.costs.push([tin, tout]) } }))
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

beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'x'; h.ent = { paid_features: [], run_counts: {} }; h.count = 0; h.synced = null; h.deleted = 0; h.days = []; h.givenBack = []; h.costs = [] })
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

  it('counts without streaming too, and never for a plan with the Defence Simulator', async () => {
    vi.stubGlobal('fetch', async () => answer(GOOD))
    expect((await call()).code).toBe(200)
    expect(h.count).toBe(1)
    for (const plan of ['defense_pack', 'express_defense']) {
      h.ent = { paid_features: [plan], run_counts: { project_reviewer: 40 } }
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

describe('the ten reviews of the Student Plan', () => {
  const student = used => { h.ent = { paid_features: ['student_pack'], run_counts: { project_reviewer: used, chapter_check: 4 } }; h.count = used }

  it('counts each one on the server and stops after the tenth', async () => {
    const fetch = vi.fn(async () => answer(GOOD))
    vi.stubGlobal('fetch', fetch)
    student(9)
    expect((await call()).code).toBe(200)
    expect(h.synced).toMatchObject({ dbKey: 'project_reviewer', newCount: 10 })
    student(10)
    const res = await call()
    expect(res.code).toBe(429)
    expect(res.out.error).toContain('all 10 reviews in your Student Plan')
    expect((await call({ promptType: 'relevance-check' })).code).toBe(429)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('never lowers a count the page had already reached', async () => {
    vi.stubGlobal('fetch', async () => answer(GOOD))
    student(5)
    h.count = 1 // the counter was started while they were on the free plan
    await call()
    expect(h.synced.newCount).toBe(6)
  })

  it('has no total for someone who also holds the Defence Plan', async () => {
    vi.stubGlobal('fetch', async () => answer(GOOD))
    student(10)
    h.ent.paid_features = ['student_pack', 'defense_pack']
    expect((await call()).code).toBe(200)
  })
})

describe('the ten requests a day', () => {
  it('gives one back when the review fails, and keeps it when it works', async () => {
    h.ent = { paid_features: ['student_pack'], run_counts: {} }
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 529 }))
    await call({}, { stream: '1' })
    expect(h.givenBack).toEqual(['reviewer'])
    expect(h.count).toBe(0)
    vi.stubGlobal('fetch', async () => streamed(GOOD))
    await call({}, { stream: '1' })
    expect(h.givenBack).toEqual(['reviewer'])
    expect(h.count).toBe(1)
  })

  it('counts the quick check apart from reviews', async () => {
    vi.stubGlobal('fetch', async () => answer({ relevant: true }))
    await call({ promptType: 'relevance-check' })
    expect(h.days).toEqual(['reviewer-check'])
    expect(h.givenBack).toEqual([])
  })

  it('still writes down what a review cost when it breaks halfway', async () => {
    const parts = [{ type: 'message_start', message: { usage: { input_tokens: 900 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'x'.repeat(40) } }]
    let at = 0
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({ pull(c) { if (at < parts.length) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(parts[at++])}\n\n`)); else c.error(Object.assign(new Error('slow'), { name: 'TimeoutError' })) } })))
    const res = await call({ messages: [{ role: 'user', content: 'My chapter' }], previousSteps: { lastReview: { weaknesses: [] } } }, { stream: '1' })
    expect(res.text).toContain('taking too long')
    expect(res.writableEnded).toBe(true)
    expect(h.costs).toContainEqual([900, 10])
    expect(h.givenBack).toEqual(['reviewer'])
  })
})
