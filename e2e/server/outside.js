// Nothing in these tests may reach the internet. Our server's calls to outside services stop here.
import { claudeSays } from './claude.js'
import { openRedis } from './redis.js'

export const REDIS_URL = 'https://redis.pretend'

export function openOutbox() {
  return { emails: [], alerts: [], payments: new Map(), unexpected: [] }
}

/** Replaces fetch for the whole server. `home` is our own address, which stays real. */
export function closeTheDoors(home, outbox) {
  const real = globalThis.fetch
  const redis = openRedis()

  const claude = body => {
    const says = claudeSays(body)
    if (!says) return null
    return Response.json({ id: 'msg_pretend', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(says) }], usage: { input_tokens: 1000, output_tokens: 200 } })
  }

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.origin === home) return real(input, init)
    if (url.origin === REDIS_URL) return redis(url, init)
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null

    switch (url.hostname) {
      case 'api.anthropic.com': { const reply = url.pathname === '/v1/messages' && claude(body); if (reply) return reply; break }
      case 'api.telegram.org': outbox.alerts.push(body?.text ?? ''); return Response.json({ ok: true, result: {} })
      case 'api.resend.com': outbox.emails.push({ to: [body.to].flat()[0], subject: body.subject, html: body.html }); return Response.json({ id: `email_${outbox.emails.length}` })
      case 'api.paystack.co': {
        const paid = outbox.payments.get(decodeURIComponent(url.pathname.split('/').pop()))
        return Response.json({ status: true, data: paid ?? { status: 'abandoned', amount: 0, currency: 'NGN' } })
      }
      case 'api.elevenlabs.io': return new Response(new Uint8Array(64), { headers: { 'content-type': 'audio/mpeg' } })
      // No papers found. FYPro has to manage without them.
      case 'api.semanticscholar.org': return Response.json({ total: 0, data: [] })
      case 'api.openalex.org': return Response.json({ meta: { count: 0 }, results: [] })
      case 'api.crossref.org': return Response.json({ status: 'ok', message: { items: [] } })
    }
    outbox.unexpected.push(`${init.method ?? 'GET'} ${url.origin}${url.pathname}${body?.system ? ` with a prompt that has no answer in claude.js: ${JSON.stringify(body.system).slice(0, 120)}` : ''}`)
    throw new Error(`The tests are not allowed to reach ${url.origin}${url.pathname}`)
  }
}
