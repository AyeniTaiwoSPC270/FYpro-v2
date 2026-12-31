// Stands in for Supabase: sign-in, and the part of its database API that our code uses.
// Every request runs in Postgres as the person who sent it, so the real access rules decide.
import { Buffer } from 'node:buffer'
import { createHmac, randomUUID } from 'node:crypto'
import { openDatabase } from './database.js'
import { LOGIN_CODE } from '../settings.js'

const SECRET = 'only-for-tests'
const b64 = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')
const sign = body => createHmac('sha256', SECRET).update(body).digest('base64url')
export const makeToken = claims => {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`
  return `${body}.${sign(body)}`
}
const readToken = token => {
  const [head, body, sig] = String(token ?? '').split('.')
  if (!sig || sign(`${head}.${body}`) !== sig) return null
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString())
  return claims.exp && claims.exp < Date.now() / 1000 ? null : claims
}
const inTenYears = () => Math.floor(Date.now() / 1000) + 315360000
export const ANON_KEY = makeToken({ role: 'anon', exp: inTenYears() })
export const SERVICE_KEY = makeToken({ role: 'service_role', exp: inTenYears() })

const name = word => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(word)) throw Object.assign(new Error(`Not a column or table name: ${word}`), { code: 'PGRST100' })
  return `"${word}"`
}
const text = value => `'${String(value).replace(/'/g, "''")}'`
const splitTop = list => {
  const parts = []
  let depth = 0, quoted = false, part = ''
  for (const c of list) {
    if (c === '"') quoted = !quoted
    if (!quoted && c === '(') depth++
    if (!quoted && c === ')') depth--
    if (c === ',' && !depth && !quoted) { parts.push(part); part = '' } else part += c
  }
  return part ? [...parts, part] : parts
}
const unquote = word => word.replace(/^"(.*)"$/, '$1')

const COMPARE = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'LIKE', ilike: 'ILIKE', cs: '@>', cd: '<@' }
function condition(column, filter) {
  const [op, ...rest] = filter.split('.')
  const value = rest.join('.')
  if (op === 'not') return `NOT (${condition(column, value)})`
  if (op === 'is' && ['null', 'true', 'false'].includes(value)) return `${name(column)} IS ${value}`
  if (op === 'in') return `${name(column)} IN (${splitTop(value.slice(1, -1)).map(v => text(unquote(v))).join(',') || 'NULL'})`
  if (!COMPARE[op]) throw Object.assign(new Error(`The pretend database does not know the filter "${filter}"`), { code: 'PGRST100' })
  return `${name(column)} ${COMPARE[op]} ${text(op.endsWith('like') ? value.replace(/\*/g, '%') : value)}`
}
const anyOf = list => `(${splitTop(list.slice(1, -1)).map(part => condition(part.slice(0, part.indexOf('.')), part.slice(part.indexOf('.') + 1))).join(' OR ')})`

const NOT_FILTERS = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']
const where = query => {
  const all = [...query].filter(([key]) => !NOT_FILTERS.includes(key)).map(([key, value]) => (key === 'or' ? anyOf(value) : condition(key, value)))
  return all.length ? ` WHERE ${all.join(' AND ')}` : ''
}
const order = query => (query.get('order') ? ` ORDER BY ${query.get('order').split(',').map(part => {
  const [column, way, nulls] = part.split('.')
  return `${name(column)} ${way === 'desc' ? 'DESC' : 'ASC'}${nulls ? ` NULLS ${nulls === 'nullsfirst' ? 'FIRST' : 'LAST'}` : ''}`
}).join(', ')}` : '')

