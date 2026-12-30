// Defense Certificate endpoint
// POST /api/certificate — generates or re-fetches a PDF certificate for a
// completed defense session that scored >= 7/10.
//
// Security guarantees:
//   1. Score is read from defense_sessions.total_score — never from the request body.
//   2. defense_certificates INSERT is service_role only (RLS).
//   3. Cross-user access blocked: .eq('user_id', user.id) on every DB fetch.

import { supabaseAdmin } from './_lib/supabase-admin.js';
import { Sentry }        from './_lib/sentry-server.js';
import { sendTelegramAlert, escapeTgHtml } from './_lib/telegram.js';
import { setCorsHeaders } from './_lib/cors.js';
import { rateLimitCheck } from './_lib/rate-limit.js';
import { buildCertificatePDF } from './_lib/certificate-pdf.js';

const SCORE_THRESHOLD = 7;

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  try {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') return res.status(200).end();

  // Public certificate verification — GET /api/certificate?action=verify&cert=FYP-2026-XXXXXX
  if (req.method === 'GET' && req.query.action === 'verify') {
    const certNumber = String(req.query.cert || '').trim().toUpperCase().slice(0, 40);
    if (!certNumber) return res.status(400).json({ error: 'cert parameter required' });

    // A school can check a whole class from one address, but nobody can run through every number.
    const rl = await rateLimitCheck(req, { userDay: 100, ipDay: 200, prefix: 'cert-verify' });
    if (!rl.allowed) return res.status(429).json({ error: rl.reason });

    const { data, error } = await supabaseAdmin
      .from('defense_certificates')
      .select('certificate_number, recipient_name, topic_title, score, issued_at, faculty, department, user_id')
      .eq('certificate_number', certNumber)
      .maybeSingle();

    if (error) {
      console.error('[certificate/verify]', error.message);
      return res.status(500).json({ error: 'Verification lookup failed' });
    }
    if (!data) return res.status(404).json({ valid: false, error: 'Certificate not found' });

    // The name is the one it was issued with, so a certificate can't be passed on by renaming the account.
    // The profile only fills what the record never had.
    let recipientName = data.recipient_name;
    let faculty       = data.faculty;
    let department    = data.department;
    if (data.user_id) {
      const { data: profile } = await supabaseAdmin
        .from('users')
        .select('full_name, faculty, department')
        .eq('id', data.user_id)
        .maybeSingle();
      if (!recipientName && profile?.full_name) recipientName = profile.full_name;
      if (!faculty    && profile?.faculty)    faculty    = profile.faculty;
      if (!department && profile?.department) department = profile.department;
    }

    const safe = { ...data };
    delete safe.user_id;
    return res.status(200).json({ valid: true, certificate: { ...safe, recipient_name: recipientName, faculty, department } });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // Auth
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });

  let authResult, rl;
  try {
    [authResult, rl] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: 40, ipDay: 400, prefix: 'certificate' }),
    ]);
  } catch (err) {
    console.error('[certificate] auth.getUser threw:', err.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }
  const { data: { user }, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Invalid or expired token' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  // Parse body
  const {
    defense_session_id,
    style       = 'modern',
    orientation = 'portrait',
  } = req.body || {};

  const validStyles       = ['modern', 'prestige', 'dark'];
  const validOrientations = ['portrait', 'landscape'];
  const safeStyle       = validStyles.includes(style)       ? style       : 'modern';
  const safeOrientation = validOrientations.includes(orientation) ? orientation : 'portrait';

  if (!defense_session_id || typeof defense_session_id !== 'string') return res.status(400).json({ error: 'defense_session_id required' });

  // Fetch the defense session — ownership check enforced here (service_role bypasses RLS,
  // so we manually filter by user_id to prevent cross-user access)
  const { data: session, error: sessionError } = await supabaseAdmin
    .from('defense_sessions')
    .select('id, user_id, total_score, status, project_id')
    .eq('id',      defense_session_id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (sessionError || !session) {
    return res.status(403).json({ error: 'Defense session not found or access denied' });
  }

  if (session.status !== 'completed') {
    return res.status(422).json({ error: 'Defense session is not yet complete' });
  }

  const sessionScore = session.total_score ?? 0;
  if (sessionScore < SCORE_THRESHOLD) {
    return res.status(422).json({
      error: `Score ${sessionScore}/10 does not meet the ${SCORE_THRESHOLD}/10 minimum required for a certificate`,
    });
  }

  // Record that a certificate was requested for this session (fire-and-forget)
  supabaseAdmin
    .from('defense_sessions')
    .update({ certificate_requested_at: new Date().toISOString() })
    .eq('id', defense_session_id)
    .then()
    .catch(err => console.warn('[certificate] certificate_requested_at update failed:', err.message));

  // Idempotency: return the same certificate if this session was already processed
  const { data: existing } = await supabaseAdmin
    .from('defense_certificates')
    .select('*')
    .eq('defense_session_id', defense_session_id)
    .maybeSingle();

  let cert = existing;

  // Fetch profile once — needed for both new and re-downloaded certs.
  // users table is the source of truth for profile data.
  const { data: userProfile } = await supabaseAdmin
    .from('users')
    .select('full_name, faculty, department')
    .eq('id', user.id)
    .maybeSingle();

  if (!cert) {
    const fullName = userProfile?.full_name || user.user_metadata?.full_name || '';
    if (!fullName) {
      return res.status(422).json({
        error:   'NAME_REQUIRED',
        message: 'Please set your full name in your profile before downloading your certificate.',
      });
    }

    // Fetch project title for the certificate body
    const { data: project } = await supabaseAdmin
      .from('projects')
      .select('title')
      .eq('id',      session.project_id)
      .eq('user_id', user.id)
      .maybeSingle();

    const topicTitle = (project?.title || '').trim() || 'Final Year Research Project';

    // INSERT — the trg_cert_number trigger makes the certificate_number
    const { data: newCert, error: insertError } = await supabaseAdmin
      .from('defense_certificates')
      .insert({
        user_id:            user.id,
        defense_session_id: defense_session_id,
        score:              sessionScore,
        topic_title:        topicTitle,
        recipient_name:     fullName,
        faculty:            userProfile?.faculty    || null,
        department:         userProfile?.department || null,
      })
      .select()
      .single();

    if (insertError || !newCert) {
      console.error('[certificate] insert failed:', insertError?.message);
      return res.status(500).json({ error: 'Failed to create certificate record' });
    }

    cert = newCert;
    sendTelegramAlert(`🏆 Certificate issued: ${escapeTgHtml(fullName)} (${escapeTgHtml(user.email)}) scored ${sessionScore}/10\n<code>${escapeTgHtml(newCert.certificate_number)}</code>`).catch(() => null);

    // Notify user — best-effort
    const { error: notifErr } = await supabaseAdmin
      .from('notifications')
      .insert({
        user_id:  user.id,
        type:     'certificate_unlocked',
        title:    'Defense certificate unlocked',
        message:  `You scored ${sessionScore}/10 — ${newCert.certificate_number} is ready.`,
        metadata: { certificate_number: newCert.certificate_number, score: sessionScore },
      });
    if (notifErr) console.error('[certificate] notification insert failed:', notifErr.message);
  }

  // Generate PDF (stateless — no storage, generated fresh every download).
  // The name it was issued with, the same one the public check shows.
  const currentName = cert.recipient_name || userProfile?.full_name || user.user_metadata?.full_name;
  try {
    const pdfBuffer = await buildCertificatePDF({
      recipientName: currentName,
      faculty:       cert.faculty       || userProfile?.faculty    || '',
      department:    cert.department    || userProfile?.department || '',
      topicTitle:    cert.topic_title,
      score:         cert.score,
      certNumber:    cert.certificate_number,
      issuedAt:      cert.issued_at,
      style:         safeStyle,
      orientation:   safeOrientation,
    });

    res.setHeader('Content-Type',        'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="FYPro-Certificate-${cert.certificate_number}.pdf"`);
    res.setHeader('Cache-Control',       'private, no-store');
    return res.end(pdfBuffer);
  } catch (err) {
    console.error('[certificate] PDF generation failed:', err.message);
    sendTelegramAlert(`🔴 Certificate PDF failed for user:${escapeTgHtml(user?.email || 'unknown')} (cert exists, download broken): ${escapeTgHtml(err.message)}`).catch(() => null);
    return res.status(500).json({ error: 'PDF generation failed. Please try again.' });
  }
  } catch (err) {
    Sentry.captureException(err);
    console.error('[api/certificate] unhandled error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
