import crypto, { randomBytes } from 'crypto';
import { Sentry }              from './_lib/sentry-server.js';
import { supabaseAdmin } from './_lib/supabase-admin.js';
import { setCorsHeaders } from './_lib/cors.js';
import { expectedAmountKobo } from './_lib/pricing.js';
import { creditUser, takeBack } from './_lib/credit-user.js';
import { cleanCode, findHelper, helpersEnabled, noteHelperSale } from './_lib/helpers.js';
import { escapeTgHtml, sendTelegramAlert, sendTelegramAlertOnce } from './_lib/telegram.js';
import { rateLimitCheck } from './_lib/rate-limit.js';
import { clientIp } from './_lib/client-ip.js';
import { Resend } from 'resend';
import { receiptHtml } from './_lib/emails.js';
import { reliably } from './_lib/reliable-async.js';
import { generateTraceId, traceLog } from './_lib/trace.js';
import { validate, PaymentInitiateSchema } from './_lib/validate.js';

// bodyParser disabled so the webhook handler can access the raw body for HMAC.
// Non-webhook actions parse the body manually below.
export const config = { maxDuration: 60, api: { bodyParser: false } };

if (!process.env.PAYSTACK_SECRET_KEY) throw new Error('Missing env var: PAYSTACK_SECRET_KEY');

const resend = new Resend(process.env.RESEND_API_KEY);

const PLAN_DISPLAY_NAMES = {
  student_pack:          'Student Plan',
  defense_pack:          'Defence Plan',
  defense_pack_upgrade:  'Defence Plan (upgrade)',
  express_defense:       'Express Defence',
  project_reset:         'Project Reset',
};

async function getRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

// Never throws: the money is already in and the plan given. A receipt that will not send is
// retried, recorded, and reported to the owner.
async function sendReceiptEmail(toEmail, plan, amount, reference) {
  const planDisplay = PLAN_DISPLAY_NAMES[plan] || plan;

  const { ok } = await reliably(async () => {
    // Resend reports a refusal in its reply instead of throwing.
    const { error } = await resend.emails.send({
      from: 'FYPro <hello@fypro.com.ng>',
      to: toEmail,
      subject: `Your FYPro receipt: ${planDisplay}`,
      html: receiptHtml({ plan: planDisplay, amount, reference }),
    }, { idempotencyKey: `receipt/${reference}` }) ?? {};
    if (error) throw new Error(error.message || 'Resend refused the email');
  }, { feature: 'receipt-email', payload: { reference, plan: planDisplay } });

  if (!ok) {
    await sendTelegramAlert(`⚠️ A receipt did not send\nRef: ${escapeTgHtml(reference)}\nThe payment went through and the plan was given.`);
  }
}

function generateReference(userId) {
  const rand = randomBytes(4).toString('hex').toUpperCase();
  return `FYP_${userId}_${Date.now()}_${rand}`;
}

// ─── Webhook ──────────────────────────────────────────────────────────────────

