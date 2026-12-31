// The owner's own test accounts, ticked in admin. They stay as they are; they just don't count in the numbers.
// Payments whose account was deleted have no owner, so those are ticked one by one, by reference.
import { supabaseAdmin } from './supabase-admin.js'

const KEY = 'test_accounts' // app_config
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const nothing = () => ({ accounts: [], payments: [] })

export function readList(value) {
  try {
    const { accounts, payments } = JSON.parse(value)
    return {
      accounts: Array.isArray(accounts) ? accounts.filter(id => typeof id === 'string' && UUID.test(id)) : [],
      payments: Array.isArray(payments) ? payments.filter(ref => typeof ref === 'string') : [],
    }
  } catch {
    return nothing()
  }
}

/** Never throws: if the list can't be read, everything counts. */
export async function testAccounts() {
  try {
    const { data } = await supabaseAdmin.from('app_config').select('value').eq('key', KEY).maybeSingle()
    return readList(data?.value)
  } catch {
    return nothing()
  }
}

export async function saveTestAccounts(list) {
  const { error } = await supabaseAdmin.from('app_config')
    .upsert({ key: KEY, value: JSON.stringify(list), updated_at: new Date().toISOString() })
  if (error) throw error
}

export function realOnly(rows, list, idField = 'user_id') {
  const accounts = new Set(list.accounts)
  const payments = new Set(list.payments)
  return (rows || []).filter(row => !accounts.has(row[idField]) && !payments.has(row.paystack_reference))
}

/** For queries that only count. The ids are checked in readList, so they are safe to put in the filter. */
export function without(query, column, list) {
  return list.accounts.length ? query.not(column, 'in', `(${list.accounts.join(',')})`) : query
}
