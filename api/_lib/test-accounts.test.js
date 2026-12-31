import { describe, it, expect, vi } from 'vitest'
vi.mock('./supabase-admin.js', () => ({ supabaseAdmin: {} }))
const { readList, realOnly, without } = await import('./test-accounts.js')

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('readList', () => {
  it('is empty when nothing is saved or the value is broken', () => {
    for (const value of [undefined, null, '', 'not json', '{"accounts":"x"}']) {
      expect(readList(value)).toEqual({ accounts: [], payments: [] })
    }
  })
  it('keeps real ids only, so nothing else reaches a query', () => {
    expect(readList(JSON.stringify({ accounts: [A, 'x),(', 5], payments: ['FYPRO_1', 7] })))
      .toEqual({ accounts: [A], payments: ['FYPRO_1'] })
  })
})

describe('realOnly', () => {
  const list = { accounts: [A], payments: ['OLD_1'] }
  it('leaves out ticked accounts and ticked payments', () => {
    const rows = [
      { user_id: A, paystack_reference: 'r1' },
      { user_id: B, paystack_reference: 'r2' },
      { user_id: null, paystack_reference: 'OLD_1' },
      { user_id: null, paystack_reference: 'OLD_2' },
    ]
    expect(realOnly(rows, list).map(r => r.paystack_reference)).toEqual(['r2', 'OLD_2'])
  })
  it('matches accounts by their own id when told to, and copes with no rows', () => {
    expect(realOnly([{ id: A }, { id: B }], list, 'id')).toEqual([{ id: B }])
    expect(realOnly(null, list)).toEqual([])
  })
})

describe('without', () => {
  it('adds a filter only when someone is ticked', () => {
    const query = { not: vi.fn(() => 'filtered') }
    expect(without(query, 'user_id', { accounts: [] })).toBe(query)
    expect(without(query, 'user_id', { accounts: [A, B] })).toBe('filtered')
    expect(query.not).toHaveBeenCalledWith('user_id', 'in', `(${A},${B})`)
  })
})