async function handleWebhook(req, res, rawBody) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const signature = req.headers['x-paystack-signature'];
  if (!signature) {
    console.warn('[webhook] missing signature header from', clientIp(req));
    return res.status(400).json({ error: 'Missing signature' });
  }

  const computed = crypto
    .createHmac('sha512', process.env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest('hex');

  const sigBuf  = Buffer.from(signature, 'hex');
  const compBuf = Buffer.from(computed, 'hex');
  if (sigBuf.length !== compBuf.length || !crypto.timingSafeEqual(sigBuf, compBuf)) {
    console.warn('[webhook] invalid signature from', clientIp(req));
    return res.status(400).json({ error: 'Invalid signature' });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch (parseErr) {
    console.warn('[webhook] malformed JSON body from Paystack:', parseErr.message);
    return res.status(400).json({ error: 'Invalid request body' });
  }

  switch (event.event) {
    case 'charge.success': {
      try {
        const result = await creditUser({
          reference:          event.data.reference,
          paystackAmountKobo: event.data.amount,
          paystackStatus:     event.data.status,
          paystackCurrency:   event.data.currency,
          source:             'webhook',
        });
        if (result.status === 'success') {
          // Only the path that wins creditUser's race returns 'success', so the
          // receipt + alert fire exactly once even when verify and webhook both run.
          // Best-effort: a notify failure must not 500 the webhook (Paystack would retry).
          const email     = event.data.customer?.email
          const amountNGN = event.data.amount / 100
          const planName  = PLAN_DISPLAY_NAMES[result.tier] || result.tier
          try {
            const tasks = [
              sendTelegramAlertOnce(`💰 Payment received: ${escapeTgHtml(email || 'unknown')} paid ₦${amountNGN.toLocaleString('en-NG')} for ${planName}`, `tg:payment:${event.data.reference}`),
            ];
            if (email) tasks.push(sendReceiptEmail(email, planName, amountNGN, event.data.reference));
            await Promise.all(tasks);
          } catch (notifyErr) {
            console.error('[webhook] post-credit notify failed', { reference: event.data.reference, message: notifyErr.message });
          }
        }
        return res.status(200).json({ received: true, status: result.status });
      } catch (err) {
        if (err.code === 'KNOWN_REJECTION') {
          const email = event.data.customer?.email || 'unknown'
          await sendTelegramAlert(`❌ Payment failed: ${escapeTgHtml(email)} - ${escapeTgHtml(err.message)}`)
          console.warn('[webhook] known rejection', { reference: event.data.reference, reason: err.message });
          return res.status(200).json({ received: true, rejected: err.message });
        }
        console.error('[webhook] creditUser failed', { reference: event.data.reference, message: err.message });
        await sendTelegramAlert(`🚨 PAYMENT PROCESSING FAILED: ${escapeTgHtml(event.data.customer?.email || 'unknown')} paid but entitlement not granted.\nRef: ${event.data.reference}\nError: ${err.message}\nManual fix required.`);
        return res.status(500).json({ error: 'Internal error' });
      }
    }
    case 'refund.processed':
    case 'charge.dispute.create':
    case 'charge.dispute.resolve':
      return handleMoneyBack(event, res);
    default:
      return res.status(200).json({ received: true, ignored: event.event });
  }
}

// These events only tell us which payment to look at. What happened to the money comes from Paystack's own record
// of it, because a refund can be for part of the price and a dispute can end in our favour.
async function handleMoneyBack({ event, data }, res) {
  const reference = [data?.transaction_reference, data?.transaction?.reference, data?.reference]
    .find(r => typeof r === 'string' && r.startsWith('FYP_'));
  try {
    if (!reference) {
      await sendTelegramAlert(`⚠️ Paystack sent ${escapeTgHtml(event)} but FYPro can't tell which payment it is for. Check Paystack.`);
    } else if (event === 'charge.dispute.create') {
      await sendTelegramAlert(`⚠️ A student opened a dispute with their bank. Answer it in Paystack before it runs out.\nRef: ${escapeTgHtml(reference)}`);
    } else {
      const answer = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        { headers: { Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY }, signal: AbortSignal.timeout(10000) });
      if (!answer.ok) throw new Error('Paystack answered ' + answer.status);
      const { data: transaction } = await answer.json();
      if (transaction?.status === 'reversed') {
        const taken = await takeBack(reference);
        if (taken) await sendTelegramAlert(`↩️ Refund: the money went back to the student. Plan taken back: ${PLAN_DISPLAY_NAMES[taken.tier] || taken.tier}.\nRef: ${escapeTgHtml(reference)}`);
      } else if (event === 'refund.processed') {
        await sendTelegramAlert(`⚠️ A refund went out, but Paystack still counts the payment as paid, so the student keeps the plan. Check if that is right.\nRef: ${escapeTgHtml(reference)}`);
      }
    }
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[webhook] money back failed', { event, reference, message: err.message });
    await sendTelegramAlert(`🚨 A refund could not be handled. Paystack will send it again.\nRef: ${escapeTgHtml(reference)}\nError: ${escapeTgHtml(err.message)}`);
    return res.status(500).json({ error: 'Internal error' });
  }
}

// ─── Payment actions ──────────────────────────────────────────────────────────