export async function openSupabase(home, outbox) {
  const db = await openDatabase()
  const refresh = new Map()  // refresh token → { user, session }
  const links = new Map()    // the code in an emailed link → { user, type }
  const sessions = new Map() // session → 'aal1', or 'aal2' once they also typed a code
  const factors = new Map()  // person → their authenticator app

  // `projects(title)`: follows the foreign key, whichever side it is on.
  async function columns(tx, table, select) {
    const parts = []
    for (const part of splitTop((select || '*').replace(/\s+/g, ''))) {
      const [, other, inside] = part.match(/^([a-z_]+)\((.*)\)$/) ?? []
      if (!other) { parts.push(part === '*' ? `${name(table)}.*` : `${name(table)}.${name(part)}`); continue }
      const { rows: [key] } = await tx.query(`
        SELECT c.conrelid = $1::regclass AS mine, a.attname AS from_column, b.attname AS to_column,
          EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indisunique AND i.indkey::text = a.attnum::text) AS once
        FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attnum = c.confkey[1]
        WHERE c.contype = 'f' AND ((c.conrelid = $1::regclass AND c.confrelid = $2::regclass) OR (c.conrelid = $2::regclass AND c.confrelid = $1::regclass)) LIMIT 1`,
      [`public.${name(table)}`, `public.${name(other)}`])
      if (!key) throw Object.assign(new Error(`No link between ${table} and ${other}`), { code: 'PGRST200' })
      const [theirs, ours] = key.mine ? [key.to_column, key.from_column] : [key.from_column, key.to_column]
      const rows = `SELECT ${inside === '*' ? '*' : splitTop(inside).map(name).join(', ')} FROM public.${name(other)} o WHERE o.${name(theirs)} = ${name(table)}.${name(ours)}`
      parts.push(`${key.mine || key.once ? `(SELECT row_to_json(r) FROM (${rows}) r)` : `(SELECT coalesce(json_agg(r), '[]') FROM (${rows}) r)`} AS ${name(other)}`)
    }
    return parts.join(', ')
  }

  async function rest({ method, path, query, headers, body }, claims) {
    const prefer = String(headers.prefer ?? '')
    const single = String(headers.accept ?? '').includes('vnd.pgrst.object')
    const reply = (status, rows, extra = {}) => {
      if (!single) return { status, body: rows, headers: extra }
      return rows.length === 1 ? { status, body: rows[0], headers: extra }
        : { status: 406, body: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null } }
    }
    try {
      return await db.transaction(async tx => {
        await tx.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)])
        await tx.exec(`SET LOCAL ROLE ${name(claims.role)}`)

        if (path.startsWith('rpc/')) {
          const args = Object.entries(body ?? {}).map(([key, value]) => `${name(key)} => ${value === null ? 'NULL' : text(typeof value === 'object' ? JSON.stringify(value) : value)}`)
          const { rows } = await tx.query(`SELECT to_jsonb(f) AS f FROM public.${name(path.slice(4))}(${args.join(', ')}) f`)
          const isSet = (await tx.query('SELECT proretset FROM pg_proc WHERE proname = $1', [path.slice(4)])).rows[0]?.proretset
          return isSet ? reply(200, rows.map(r => r.f)) : { status: 200, body: rows[0]?.f ?? null }
        }

        const table = name(path), full = `public.${table}`
        const wants = prefer.includes('return=representation')
        const rowsOf = async sql => (await tx.query(`SELECT coalesce(json_agg(x), '[]')::text AS json FROM (${sql}) x`)).rows[0].json
        const changed = async sql => {
          if (!wants) { await tx.query(sql); return { status: method === 'POST' ? 201 : 204 } }
          const json = (await tx.query(`WITH ${table} AS (${sql} RETURNING *) SELECT coalesce(json_agg(x), '[]')::text AS json FROM (SELECT ${await columns(tx, path, query.get('select'))} FROM ${table}) x`)).rows[0].json
          return reply(method === 'POST' ? 201 : 200, JSON.parse(json))
        }

        if (method === 'GET' || method === 'HEAD') {
          const limit = query.get('limit') ? ` LIMIT ${Number(query.get('limit'))}` : ''
          const offset = query.get('offset') ? ` OFFSET ${Number(query.get('offset'))}` : ''
          const rows = JSON.parse(await rowsOf(`SELECT ${await columns(tx, path, query.get('select'))} FROM ${full} ${table}${where(query)}${order(query)}${limit}${offset}`))
          const total = prefer.includes('count=') ? (await tx.query(`SELECT count(*)::int AS n FROM ${full}${where(query)}`)).rows[0].n : '*'
          return reply(200, rows, { 'content-range': `${rows.length ? `0-${rows.length - 1}` : '*'}/${total}` })
        }
        if (method === 'DELETE') return changed(`DELETE FROM ${full}${where(query)}`)

        const given = [body].flat()
        const list = [...new Set(given.flatMap(row => Object.keys(row)))].map(name)
        if (method === 'PATCH') {
          return changed(`UPDATE ${full} SET (${list}) = (SELECT ${list} FROM jsonb_populate_record(NULL::${full}, ${text(JSON.stringify(body))}))${where(query)}`)
        }
        const insert = `INSERT INTO ${full} (${list}) SELECT ${list} FROM jsonb_populate_recordset(NULL::${full}, ${text(JSON.stringify(given))})`
        if (!prefer.includes('resolution=')) return changed(insert)
        const keys = query.get('on_conflict')?.split(',').map(name)
          ?? (await tx.query("SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid = $1::regclass AND i.indisprimary", [full])).rows.map(r => name(r.attname))
        const rest = list.filter(c => !keys.includes(c))
        return changed(`${insert} ON CONFLICT (${keys}) DO ${prefer.includes('ignore') || !rest.length ? 'NOTHING' : `UPDATE SET ${rest.map(c => `${c} = EXCLUDED.${c}`).join(', ')}`}`)
      })
    } catch (err) {
      const status = { 42501: claims.role === 'anon' ? 401 : 403, 23505: 409, 23503: 409, '42P01': 404, 42883: 404 }[err.code] ?? 400
      return { status, body: { code: err.code ?? 'XX000', message: err.message, details: err.detail ?? null, hint: err.hint ?? null } }
    }
  }

  const find = async (column, value) => (await db.query(`SELECT *, crypt($2, password) = password AS fits FROM auth.users WHERE ${column} = $1`, [value.email ?? value, value.password ?? ''])).rows[0]
  const person = u => ({
    id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at, confirmed_at: u.email_confirmed_at,
    user_metadata: u.raw_user_meta_data, app_metadata: { provider: 'email', providers: ['email'], ...u.raw_app_meta_data }, created_at: u.created_at,
    identities: [{ id: u.id, identity_id: u.id, user_id: u.id, provider: 'email', identity_data: { email: u.email }, created_at: u.created_at, updated_at: u.created_at }], factors: factors.has(u.id) ? [factors.get(u.id)] : [],
  })
  function signIn(u, session = randomUUID()) {
    if (!sessions.has(session)) sessions.set(session, 'aal1')
    const token = randomUUID()
    refresh.set(token, { id: u.id, session })
    const exp = Math.floor(Date.now() / 1000) + 3600
    return {
      access_token: makeToken({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, session_id: session, aal: sessions.get(session), user_metadata: u.raw_user_meta_data, exp }),
      token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: token, user: person(u),
    }
  }
  // Supabase only looks for the return address in the query, never in the JSON. Without one, people land on the home page.
  function sendLink(u, type, subject, back) {
    const code = randomUUID().replaceAll('-', '')
    links.set(code, { id: u.id, type })
    outbox.emails.push({ to: u.email, subject, link: `${home}/auth/v1/verify?${new URLSearchParams({ token: code, type, redirect_to: back ?? home })}` })
  }
  const refuse = (status, code, message) => ({ status, body: { code: status, error_code: code, msg: message, message } })

  async function auth({ method, path, query, body }, claims) {
    const signedIn = async () => (claims?.sub && sessions.has(claims.session_id) ? find('id', claims.sub) : null)
    const call = `${method} ${path}`

    if (call === 'POST signup') {
      const already = await find('email', body.email)
      if (already) return { status: 200, body: { ...person(already), id: randomUUID(), identities: [] } }
      const { rows: [u] } = await db.query("INSERT INTO auth.users (email, password, raw_user_meta_data) VALUES ($1, crypt($2, gen_salt('bf', 4)), $3) RETURNING *", [body.email.toLowerCase(), body.password, body.data ?? {}])
      sendLink(u, 'signup', 'Confirm your email', query.get('redirect_to'))
      return { status: 200, body: person(u) }
    }
    if (call === 'POST token') {
      if (query.get('grant_type') === 'refresh_token') {
        const held = refresh.get(body.refresh_token)
        if (!held || !sessions.has(held.session)) return refuse(400, 'refresh_token_not_found', 'Invalid Refresh Token')
        refresh.delete(body.refresh_token)
        return { status: 200, body: signIn(await find('id', held.id), held.session) }
      }
      const u = await find('email', { email: body.email.toLowerCase(), password: body.password })
      if (!u?.fits) return refuse(400, 'invalid_credentials', 'Invalid login credentials')
      if (!u.email_confirmed_at) return refuse(400, 'email_not_confirmed', 'Email not confirmed')
      if (u.banned_until > new Date()) return refuse(400, 'user_banned', 'User is banned')
      return { status: 200, body: signIn(u) }
    }
    if (call === 'GET verify') { // the link in the email
      const back = query.get('redirect_to'), held = links.get(query.get('token'))
      if (held?.type !== query.get('type')) return { status: 303, headers: { location: `${back}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired` } }
      links.delete(query.get('token'))
      const { rows: [u] } = await db.query('UPDATE auth.users SET email_confirmed_at = coalesce(email_confirmed_at, now()) WHERE id = $1 RETURNING *', [held.id])
      const { access_token, refresh_token, expires_in, expires_at, token_type } = signIn(u)
      return { status: 303, headers: { location: `${back}#${new URLSearchParams({ access_token, expires_at, expires_in, refresh_token, token_type, type: held.type })}` } }
    }
    if (call === 'POST recover') {
      const u = await find('email', body.email.toLowerCase())
      if (u) sendLink(u, 'recovery', 'Reset your password', query.get('redirect_to'))
      return { status: 200, body: {} }
    }
    if (call === 'POST resend') {
      const u = await find('email', body.email.toLowerCase())
      if (u && !u.email_confirmed_at) sendLink(u, 'signup', 'Confirm your email', query.get('redirect_to'))
      return { status: 200, body: {} }
    }
    if (call === 'POST logout') {
      const mine = query.get('scope') === 'local'
      for (const [token, held] of refresh) if (held.id === claims?.sub && (!mine || held.session === claims.session_id)) { sessions.delete(held.session); refresh.delete(token) }
      return { status: 204 }
    }
    if (path === 'user') {
      const u = await signedIn()
      if (!u) return refuse(403, 'session_not_found', 'Session from session_id claim in JWT does not exist')
      if (method === 'GET') return { status: 200, body: person(u) }
      const { rows: [next] } = await db.query(
        `UPDATE auth.users SET raw_user_meta_data = raw_user_meta_data || $2, password = CASE WHEN $3::text IS NULL THEN password ELSE crypt($3, gen_salt('bf', 4)) END WHERE id = $1 RETURNING *`,
        [u.id, body.data ?? {}, body.password ?? null])
      return { status: 200, body: person(next) }
    }
    // A login code from an authenticator app. The right one is always LOGIN_CODE.
    const [, act] = path.match(/^factors\/[\w-]+\/(challenge|verify)$/) ?? []
    if (path.startsWith('factors')) {
      const u = await signedIn()
      if (!u) return refuse(403, 'session_not_found', 'Not signed in')
      if (call === 'POST factors') {
        factors.set(u.id, { id: randomUUID(), factor_type: 'totp', friendly_name: body.friendly_name, status: 'unverified' })
        return { status: 200, body: { id: factors.get(u.id).id, type: 'totp', friendly_name: body.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'PRETEND', uri: '' } } }
      }
      if (act === 'challenge') return { status: 200, body: { id: randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 } }
      if (act === 'verify') {
        if (body.code !== LOGIN_CODE) return refuse(422, 'mfa_verification_failed', 'Invalid TOTP code entered')
        factors.get(u.id).status = 'verified'
        sessions.set(claims.session_id, 'aal2')
        return { status: 200, body: signIn(u, claims.session_id) }
      }
    }
    if (call === 'GET admin/users' && claims?.role === 'service_role') {
      const { rows } = await db.query('SELECT * FROM auth.users ORDER BY created_at DESC')
      return { status: 200, body: { users: rows.map(person), aud: 'authenticated' } }
    }
    const [, id] = path.match(/^admin\/users\/([\w-]+)$/) ?? []
    if (id && claims?.role === 'service_role') {
      const u = await find('id', id)
      if (!u) return refuse(404, 'user_not_found', 'User not found')
      if (method === 'DELETE') await db.query('DELETE FROM auth.users WHERE id = $1', [id])
      return { status: 200, body: person(u) }
    }
    return refuse(501, 'not_pretended', `The pretend Supabase does not do ${call}`)
  }

  return {
    db,
    /** @returns {Promise<{ status: number, body?: any, headers?: object } | null>} null when it is not a Supabase address */
    async answer(request) {
      const [, area, path] = request.path.match(/^\/(auth|rest)\/v1\/(.*)$/) ?? []
      if (!area) return null
      const claims = readToken((request.headers.authorization ?? '').replace(/^Bearer /, '') || request.headers.apikey)
      if (area === 'auth') return auth({ ...request, path }, claims)
      if (!claims) return { status: 401, body: { code: 'PGRST301', message: 'JWT expired or not valid' } }
      return rest({ ...request, path }, claims)
    },
  }
}
