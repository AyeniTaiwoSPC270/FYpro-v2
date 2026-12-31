import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const rows = { users: [{ id: 'a' }], projects: Array.from({ length: 1203 }, (_, i) => ({ id: i })), ai_call_log: [{ id: 1 }] }
const asked = []
const from = (table) => {
  const q = { order: (c) => { asked.push([table, c]); return q }, range: async (a, b) => ({ data: rows[table].slice(a, b + 1), count: rows[table].length, error: null }) }
  return { select: () => q }
}
const listUsers = vi.fn(async () => ({ data: { users: [{ id: 'a', email: 'x@example.com' }] }, error: null }))
vi.mock('./supabase-admin.js', () => ({ supabaseAdmin: { from: (t) => from(t), auth: { admin: { listUsers: (...a) => listUsers(...a) } } } }))
const { lock, unlock, runBackup, asSql } = await import('./backup.js')

const definitions = Object.fromEntries(Object.keys(rows).map(t => [t, { properties: { id: { description: 'Note:\nThis is a Primary Key.<pk/>' }, title: {} } }]))
const PASSWORD = 'a long enough password'

describe('the nightly backup', () => {
  let saved
  beforeEach(() => {
    saved = null
    asked.length = 0
    Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k', BACKUP_PASSWORD: PASSWORD, BACKUP_CF_ACCOUNT: 'acc', BACKUP_CF_STORE: 'store', BACKUP_CF_TOKEN: 'tok' })
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url).startsWith('https://db.example')) return new Response(JSON.stringify({ definitions }))
      saved = { url: String(url), init }
      return new Response('{"success":true}')
    }))
  })
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.BACKUP_PASSWORD })

  it('saves every row, more than one page of them, and it opens with the password', async () => {
    const done = await runBackup(new Date('2027-01-02T20:00:00Z'))
    expect(done).toMatchObject({ saved: true, rows: 1204 })
    const file = unlock(saved.init.body, PASSWORD)
    expect(file.tables.projects).toHaveLength(1203)
    expect(file.accounts[0].email).toBe('x@example.com')
    expect(asked).toContainEqual(['projects', 'id'])
  })
  it('leaves the logs out', async () => {
    await runBackup()
    expect(unlock(saved.init.body, PASSWORD).tables.ai_call_log).toBeUndefined()
  })
  it('is deleted before the 30 days the privacy page promises', async () => {
    await runBackup(new Date('2027-01-02T20:00:00Z'))
    const url = new URL(saved.url)
    expect(url.pathname).toMatch(/\/values\/2027-01-02$/)
    expect(Number(url.searchParams.get('expiration_ttl'))).toBeLessThan(30 * 86400)
  })
  it('can’t be read without the password or after a change', () => {
    const file = lock({ secret: 'chapter one' }, PASSWORD)
    expect(file.toString('latin1')).not.toContain('chapter')
    expect(() => unlock(file, 'another password here')).toThrow()
    file[file.length - 1] ^= 1
    expect(() => unlock(file, PASSWORD)).toThrow()
  })
  it('does nothing until it is set up', async () => {
    delete process.env.BACKUP_PASSWORD
    expect(await runBackup()).toEqual({ saved: false, reason: 'not set up' })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('fails loudly when a table is cut short, or the store refuses', async () => {
    const whole = rows.projects
    rows.projects = Object.assign([{ id: 1 }], { slice: () => [] })
    await expect(runBackup()).rejects.toThrow('projects')
    rows.projects = whole
    fetch.mockImplementation(async (url) => String(url).startsWith('https://db') ? new Response(JSON.stringify({ definitions })) : new Response('no', { status: 403 }))
    await expect(runBackup()).rejects.toThrow('403')
  })
  it('fails when the list of tables is missing the ones that matter', async () => {
    fetch.mockImplementation(async () => new Response(JSON.stringify({ definitions: {} })))
    await expect(runBackup()).rejects.toThrow('list of tables')
  })
  it('puts text with quotes and dollar signs back safely', () => {
    const sql = asSql({ projects: [{ title: "it's $$ $x$ '); drop table users; --" }], users: [] })
    expect(sql).toContain("json_populate_recordset(null::public.\"projects\", '[{\"title\":\"it''s $$ $x$ ''); drop table users; --\"}]')")
    expect(sql).toContain('ON CONFLICT DO NOTHING')
    expect(sql).not.toContain('"users"')
  })
})