async function handleCheckStatus(req, res) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  let authResult, rl;
  try {
    [authResult, rl] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: 120, ipDay: 300, prefix: 'pay_status' }).catch(() => ({ allowed: true, reason: '' })),
    ]);
  } catch {
    return res.status(503).json({ error: 'Service unavailable. Please try again.' });
  }
  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Unauthorized' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  const { reference } = req.query;
  if (!reference || typeof reference !== 'string') {
    return res.status(400).json({ error: 'Missing reference' });
  }

  const { data, error } = await supabaseAdmin
    .from('payments')
    .select('status')
    .eq('paystack_reference', reference)
    .eq('user_id', user.id)
    .single();

  if (error || !data) return res.status(404).json({ status: 'not_found' });

  return res.status(200).json({
    status: data.status === 'success' ? 'success' : data.status === 'failed' ? 'failed' : 'pending',
  });
}

async function handleInitiate(req, res) {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Unauthorized' });

    const v = validate(PaymentInitiateSchema, req.body || {});
    if (!v.ok) return res.status(400).json({ error: v.error });

    let authResult, rl;
    try {
      [authResult, rl] = await Promise.all([
        supabaseAdmin.auth.getUser(token),
        rateLimitCheck(req, { userDay: 10, ipDay: 100, prefix: 'pay_initiate' }).catch(() => ({ allowed: true, reason: '' })),
      ]);
    } catch {
      return res.status(503).json({ error: 'Service unavailable. Please try again.' });
    }
    const { data: { user } = {}, error: authError } = authResult;
    if (authError || !user) return res.status(401).json({ error: 'Unauthorized' });
    if (!rl.allowed) return res.status(429).json({ error: rl.reason });

    const { tier } = req.body;

    // Detect upgrade: Student Plan holders buying Defense Pack pay ₦1,500 (the difference)
    let effectiveTier = tier;
    if (tier === 'defense_pack') {
      const { data: entitlements } = await supabaseAdmin
        .from('user_entitlements')
        .select('paid_features')
        .eq('user_id', user.id)
        .maybeSingle();
      const features = Array.isArray(entitlements?.paid_features) ? entitlements.paid_features : [];
      if (features.includes('student_pack') && !features.includes('defense_pack')) {
        effectiveTier = 'defense_pack_upgrade';
      }
    }

    let amountKobo;
    try {
      amountKobo = expectedAmountKobo(effectiveTier);
    } catch {
      traceLog(traceId, 'error', '[payments/initiate] unknown tier:', effectiveTier);
      return res.status(400).json({ error: 'Invalid payment tier.' });
    }

    const reference = generateReference(user.id);

    const { error: insertError } = await supabaseAdmin
      .from('payments')
      .insert({
        user_id:            user.id,
        tier:               effectiveTier,
        amount_kobo:        amountKobo,
        paystack_reference: reference,
        status:             'pending',
      });

    if (insertError) {
      traceLog(traceId, 'error', '[payments/initiate] insert failed', insertError.message);
      return res.status(500).json({ error: 'Failed to create payment record' });
    }

    if (v.data.helper_code) {
      await noteHelperSale({ code: v.data.helper_code, user, reference, tier: effectiveTier, amountKobo });
    }

    return res.status(200).json({
      reference,
      amount_kobo: amountKobo,
      email:       user.email,
      publicKey:   process.env.PAYSTACK_PUBLIC_KEY,
    });
  } catch (err) {
    traceLog(traceId, 'error', '[payments/initiate] error:', err);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}

// Public. Without a code it says whether the box should show. With one, whether the code works.
async function handleHelperCode(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!(await helpersEnabled())) return res.status(200).json({ enabled: false });
    const { code } = req.query;
    if (!code) return res.status(200).json({ enabled: true });
    const rl = await rateLimitCheck(req, { userDay: 60, ipDay: 300, prefix: 'helper_code' }).catch(() => ({ allowed: true, reason: '' }));
    if (!rl.allowed) return res.status(429).json({ error: rl.reason });
    return res.status(200).json({ enabled: true, valid: Boolean(cleanCode(code) && await findHelper(code)) });
  } catch (err) {
    console.error('[payments/helper-code]', err.message);
    return res.status(200).json({ enabled: false });
  }
}

