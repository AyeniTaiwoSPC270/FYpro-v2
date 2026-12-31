import { supabaseAdmin } from './supabase-admin.js';
import { expectedAmountKobo } from './pricing.js';
import { confirmHelperSale } from './helpers.js';

export async function creditUser({ reference, paystackAmountKobo, paystackStatus, paystackCurrency, paystackGatewayResponse, source }) {
  // 1. Look up payment row by reference
  const { data: payment, error: lookupErr } = await supabaseAdmin
    .from('payments')
    .select('id, user_id, project_id, tier, amount_kobo, status, webhook_verified_at')
    .eq('paystack_reference', reference)
    .single();

  if (lookupErr || !payment) {
    const e = new Error('Unknown reference: ' + reference);
    e.code = 'KNOWN_REJECTION';
    throw e;
  }

  // 2. Idempotency: already fully processed
  if (payment.status === 'success' && payment.webhook_verified_at) {
    return { status: 'already_processed', reference, tier: payment.tier };
  }

  // 3. Paystack status must be 'success'
  // Closing the pay box asks Paystack too. Anything but a plain failure ('ongoing', 'abandoned', ...) means
  // the money may still come, so the payment is left waiting. Step 6 also credits a 'failed' one that pays later.
  if (paystackStatus !== 'success' && paystackStatus !== 'failed' && paystackStatus !== 'reversed') {
    return { status: 'pending', reference, tier: payment.tier };
  }
  if (paystackStatus !== 'success') {
    await markFailed(reference);
    const e = new Error('Paystack status not success: ' + paystackStatus);
    e.code = 'KNOWN_REJECTION';
    e.reason = paystackGatewayResponse || null;
    throw e;
  }

  // 4. Currency must be NGN
  if (paystackCurrency !== 'NGN') {
    const e = new Error('Unexpected currency: ' + paystackCurrency);
    e.code = 'KNOWN_REJECTION';
    throw e;
  }

  // 5. Amount lock — amount paid must match the price for this tier
  const expected = expectedAmountKobo(payment.tier);
  if (paystackAmountKobo !== expected) {
    console.error('[creditUser] AMOUNT MISMATCH', {
      reference,
      tier: payment.tier,
      expected,
      received: paystackAmountKobo,
    });
    await markFailed(reference);
    const e = new Error(`Amount mismatch: expected ${expected}, got ${paystackAmountKobo}`);
    e.code = 'KNOWN_REJECTION';
    throw e;
  }

  // 6. Mark payment success. The status filter is the race-condition guard: if two calls both pass
  // the idempotency check above, only one UPDATE will match. The loser gets back an empty array and must not credit.
  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('payments')
    .update({
      status: 'success',
      webhook_verified_at: new Date().toISOString(),
    })
    .eq('paystack_reference', reference)
    .in('status', ['pending', 'failed'])
    .select('id');

  if (updateErr) throw new Error('Could not mark the payment as paid: ' + updateErr.message);
  if (!updated || updated.length === 0) {
    return { status: 'already_processed', reference, tier: payment.tier };
  }

  // 7. Grant entitlement
  try {
    await grantEntitlement(payment.user_id, payment.tier, payment.amount_kobo);
  } catch (err) {
    // They paid and got nothing. Open the payment again, so that Paystack's next try gives them the plan.
    await supabaseAdmin
      .from('payments')
      .update({ status: 'pending', webhook_verified_at: null })
      .eq('paystack_reference', reference)
      .eq('status', 'success');
    throw err;
  }

  // Only now does a helper's code count. This never throws.
  await confirmHelperSale(reference);

  // Notify user — best-effort
  const TIER_LABELS = {
    student_pack:         'Student Plan',
    defense_pack:         'Defence Plan',
    defense_pack_upgrade: 'Defence Plan',
    express_defense:      'Express Defence',
    project_reset:        'Project Reset',
  };
  const tierLabel = TIER_LABELS[payment.tier] || payment.tier;
  supabaseAdmin
    .from('notifications')
    .insert({
      user_id:  payment.user_id,
      type:     'payment_confirmed',
      title:    'Payment confirmed',
      message:  `${tierLabel} activated on your account.`,
      metadata: { tier: payment.tier, amount_ngn: Math.floor(payment.amount_kobo / 100) },
    })
    .then(({ error }) => {
      if (error) console.error('[creditUser] notification insert failed:', error.message);
    });

  return { status: 'success', reference, tier: payment.tier };
}

