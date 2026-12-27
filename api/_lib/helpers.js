// Helpers: people who tell students about FYPro and earn a share when their code is used.
// A code never changes the price and never stops a payment. We send helpers their money by hand.
import { supabaseAdmin } from './supabase-admin.js';

export const HELPER_SHARE = 0.2;
const SWITCH = 'helpers_enabled';
const CODE = /^[A-Z0-9]{3,12}$/;

export function cleanCode(text) {
  const code = typeof text === 'string' ? text.trim().toUpperCase() : '';
  return CODE.test(code) ? code : null;
}

export const owedKobo = amountKobo => Math.round(amountKobo * HELPER_SHARE);

const same = (a, b) => Boolean(a && b) && a.trim().toLowerCase() === b.trim().toLowerCase();

export async function helpersEnabled() {
  const { data, error } = await supabaseAdmin.from('app_config').select('value').eq('key', SWITCH).maybeSingle();
  return !error && data?.value === 'true';
}

export async function setHelpersEnabled(on) {
  const { error } = await supabaseAdmin.from('app_config')
    .upsert({ key: SWITCH, value: String(on), updated_at: new Date().toISOString() });
  if (error) throw error;
}

// The helper whose code this is, if they are switched on.
export async function findHelper(text) {
  const code = cleanCode(text);
  if (!code) return null;
  const { data, error } = await supabaseAdmin.from('helpers').select('id, email').eq('code', code).eq('active', true).maybeSingle();
  return error ? null : data;
}

// Called when a student starts paying. Never throws: a problem here must not stop the payment.
export async function noteHelperSale({ code, user, reference, tier, amountKobo }) {
  try {
    if (!cleanCode(code) || !(await helpersEnabled())) return false;
    const helper = await findHelper(code);
    if (!helper || same(helper.email, user.email)) return false; // nobody earns on their own payment
    const { error } = await supabaseAdmin.from('helper_sales').insert({
      helper_id: helper.id, user_id: user.id, payment_reference: reference,
      tier, amount_kobo: amountKobo, owed_kobo: owedKobo(amountKobo),
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[helpers] could not note the sale', { reference, message: err.message });
    return false;
  }
}

// Called once Paystack has confirmed the money. Never throws. If it fails, listHelpers() puts it right.
export async function confirmHelperSale(reference) {
  try {
    const { error } = await supabaseAdmin.from('helper_sales')
      .update({ confirmed_at: new Date().toISOString() })
      .eq('payment_reference', reference).is('confirmed_at', null);
    if (error) throw error;
  } catch (err) {
    console.error('[helpers] could not confirm the sale', { reference, message: err.message });
  }
}

async function rows(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

// Everything the Helpers tab shows.
export async function listHelpers() {
  const [enabled, helpers, all] = await Promise.all([
    helpersEnabled(),
    rows(supabaseAdmin.from('helpers').select('*').order('created_at', { ascending: false })),
    rows(supabaseAdmin.from('helper_sales').select('*').order('created_at', { ascending: false }).limit(500)),
  ]);
  const references = all.map(s => s.payment_reference);
  const ids = [...new Set(all.map(s => s.user_id).filter(Boolean))];
  const [payments, users] = await Promise.all([
    references.length ? rows(supabaseAdmin.from('payments').select('paystack_reference, status, webhook_verified_at').in('paystack_reference', references)) : [],
    ids.length ? rows(supabaseAdmin.from('users').select('id, email').in('id', ids)) : [],
  ]);
  const payment = new Map(payments.map(p => [p.paystack_reference, p]));
  const email = new Map(users.map(u => [u.id, u.email]));

  const missed = all.filter(s => !s.confirmed_at && payment.get(s.payment_reference)?.status === 'success');
  await Promise.all(missed.map(s => confirmHelperSale(s.payment_reference)));
  for (const s of missed) s.confirmed_at = payment.get(s.payment_reference).webhook_verified_at || s.created_at;

  const sales = all.filter(s => s.confirmed_at).map(s => ({
    id: s.id, helper_id: s.helper_id, tier: s.tier, status: s.status,
    student: email.get(s.user_id) || null,
    amount_ngn: s.amount_kobo / 100, owed_ngn: s.owed_kobo / 100,
    confirmed_at: s.confirmed_at, settled_at: s.settled_at,
    refunded: payment.get(s.payment_reference)?.status === 'refunded',
  })).sort((a, b) => new Date(b.confirmed_at) - new Date(a.confirmed_at));

  const sum = list => list.reduce((n, s) => n + s.owed_ngn, 0);
  return {
    enabled, sales, share: HELPER_SHARE,
    helpers: helpers.map(h => {
      const own = sales.filter(s => s.helper_id === h.id && s.status !== 'cancelled' && !s.refunded);
      return {
        id: h.id, name: h.name, whatsapp: h.whatsapp, email: h.email, code: h.code, active: h.active,
        sales: own.length, owed_ngn: sum(own.filter(s => s.status === 'owed')), paid_ngn: sum(own.filter(s => s.status === 'paid')),
      };
    }),
  };
}

export async function addHelper({ name, whatsapp, email, code }) {
  const { error } = await supabaseAdmin.from('helpers').insert({ name, whatsapp: whatsapp || null, email: email || null, code });
  if (error?.code === '23505') return 'That code is already taken. Choose another one.';
  if (error) throw error;
  return null;
}

export async function setHelperActive(id, active) {
  await rows(supabaseAdmin.from('helpers').update({ active }).eq('id', id).select('id'));
}

// `from` is what the admin was looking at, so two open tabs can't both mark one sale.
export async function setSaleStatus(id, from, to) {
  const changed = await rows(supabaseAdmin.from('helper_sales')
    .update({ status: to, settled_at: to === 'owed' ? null : new Date().toISOString() })
    .eq('id', id).eq('status', from).not('confirmed_at', 'is', null).select('id'));
  return changed.length > 0;
}
