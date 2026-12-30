// Tests for helper codes. A small in-memory database stands in for Supabase, so what is
// checked is what ends up saved: who earns, how much, and only after the money arrived.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ tables: {}, broken: false }))
vi.mock('./supabase-admin.js', () => ({
  supabaseAdmin: {
    from(name) {
      const tests = []
      let write = null
      const run = () => {
        if (db.broken) return { data: null, error: { message: 'down' } }
        const table = (db.tables[name] ||= [])
        if (write?.insert) {
          if (name === 'helpers' && table.some(r => r.code === write.insert.code)) return { data: null, error: { code: '23505' } }
          table.push({ id: `${name}-${table.length + 1}`, active: true, status: 'owed', confirmed_at: null, created_at: '2027-01-20T10:00:00Z', ...write.insert })
          return { data: null, error: null }
        }
        if (write?.upsert) { db.tables[name] = [...table.filter(r => r.key !== write.upsert.key), write.upsert]; return { data: null, error: null } }
        const found = table.filter(r => tests.every(t => t(r)))
        if (write?.update) found.forEach(r => Object.assign(r, write.update))
        return { data: found.map(r => ({ ...r })), error: null }
      }
      const q = {
        select: () => q, order: () => q, limit: () => q,
        insert: v => { write = { insert: v }; return q }, upsert: v => { write = { upsert: v }; return q }, update: v => { write = { update: v }; return q },
        eq: (k, v) => { tests.push(r => r[k] === v); return q },
        is: (k, v) => { tests.push(r => (r[k] ?? null) === v); return q },
        not: (k, _, v) => { tests.push(r => (r[k] ?? null) !== v); return q },
        in: (k, v) => { tests.push(r => v.includes(r[k])); return q },
        maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error } },
        then: (ok, no) => Promise.resolve(run()).then(ok, no),
      }
      return q
    },
  },
}))

const lib = await import('./helpers.js')
const student = { id: 'u1', email: 'student@example.com' }
const pay = (over = {}) => lib.noteHelperSale({ code: 'tobi', user: student, reference: 'R1', tier: 'student_pack', amountKobo: 200000, ...over })

beforeEach(async () => {
  db.broken = false
  db.tables = { users: [student], payments: [{ paystack_reference: 'R1', status: 'pending' }] }
  await lib.addHelper({ name: 'Tobi', code: 'TOBI', email: 'Tobi@Example.com' })
  await lib.setHelpersEnabled(true)
})

describe('who earns', () => {
  it('starts off until the switch is turned on', async () => {
    db.tables.app_config = []
    expect(await lib.helpersEnabled()).toBe(false)
    expect(await pay()).toBe(false)
  })
  it('saves 20% of what the student pays, for each plan', async () => {
    await pay()
    await pay({ reference: 'R2', tier: 'defense_pack', amountKobo: 350000 })
    await pay({ reference: 'R3', tier: 'defense_pack_upgrade', amountKobo: 150000 })
    expect(db.tables.helper_sales.map(s => s.owed_kobo)).toEqual([40000, 70000, 30000])
  })
  it('ignores a wrong code, a helper who is off and the helper’s own payment', async () => {
    expect(await pay({ code: 'NOBODY' })).toBe(false)
    expect(await pay({ code: "x' or 1" })).toBe(false)
    expect(await pay({ user: { id: 'u2', email: 'tobi@example.com' } })).toBe(false)
    await lib.setHelperActive('helpers-1', false)
    expect(await pay()).toBe(false)
    expect(db.tables.helper_sales).toBeUndefined()
  })
  it('never throws when the database is down, so the payment goes on', async () => {
    db.broken = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await pay()).toBe(false)
    await expect(lib.confirmHelperSale('R1')).resolves.toBeUndefined()
  })
  it('refuses a code that is taken', async () => { expect(await lib.addHelper({ name: 'Tobi 2', code: 'TOBI' })).toMatch(/taken/) })
})

describe('what is owed', () => {
  it('counts nothing until Paystack confirms', async () => {
    await pay()
    expect((await lib.listHelpers()).helpers[0]).toMatchObject({ sales: 0, owed_ngn: 0 })
    await lib.confirmHelperSale('R1')
    expect((await lib.listHelpers()).helpers[0]).toMatchObject({ sales: 1, owed_ngn: 400 })
  })
  it('picks up a paid sale whose confirmation was missed', async () => {
    await pay()
    Object.assign(db.tables.payments[0], { status: 'success', webhook_verified_at: '2027-01-21T10:00:00Z' })
    expect((await lib.listHelpers()).sales[0]).toMatchObject({ student: 'student@example.com', owed_ngn: 400 })
    expect(db.tables.helper_sales[0].confirmed_at).toBeTruthy()
  })
  it('keeps the debt when the helper is turned off or the student’s account is deleted', async () => {
    await pay(); await lib.confirmHelperSale('R1')
    await lib.setHelperActive('helpers-1', false); await lib.setHelpersEnabled(false)
    db.tables.payments = []; db.tables.users = []
    expect((await lib.listHelpers()).helpers[0].owed_ngn).toBe(400)
  })
  it('does not owe for a refund', async () => {
    await pay(); await lib.confirmHelperSale('R1')
    db.tables.payments[0].status = 'refunded'
    const got = await lib.listHelpers()
    expect(got.sales[0].refunded).toBe(true)
    expect(got.helpers[0].owed_ngn).toBe(0)
  })
  it('marks a sale once, and can undo it', async () => {
    await pay()
    expect(await lib.setSaleStatus('helper_sales-1', 'owed', 'paid')).toBe(false) // not confirmed yet
    await lib.confirmHelperSale('R1')
    expect(await lib.setSaleStatus('helper_sales-1', 'owed', 'paid')).toBe(true)
    expect(await lib.setSaleStatus('helper_sales-1', 'owed', 'paid')).toBe(false)
    expect((await lib.listHelpers()).helpers[0]).toMatchObject({ owed_ngn: 0, paid_ngn: 400 })
    expect(await lib.setSaleStatus('helper_sales-1', 'paid', 'owed')).toBe(true)
    expect((await lib.listHelpers()).helpers[0].owed_ngn).toBe(400)
  })
})
