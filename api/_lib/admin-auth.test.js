import { describe, it, expect, vi, beforeEach } from 'vitest'

const getUser = vi.fn()
vi.mock('./supabase-admin.js', () => ({ supabaseAdmin: { auth: { getUser: (...a) => getUser(...a) } } }))
const { verifyAdmin } = await import('./admin-auth.js')

const tokenWith = (claims) => ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.')
const call = async (token) => {
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this } }
  const user = await verifyAdmin({ headers: token ? { authorization: `Bearer ${token}` } : {} }, res)
  return { user, res }
}

describe('who counts as the admin', () => {
  beforeEach(() => {
    process.env.ADMIN_EMAIL = 'owner@example.com'
    getUser.mockReset().mockResolvedValue({ data: { user: { id: 'me', email: 'owner@example.com' } }, error: null })
  })

  it('lets the owner in after the second step', async () => {
    expect((await call(tokenWith({ aal: 'aal2' }))).user).toMatchObject({ id: 'me' })
  })
  it.each([
    ['a password alone', tokenWith({ aal: 'aal1' })],
    ['a session that says nothing about the second step', tokenWith({})],
    ['a session it cannot read', 'not-a-token'],
  ])('refuses the owner with %s, and says why', async (_, token) => {
    const { user, res } = await call(token)
    expect(user).toBeNull()
    expect(res.statusCode).toBe(403)
    expect(res.body.code).toBe('second_step')
  })
  it('refuses anyone else, and does not mention the second step to them', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'x', email: 'other@example.com' } }, error: null })
    const { user, res } = await call(tokenWith({ aal: 'aal2' }))
    expect(user).toBeNull()
    expect(res.statusCode).toBe(403)
    expect(res.body.code).toBeUndefined()
  })
  it('refuses a session Supabase does not accept', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'bad' } })
    expect((await call(tokenWith({ aal: 'aal2' }))).res.statusCode).toBe(401)
  })
  it('refuses everyone when no admin email is set', async () => {
    delete process.env.ADMIN_EMAIL
    expect((await call(tokenWith({ aal: 'aal2' }))).res.statusCode).toBe(403)
  })
})