async function handleVerify(req, res) {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  let authResult, rl;
  try {
    [authResult, rl] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: 10, ipDay: 100, prefix: 'pay_verify' }).catch(() => ({ allowed: true, reason: '' })),
    ]);
  } catch {
    return res.status(503).json({ error: 'Service unavailable. Please try again.' });
  }
  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Unauthorized' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  const { reference } = req.body || {};
  if (!reference || typeof reference !== 'string' || !reference.trim()) {
    return res.status(400).json({ error: 'Missing or invalid reference' });
  }

  const { data: owner, error: ownerErr } = await supabaseAdmin
    .from('payments')
    .select('user_id')
    .eq('paystack_reference', reference)
    .maybeSingle();
  if (ownerErr) return res.status(503).json({ error: 'Service unavailable. Please try again.' });
  if (owner?.user_id !== user.id) return res.status(400).json({ error: 'Payment could not be verified' });

  let paystackData;
  try {
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY } }
    );

    if (!response.ok || response.status === 404) {
      traceLog(traceId, 'warn', '[payments/verify] Paystack verify failed', { reference, httpStatus: response.status });
      return res.status(400).json({ error: 'Payment could not be verified' });
    }

    const json = await response.json();
    paystackData = json.data;
  } catch (err) {
    traceLog(traceId, 'error', '[payments/verify] fetch error', { reference, message: err.message });
    return res.status(400).json({ error: 'Payment could not be verified' });
  }

  try {
    const result = await creditUser({
      reference,
      paystackAmountKobo: paystackData.amount,
      paystackStatus:     paystackData.status,
      paystackCurrency:   paystackData.currency,
      paystackGatewayResponse: paystackData.gateway_response,
      source:             'verify',
    });

    if (result.status === 'success') {
      // user.email comes from the auth check earlier in handleVerify — no extra queries needed
      try {
        const { data: payment } = await supabaseAdmin
          .from('payments')
          .select('amount_kobo, tier')
          .eq('paystack_reference', reference)
          .single();

        if (payment && user.email) {
          const planName  = PLAN_DISPLAY_NAMES[payment.tier] || payment.tier;
          const amountNGN = payment.amount_kobo / 100;
          await Promise.all([
            sendReceiptEmail(user.email, planName, amountNGN, reference),
            sendTelegramAlertOnce(
              `💰 Payment received: ${escapeTgHtml(user.email)} paid ₦${amountNGN.toLocaleString('en-NG')} for ${planName}`,
              `tg:payment:${reference}`
            ),
          ]);
        }
      } catch (emailErr) {
        traceLog(traceId, 'error', '[payments/verify] receipt email failed', { reference, message: emailErr.message });
      }
    }

    return res.status(200).json({ status: result.status, tier: result.tier });
  } catch (err) {
    if (err.code === 'KNOWN_REJECTION') {
      await sendTelegramAlert(`❌ Payment failed: ${escapeTgHtml(user.email)} - ${escapeTgHtml(err.message)}`)
      traceLog(traceId, 'warn', '[payments/verify] known rejection', { reference, reason: err.message });
      return res.status(400).json({ error: 'Payment could not be verified', reason: err.reason });
    }
    traceLog(traceId, 'error', '[payments/verify] unexpected error', { reference, message: err.message });
    return res.status(500).json({ error: 'Internal error' });
  }
}


// ─── Main handler ─────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  try {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') return res.status(200).end();

  let rawBody;
  try {
    rawBody = await getRawBody(req);
  } catch (err) {
    console.error('[payments] failed to read body', err.message);
    return res.status(400).json({ error: 'Bad request' });
  }

  // Paystack webhook — detected by signature header, not action param
  if (req.headers['x-paystack-signature']) {
    return handleWebhook(req, res, rawBody);
  }

  // All other actions — parse body manually (bodyParser is disabled globally)
  if (rawBody.length > 0) {
    try {
      req.body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  } else {
    req.body = {};
  }

  const action = req.query.action || req.body.action;

  if (!action) return res.status(400).json({ error: 'Missing action parameter' });

  if (action === 'check-status') return handleCheckStatus(req, res);
  if (action === 'helper-code') return handleHelperCode(req, res);
  if (action === 'initiate') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    return handleInitiate(req, res);
  }
  if (action === 'verify') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    return handleVerify(req, res);
  }

  return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (err) {
    Sentry.captureException(err);
    console.error('[api/payments] unhandled error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
