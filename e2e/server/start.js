// FYPro on this computer, the way Vercel serves it: the built pages, the real files in api/, middleware.js and the
// rules in vercel.json. Only the services outside are pretend (supabase.js and outside.js).
import { Buffer } from 'node:buffer'
import { createHash, createHmac } from 'node:crypto'
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs'
import http from 'node:http'
import { extname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ANON_KEY, openSupabase, SERVICE_KEY } from './supabase.js'
import { closeTheDoors, openOutbox, REDIS_URL } from './outside.js'
import { ADMIN_EMAIL, PORT } from '../settings.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const dist = join(root, 'node_modules/.cache/e2e')
const home = `http://localhost:${PORT}`
const PAYSTACK_SECRET = 'sk_test_pretend'

// Nothing from this computer's own settings may get in.
for (const key of Object.keys(process.env)) if (/^(VITE_|SUPABASE|ANTHROPIC|PAYSTACK|UPSTASH|RESEND|TELEGRAM|SENTRY|EL_|POSTHOG|OPENALEX|SEMANTIC|BACKUP|TURNSTILE|VERCEL)/.test(key)) delete process.env[key]
const page = {
  VITE_SUPABASE_URL: home, VITE_SUPABASE_ANON_KEY: ANON_KEY, VITE_PAYSTACK_PUBLIC_KEY: 'pk_test_pretend',
  VITE_ADMIN_EMAIL_HASH: createHash('sha256').update(ADMIN_EMAIL).digest('hex'),
  VITE_POSTHOG_KEY: '', VITE_SENTRY_DSN: '', VITE_APP_ENV: '', VITE_TURNSTILE_SITE_KEY: '',
}
Object.assign(process.env, page, {
  APP_URL: home, SUPABASE_URL: home, SUPABASE_ANON_KEY: ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, UPSTASH_REDIS_REST_URL: REDIS_URL, UPSTASH_REDIS_REST_TOKEN: 'pretend',
  ANTHROPIC_API_KEY: 'pretend', PAYSTACK_SECRET_KEY: PAYSTACK_SECRET, PAYSTACK_PUBLIC_KEY: 'pk_test_pretend', RESEND_API_KEY: 'pretend', EL_API_KEY: 'pretend',
  TELEGRAM_BOT_TOKEN: 'pretend', TELEGRAM_CHAT_ID: '1', TELEGRAM_WEBHOOK_SECRET: 'pretend', CRON_SECRET: 'pretend', ADMIN_EMAIL, DAILY_CAP_USD: '10',
})

if (!process.env.E2E_KEEP_BUILD || !existsSync(dist)) {
  const { build } = await import('vite')
  rmSync(dist, { recursive: true, force: true })
  await build({ root, logLevel: 'warn', envDir: false, build: { outDir: dist, emptyOutDir: true } })
}
const outbox = openOutbox()
const supabase = await openSupabase(home, outbox)
closeTheDoors(home, outbox)

// ── vercel.json ──
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
const matches = (source, path) => new RegExp(`^${source.replace(/:path\*/g, '.*')}$`).test(path)
const { default: middleware } = await import('../../middleware.js')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain', '.xml': 'application/xml', '.md': 'text/plain' }

function file(path) {
  if (path.includes('..')) return null
  // The build makes one page. On the live site prerender.mjs then draws the public ones ahead of time.
  const rewritten = vercel.rewrites.some(r => matches(r.source, path))
  const own = join(dist, path)
  if (!rewritten && path !== '/' && existsSync(own) && statSync(own).isFile()) return own
  return extname(path) ? null : join(dist, 'index.html')
}

// ── api/ ──
const load = name => import(pathToFileURL(['js', 'ts'].map(end => join(root, `api/${name}.${end}`)).find(existsSync) ?? '').href)
const readBody = async req => { const parts = []; for await (const part of req) parts.push(part); return Buffer.concat(parts) }

async function runApi(name, url, req, res) {
  let api
  try { api = await load(name) } catch (err) { console.error(err); res.statusCode = 404; res.end('NOT_FOUND'); return }
  req.query = Object.fromEntries(url.searchParams)
  if (api.config?.api?.bodyParser !== false) {
    const raw = await readBody(req)
    req.body = raw.length && /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(raw) : raw.length ? raw : undefined
  }
  res.status = code => { res.statusCode = code; return res }
  res.json = value => { res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(value)); return res }
  res.send = value => { res.end(value); return res }
  await api.default(req, res)
}

// ── For the tests only ──
const HELP = {
  outbox: () => ({ ...outbox, payments: undefined }),
  sql: async ({ sql, values }) => (await supabase.db.query(sql, values)).rows,
  /** What Paystack will say about a payment when our server asks. */
  paystack: ({ reference, ...paid }) => { outbox.payments.set(reference, { currency: 'NGN', ...paid }); return {} },
  /** Paystack telling our server about a payment, signed the way they do. */
  webhook: async ({ event, secret = PAYSTACK_SECRET }) => {
    const body = JSON.stringify(event)
    const reply = await fetch(`${home}/api/payments`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-paystack-signature': createHmac('sha512', secret).update(body).digest('hex') } })
    return { status: reply.status }
  },
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, home)
  try {
    if (url.pathname.startsWith('/__test/')) {
      const raw = await readBody(req)
      const out = await HELP[url.pathname.slice(8)](raw.length ? JSON.parse(raw) : {})
      res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out)); return
    }
    if (/^\/(auth|rest)\/v1\//.test(url.pathname)) {
      const raw = await readBody(req)
      const reply = await supabase.answer({ method: req.method, path: url.pathname, query: url.searchParams, headers: req.headers, body: raw.length ? JSON.parse(raw) : undefined })
      if (reply.status >= 400 && ![401, 406].includes(reply.status)) console.log(`[supabase] ${req.method} ${url.pathname}${url.search} → ${reply.status} ${JSON.stringify(reply.body)}`)
      res.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers })
      res.end(reply.body === undefined || req.method === 'HEAD' ? undefined : JSON.stringify(reply.body)); return
    }

    for (const rule of vercel.headers) if (matches(rule.source, url.pathname)) for (const { key, value } of rule.headers) res.setHeader(key, value)
    const moved = vercel.redirects.find(r => matches(r.source, url.pathname))
    if (moved) { res.writeHead(308, { location: moved.destination }); res.end(); return }
    const stopped = await middleware(new Request(url, { method: req.method, headers: req.headers }))
    if (stopped) { res.writeHead(stopped.status, Object.fromEntries(stopped.headers)); res.end(await stopped.text()); return }

    if (url.pathname.startsWith('/api/')) { await runApi(url.pathname.slice(5), url, req, res); return }
    const path = file(decodeURIComponent(url.pathname))
    if (!path) { res.statusCode = 404; res.end('NOT_FOUND'); return }
    res.setHeader('content-type', TYPES[extname(path)] ?? 'application/octet-stream')
    res.end(readFileSync(path))
  } catch (err) {
    console.error(`[e2e] ${req.method} ${req.url}`, err)
    if (!res.headersSent) res.statusCode = 500
    res.end()
  }
})
server.on('upgrade', (req, socket) => socket.destroy()) // live updates are not pretended
server.listen(PORT, () => console.log(`FYPro for tests: ${home}`))