// What each payment gives.
const FEATURE = { defense_pack_upgrade: 'defense_pack' };
const featureOf = tier => FEATURE[tier] ?? tier;

/**
 * The money went back to the student, so the plan does too, unless another payment still covers it.
 * Only call it once Paystack has said so. Returns whose it was, or null when there was nothing to take back.
 */
export async function takeBack(reference) {
  const { data, error } = await supabaseAdmin
    .from('payments')
    .update({ status: 'refunded' })
    .eq('paystack_reference', reference)
    .eq('status', 'success')
    .select('user_id, tier, amount_kobo');
  if (error) throw new Error('Could not mark the payment as refunded: ' + error.message);
  const payment = data?.[0];
  if (!payment) return null;
  if (payment.user_id) {
    try {
      await removeEntitlement(payment);
    } catch (err) {
      // Open it again, so that Paystack's next try finishes the job.
      await supabaseAdmin.from('payments').update({ status: 'success' }).eq('paystack_reference', reference).eq('status', 'refunded');
      throw err;
    }
  }
  return { user_id: payment.user_id, tier: payment.tier };
}

async function removeEntitlement({ user_id, tier, amount_kobo }) {
  const [paid, plan] = await Promise.all([
    supabaseAdmin.from('payments').select('tier').eq('user_id', user_id).eq('status', 'success'),
    supabaseAdmin.from('user_entitlements').select('paid_features, defense_packs_remaining, total_lifetime_paid_ngn').eq('user_id', user_id).maybeSingle(),
  ]);
  if (paid.error || plan.error) throw new Error('Could not read the plan: ' + (paid.error || plan.error).message);
  if (!plan.data) return;
  const feature = featureOf(tier);
  const stillPaid = (paid.data ?? []).some(p => featureOf(p.tier) === feature);
  const features = Array.isArray(plan.data.paid_features) ? plan.data.paid_features : [];
  const { error } = await supabaseAdmin.from('user_entitlements').update({
    paid_features: stillPaid ? features : features.filter(f => f !== feature),
    defense_packs_remaining: Math.max(0, (plan.data.defense_packs_remaining ?? 0) - (feature === 'defense_pack' ? 1 : 0)),
    total_lifetime_paid_ngn: Math.max(0, (plan.data.total_lifetime_paid_ngn ?? 0) - Math.floor(amount_kobo / 100)),
    updated_at: new Date().toISOString(),
  }).eq('user_id', user_id);
  if (error) throw new Error('Could not save the plan: ' + error.message);
}

// Never touches a payment that is already paid.
async function markFailed(reference) {
  await supabaseAdmin
    .from('payments')
    .update({ status: 'failed' })
    .eq('paystack_reference', reference)
    .eq('status', 'pending');
}

async function grantEntitlement(userId, tier, amountKobo) {
  // maybeSingle instead of single — avoids error when entitlements row doesn't exist yet
  const { data: current, error: readErr } = await supabaseAdmin
    .from('user_entitlements')
    .select('paid_features, defense_packs_remaining, total_lifetime_paid_ngn')
    .eq('user_id', userId)
    .maybeSingle();
  // Going on without it would replace what they already have with this one plan.
  if (readErr) throw new Error('Could not read the plan: ' + readErr.message);

  const currentFeatures = Array.isArray(current?.paid_features) ? current.paid_features : [];
  const currentDefensePacks = typeof current?.defense_packs_remaining === 'number' ? current.defense_packs_remaining : 0;
  const currentTotal = typeof current?.total_lifetime_paid_ngn === 'number' ? current.total_lifetime_paid_ngn : 0;

  const features = new Set(currentFeatures);
  let defensePacks = currentDefensePacks;

  if (tier === 'student_pack') features.add('student_pack');
  if (tier === 'defense_pack' || tier === 'defense_pack_upgrade') {
    features.add('defense_pack');
    defensePacks += 1;
  }
  if (tier === 'project_reset') features.add('project_reset');
  if (tier === 'express_defense') features.add('express_defense');

  // upsert so a missing row is created rather than silently skipped
  const { error: writeErr } = await supabaseAdmin
    .from('user_entitlements')
    .upsert({
      user_id: userId,
      paid_features: Array.from(features),
      defense_packs_remaining: defensePacks,
      total_lifetime_paid_ngn: currentTotal + Math.floor(amountKobo / 100),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
  if (writeErr) throw new Error('Could not save the plan: ' + writeErr.message);
}
