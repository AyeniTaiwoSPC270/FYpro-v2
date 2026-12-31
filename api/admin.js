import crypto           from 'crypto';
import { Sentry }      from './_lib/sentry-server.js';
import { Resend }              from 'resend';
import { STUDENT_EMAIL_SUBJECTS, inboxHtml, personalHtml, renderHtml, renderText } from './_lib/emails.js';
import { Redis }               from '@upstash/redis';
import { supabaseAdmin }       from './_lib/supabase-admin.js';
import { writeSystemLog }      from './_lib/system-log.js';
import { rateLimitCheck, redis, freeRunKey } from './_lib/rate-limit.js';
import { setCorsHeaders }       from './_lib/cors.js';
import { testAccounts, saveTestAccounts, realOnly, without } from './_lib/test-accounts.js';
import { escapeTgHtml, sendTelegramAlert, sendTelegramAlertOnce } from './_lib/telegram.js';
import { setMaintenanceMode as setMaintenanceModeLib } from './_lib/maintenance.js';
import { runBackup } from './_lib/backup.js';
import { getDailyReportEnabled } from './_lib/daily-report-pref.js';
import { getVoiceEnabled, setVoiceEnabled, voiceUsage, voiceText, voiceWarning } from './_lib/voice.js';
import { verifyCronSecret } from './_lib/cron-auth.js';
import { verifyAdmin } from './_lib/admin-auth.js';
import { siteNumbers } from './_lib/posthog.js';
import { addHelper, listHelpers, setHelperActive, setHelpersEnabled, setSaleStatus } from './_lib/helpers.js';
import { mergeRunCounts } from './_lib/run-counts.js';
import { validate, HelperSchema, HelperActiveSchema, HelperSaleSchema, AdminEmailSchema, TestAccountsSchema } from './_lib/validate.js';

const ALLOWED_TABLES = new Set([
  'admin_users','ai_call_log','app_config','auth_attempts','daily_usage',
  'defense_certificates','defense_credits','defense_sessions','defense_turns',
  'email_log','email_preferences','feature_feedback','generation_failures',
  'institutions','notifications','payment_issues','payments',
  'project_steps','projects','push_subscriptions','referrals',
  'response_times','system_logs','user_achievements','user_entitlements',
  'user_onboarding','user_progress','user_ratings','user_reports','users',
  'workspace_documents',
])

// Redis client used exclusively by admin actions (key inspection, reset)
let _adminRedis = null;
function getAdminRedis() {
  if (!_adminRedis) {
    _adminRedis = new Redis({
      url:   process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return _adminRedis;
}

// bodyParser disabled so the sentry_webhook action receives raw bytes for HMAC-SHA256.
// Every other action reads rawBody then re-parses it as JSON before dispatching.
export const config = { maxDuration: 60, api: { bodyParser: false } };

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end',  () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function mapSentryLevel(level) {
  if (level === 'fatal' || level === 'error') return 'error';
  if (level === 'warning')                    return 'warning';
  return 'info';
}

// AI answers served from the cache today, out of all AI answers today. Counted from the
// AI log: the Redis cache also holds paper searches, which never cost money.
// Returns null when the log cannot be read.
async function readAiReuse() {
  const todayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const count = () => supabaseAdmin
    .from('ai_call_log')
    .select('*', { count: 'exact', head: true })
    .gte('created_at', todayStart);
  try {
    const [all, reused] = await Promise.all([count(), count().eq('cache_hit', true)]);
    if (all.error || reused.error) return null;
    const total = all.count || 0;
    const hits  = reused.count || 0;
    return { hits, total, pct: total ? parseFloat(((hits / total) * 100).toFixed(1)) : 0 };
  } catch {
    return null;
  }
}

// action: "health"
async function handleHealth(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const today      = new Date().toISOString().slice(0, 10);
    const todayStart = `${today}T00:00:00.000Z`;
    const weekAgo    = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const cap        = parseFloat(process.env.DAILY_CAP_USD || '10');

    const [usageRes, paymentsRes, signupsTodayRes, signupsWeekRes, aiReuse] = await Promise.all([
      supabaseAdmin
        .from('daily_usage')
        .select('total_cost_usd, request_count, total_tokens_in, total_tokens_out')
        .eq('date', today)
        .maybeSingle(),

      supabaseAdmin
        .from('payments')
        .select('amount_kobo')
        .eq('status', 'success')
        .gte('created_at', todayStart),

      supabaseAdmin
        .from('users')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', todayStart),

      supabaseAdmin
        .from('users')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', weekAgo),

      readAiReuse(),
    ]);

    const usage           = usageRes.data;
    const payments        = paymentsRes.data || [];
    const totalRevenueNgn = payments.reduce((sum, p) => sum + Math.round((p.amount_kobo || 0) / 100), 0);

    return res.status(200).json({
      status: 'ok',
      date:   today,
      usage: {
        spent_usd:     parseFloat(usage?.total_cost_usd || 0),
        cap_usd:       cap,
        request_count: usage?.request_count    || 0,
        tokens_in:     usage?.total_tokens_in  || 0,
        tokens_out:    usage?.total_tokens_out || 0,
      },
      payments: {
        success_count_today: payments.length,
        total_revenue_ngn:   totalRevenueNgn,
      },
      signups: {
        count_today:     signupsTodayRes.count || 0,
        count_this_week: signupsWeekRes.count  || 0,
      },
      cache: {
        hits_total: aiReuse?.hits ?? null,
      },
    });
  } catch (err) {
    console.error('[admin/health] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "alert-check"
// Called by Vercel cron or external cron (cron-job.org).
// Accepts either Vercel-native (Authorization: Bearer) or x-cron-secret header.
// Sends a Resend email alert when spend crosses 80% of daily cap.
async function handleAlertCheck(req, res) {
  if (!verifyCronSecret(req, res)) return;
  try {
    const today     = new Date().toISOString().slice(0, 10);
    const cap       = parseFloat(process.env.DAILY_CAP_USD || '10');
    const threshold = cap * 0.8;

    const { data, error } = await supabaseAdmin
      .from('daily_usage')
      .select('total_cost_usd, request_count')
      .eq('date', today)
      .maybeSingle();

    if (error) throw error;

    const spent          = parseFloat(data?.total_cost_usd || 0);
    const alertTriggered = spent >= threshold;

    if (alertTriggered) {
      const pct       = ((spent / cap) * 100).toFixed(1);
      const reqCount  = data?.request_count || 0;
      const adminEmail = process.env.ADMIN_EMAIL;
      if (adminEmail) {
        try {
          const resend = new Resend(process.env.RESEND_API_KEY);
          await resend.emails.send({
            from:    'FYPro Alerts <hello@fypro.com.ng>',
            to:      adminEmail,
            subject: `[FYPro] Spend alert — ${pct}% of daily cap used`,
            html: `<p>Daily spend: <strong>$${spent.toFixed(4)}</strong> of $${cap.toFixed(2)} cap (${pct}%).<br>Requests today: ${reqCount}.</p>`,
          });
        } catch (emailErr) {
          console.error('[admin/alert-check] email send failed:', emailErr.message);
        }
      }
    }

    return res.status(200).json({
      checked:         true,
      spent_usd:       spent,
      cap_usd:         cap,
      threshold_usd:   threshold,
      alert_triggered: alertTriggered,
    });
  } catch (err) {
    console.error('[admin/alert-check] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// Fetches every page of auth.users — Supabase caps listUsers at 1,000 per page.
// Without pagination, handleDashboard and handleDailyReport silently return incomplete
// data when the user count exceeds 1,000.
async function listAllAuthUsers() {
  const allUsers = [];
  let page = 1;
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000, page });
    if (error) throw error;
    const batch = data?.users || [];
    allUsers.push(...batch);
    if (batch.length < 1000) break;
    page++;
  }
  return allUsers;
}

/**
 * Comprehensive admin analytics: users table, revenue/signups charts, feature usage,
 * drop-off funnel, never-converted list, daily spend, cache hit rate, and live event feed.
 * Gated to ADMIN_EMAIL by server-side JWT verification (not just a client-side check).
 * @param {object} req - Vercel request; expects Authorization: Bearer <admin JWT>
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 */
// action: "dashboard" — comprehensive admin analytics
async function handleDashboard(req, res) {
  // Server-side admin gate (timing-safe, fails closed if ADMIN_EMAIL unset).
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const now  = Date.now();
    const MS7  = 7  * 24 * 60 * 60 * 1000;
    const MS30 = 30 * 24 * 60 * 60 * 1000;
    const MS3  =  3 * 24 * 60 * 60 * 1000;
    const cap  = parseFloat(process.env.DAILY_CAP_USD || '10');

    const today           = new Date(now).toISOString().slice(0, 10);
    const todayStart      = `${today}T00:00:00.000Z`;
    const yesterday       = new Date(now - 86400000).toISOString().slice(0, 10);
    const yesterdayStart  = `${yesterday}T00:00:00.000Z`;
    const weekAgoISO      = new Date(now - MS7).toISOString();
    const threeDaysAgoISO = new Date(now - MS3).toISOString();

    // run_counts live in user_entitlements, not projects — fetch both
    const hidden = await testAccounts();
    const [everyone, paymentsRes, projectsRes, entitlementsRes, usageRes, aiReuse, failedPaymentsRes, signupsYesterdayRes, recentStepsRes] = await Promise.all([
      listAllAuthUsers(),
      supabaseAdmin.from('payments').select('user_id, amount_kobo, status, created_at, tier, paystack_reference').eq('status', 'success'),
      supabaseAdmin.from('projects').select('user_id, created_at, mode'),
      supabaseAdmin.from('user_entitlements').select('user_id, run_counts, paid_features, banned_until'),
      supabaseAdmin.from('daily_usage').select('total_cost_usd, request_count').eq('date', today).maybeSingle(),
      readAiReuse(),
      without(supabaseAdmin.from('payments').select('*', { count: 'exact', head: true }).neq('status', 'success').gte('created_at', todayStart), 'user_id', hidden),
      without(supabaseAdmin.from('users').select('*', { count: 'exact', head: true }).gte('created_at', yesterdayStart).lt('created_at', todayStart), 'id', hidden),
      supabaseAdmin.from('project_steps').select('user_id, step_type, updated_at').is('result_json->>skipped', null).order('updated_at', { ascending: false }).limit(20),
    ]);

    // Test accounts stay in the Students list, marked. They are left out of every number.
    const authUsers    = realOnly(everyone, hidden, 'id');
    const payments     = realOnly(paymentsRes.data, hidden);
    const projects     = projectsRes.data || [];
    const entitlements = entitlementsRes.data || [];

    const usageRow   = usageRes.data;
    const spentUsd   = parseFloat(usageRow?.total_cost_usd || 0);
    const dailySpend = {
      spent_usd:     spentUsd,
      cap_usd:       cap,
      remaining_usd: parseFloat(Math.max(0, cap - spentUsd).toFixed(4)),
      request_count: usageRow?.request_count || 0,
    };
    const cacheHitRate = {
      hits_total:   aiReuse?.hits ?? null,
      answers_total: aiReuse?.total ?? null,
      hit_rate_pct: aiReuse?.pct ?? null,
    };
    const failedPaymentsToday = failedPaymentsRes.count || 0;
    const signupsYesterday    = signupsYesterdayRes.count || 0;

    // build userId → run_counts map, paid_features map, and banned set from entitlements
    const runCountsByUser    = {};
    const paidFeaturesByUser = {};
    const bannedByUser       = new Set();
    for (const ent of entitlements) {
      if (ent.run_counts && typeof ent.run_counts === 'object') {
        runCountsByUser[ent.user_id] = ent.run_counts;
      }
      if (Array.isArray(ent.paid_features) && ent.paid_features.length > 0) {
        paidFeaturesByUser[ent.user_id] = ent.paid_features;
      }
      if (ent.banned_until && new Date(ent.banned_until).getTime() > now) {
        bannedByUser.add(ent.user_id);
      }
    }

    // top 3 users by cumulative run count
    const userEmailMap = {};
    for (const u of everyone) userEmailMap[u.id] = u.email || '';
    const realRunCounts  = Object.entries(runCountsByUser).filter(([id]) => !hidden.accounts.includes(id));
    const topActiveUsers = realRunCounts
      .map(([userId, rc]) => {
        const total    = Object.values(rc).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0);
        const topEntry = Object.entries(rc).sort((a, b) => (b[1] || 0) - (a[1] || 0))[0];
        return { email: userEmailMap[userId] || userId, total_runs: total, top_feature: topEntry?.[0] || null };
      })
      .sort((a, b) => b.total_runs - a.total_runs)
      .slice(0, 3);

    // ── Overview ──────────────────────────────────────────────────
    const totalUsers     = authUsers.length;
    const activeToday    = authUsers.filter(u => u.last_sign_in_at >= todayStart).length;
    const activeThisWeek = authUsers.filter(u => u.last_sign_in_at >= weekAgoISO).length;
    const signupsToday   = authUsers.filter(u => u.created_at >= todayStart).length;

    const paidByUser = {};
    let   totalRevNgn = 0;
    const testPaid = {};
    for (const p of paymentsRes.data || []) {
      if (hidden.accounts.includes(p.user_id)) (testPaid[p.user_id] ??= { totalNgn: 0, tiers: [] }).tiers.push(p.tier), testPaid[p.user_id].totalNgn += Math.round((p.amount_kobo || 0) / 100);
    }
    for (const p of payments) {
      const ngn = Math.round((p.amount_kobo || 0) / 100);
      totalRevNgn += ngn;
      if (!paidByUser[p.user_id]) paidByUser[p.user_id] = { totalNgn: 0, tiers: [] };
      paidByUser[p.user_id].totalNgn += ngn;
      paidByUser[p.user_id].tiers.push(p.tier);
    }

    const paidUserIds    = new Set(Object.keys(paidByUser));
    const totalPaid      = paidUserIds.size;
    const conversionRate = totalUsers > 0 ? ((totalPaid / totalUsers) * 100).toFixed(1) : '0.0';

    const todayPayments    = payments.filter(p => p.created_at >= todayStart);
    const revenueTodayNgn  = todayPayments.reduce((sum, p) => sum + Math.round((p.amount_kobo || 0) / 100), 0);
    const payingUsersToday = new Set(todayPayments.map(p => p.user_id)).size;
    const ngnPerUsd        = parseFloat(process.env.NGN_PER_USD || '1600');

    const projCountByUser = {};
    for (const p of projects) {
      projCountByUser[p.user_id] = (projCountByUser[p.user_id] || 0) + 1;
    }

    // ── Users Table ───────────────────────────────────────────────
    const users = everyone.map(u => {
      const paid      = paidByUser[u.id] ?? testPaid[u.id];
      const projCount = projCountByUser[u.id] || 0;
      const lastActive = u.last_sign_in_at;

      let plan = 'Free';
      if (paid) {
        if (paid.tiers.includes('defense_pack')) plan = 'Defense';
        else if (paid.tiers.includes('express_defense')) plan = 'Express';
        else plan = 'Student';
      }
      // Also check admin-granted entitlements (not reflected in payments)
      const grantedFeatures = paidFeaturesByUser[u.id] ?? [];
      if (grantedFeatures.includes('defense_pack')) plan = 'Defense';
      else if (grantedFeatures.includes('express_defense') && plan === 'Free') plan = 'Express';
      else if (grantedFeatures.includes('student_pack') && plan === 'Free') plan = 'Student';

      let status = 'never_used';
      if (projCount > 0 && lastActive) {
        const daysSince = (now - new Date(lastActive).getTime()) / 86400000;
        if      (daysSince <= 7)  status = 'active';
        else if (daysSince <= 30) status = 'inactive';
        else                      status = 'churned';
      }
      if (bannedByUser.has(u.id)) status = 'banned';

      return {
        id:            u.id,
        email:         u.email || '',
        signup_date:   u.created_at,
        last_active:   lastActive || null,
        test:          hidden.accounts.includes(u.id),
        plan,
        project_count: projCount,
        status,
        paid_amount:   paid?.totalNgn || 0,
      };
    });

    // ── Revenue Chart (last 30 days) ──────────────────────────────
    const revByDay = {};
    for (let i = 29; i >= 0; i--) {
      revByDay[new Date(now - i * 86400000).toISOString().slice(0, 10)] = 0;
    }
    for (const p of payments) {
      const day = p.created_at?.slice(0, 10);
      if (day && day in revByDay) revByDay[day] += Math.round((p.amount_kobo || 0) / 100);
    }
    const revenueChart = Object.entries(revByDay).map(([date, amount]) => ({ date, amount }));

    // ── Signups Chart (last 30 days) ──────────────────────────────
    const sigByDay = {};
    for (let i = 29; i >= 0; i--) {
      sigByDay[new Date(now - i * 86400000).toISOString().slice(0, 10)] = 0;
    }
    for (const u of authUsers) {
      const day = u.created_at?.slice(0, 10);
      if (day && day in sigByDay) sigByDay[day]++;
    }
    const signupsChart = Object.entries(sigByDay).map(([date, count]) => ({ date, count }));

    // ── Feature Usage — read from user_entitlements.run_counts ────
    const FEATURE_KEYS = [
      'topic_validator', 'chapter_architect', 'methodology_advisor',
      'literature_map', 'project_reviewer', 'defense_simulator',
      'red_flag_detector',
    ];
    const featureTotals = Object.fromEntries(FEATURE_KEYS.map(k => [k, 0]));
    for (const [, rc] of realRunCounts) {
      for (const k of FEATURE_KEYS) featureTotals[k] += (rc[k] || 0);
    }
    const featureUsage = FEATURE_KEYS
      .map(k => ({ feature: k, count: featureTotals[k] }))
      .sort((a, b) => b.count - a.count);

    // ── Drop-off Funnel ───────────────────────────────────────────
    const FUNNEL_STEPS = [
      'topic_validator', 'chapter_architect', 'methodology_advisor',
      'project_reviewer', 'defense_simulator',
    ];
    const stepUsers = Object.fromEntries(FUNNEL_STEPS.map(s => [s, new Set()]));
    for (const [userId, rc] of realRunCounts) {
      for (const s of FUNNEL_STEPS) {
        if ((rc[s] || 0) > 0) stepUsers[s].add(userId);
      }
    }
    const funnel = FUNNEL_STEPS.map((step, i) => {
      const count      = stepUsers[step].size;
      const prevCount  = i > 0 ? stepUsers[FUNNEL_STEPS[i - 1]].size : count;
      const dropoffPct = prevCount > 0 ? (((prevCount - count) / prevCount) * 100).toFixed(1) : '0.0';
      const pctOfTotal = totalUsers > 0 ? ((count / totalUsers) * 100).toFixed(1) : '0.0';
      return { step, count, dropoff_pct: dropoffPct, pct_of_total: pctOfTotal };
    });

    // ── Never Converted ───────────────────────────────────────────
    const neverConverted = authUsers
      .filter(u =>
        u.created_at < threeDaysAgoISO &&
        !paidUserIds.has(u.id) &&
        (projCountByUser[u.id] || 0) > 0
      )
      .map(u => {
        const rc = runCountsByUser[u.id] || {};
        const stepsUsed = FEATURE_KEYS.filter(k => (rc[k] || 0) > 0);
        return {
          id:              u.id,
          email:           u.email || '',
          signup_date:     u.created_at,
          last_active:     u.last_sign_in_at || null,
          steps_completed: stepsUsed.length,
        };
      });

    // ── Recent Events for Live Activity Feed ─────────────────────────────
    const recentSteps = realOnly(recentStepsRes.data, hidden);
    const recentEvents = [
      ...[...authUsers]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 10)
        .map(u => ({
          type: 'signup',
          label: 'Signed up',
          user_prefix: (u.email || '…').split('@')[0],
          time: u.created_at,
        })),
      ...[...payments]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 10)
        .map(p => ({
          type: 'payment',
          label: (p.tier || 'payment').replace(/_/g, ' '),
          user_prefix: (userEmailMap[p.user_id] || '…').split('@')[0],
          time: p.created_at,
        })),
      ...recentSteps.map(s => ({
        type: 'feature',
        label: (s.step_type || 'step').replace(/_/g, ' '),
        user_prefix: (userEmailMap[s.user_id] || '…').split('@')[0],
        time: s.updated_at,
      })),
    ]
      .sort((a, b) => new Date(b.time) - new Date(a.time))
      .slice(0, 20);

    return res.status(200).json({
      overview: {
        total_users:       totalUsers,
        active_today:      activeToday,
        active_this_week:  activeThisWeek,
        total_paid:        totalPaid,
        total_revenue_ngn: totalRevNgn,
        conversion_rate:   conversionRate,
        signups_today:     signupsToday,
      },
      users,
      revenue_chart:         revenueChart,
      signups_chart:         signupsChart,
      feature_usage:         featureUsage,
      funnel,
      never_converted:       neverConverted,
      daily_spend:           dailySpend,
      cache_hit_rate:        cacheHitRate,
      top_active_users:      topActiveUsers,
      failed_payments_today: failedPaymentsToday,
      signups_yesterday:     signupsYesterday,
      revenue_today_ngn:     revenueTodayNgn,
      paying_users_today:    payingUsersToday,
      ngn_per_usd:           ngnPerUsd,
      recent_events:         recentEvents,
    });

  } catch (err) {
    console.error('[admin/dashboard] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/**
 * Real-time API health vitals: avg latency (last 10 fresh calls), last call timestamp,
 * failure count today, request count today, and distinct active sessions in the last 30 min.
 * Gated to ADMIN_EMAIL via verifyAdmin.
 * @param {object} req - Vercel request; expects Authorization: Bearer <admin JWT>
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 */
// action: "vitals"
async function handleVitals(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const today          = new Date().toISOString().slice(0, 10);
    const todayStart     = `${today}T00:00:00.000Z`;
    const thirtyMinAgo   = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [rtLatestRes, rtAvgRes, failuresTodayRes, rtTodayCountRes, activeRtRes] = await Promise.all([
      // Most recent call timestamp for "Last API Call"
      supabaseAdmin.from('response_times').select('created_at').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      // Last 10 requests only — fresh latency snapshot. duration_ms=0 cache-hits excluded.
      supabaseAdmin.from('response_times').select('duration_ms').gt('duration_ms', 0).gte('created_at', oneDayAgo).order('created_at', { ascending: false }).limit(10),
      // Failures today
      supabaseAdmin.from('generation_failures').select('*', { count: 'exact', head: true }).gte('created_at', todayStart),
      // Requests today — count response_times rows directly (reliable even if increment_daily_usage RPC was disrupted)
      supabaseAdmin.from('response_times').select('*', { count: 'exact', head: true }).gte('created_at', todayStart),
      // Active sessions — distinct user_ids in response_times last 30 min
      supabaseAdmin.from('response_times').select('user_id').gte('created_at', thirtyMinAgo).not('user_id', 'is', null),
    ]);

    const rows          = rtAvgRes.data || [];
    const avgResponseMs = rows.length > 0
      ? Math.round(rows.reduce((s, r) => s + (r.duration_ms || 0), 0) / rows.length)
      : null;

    const activeSessions = new Set((activeRtRes.data || []).map(r => r.user_id).filter(Boolean)).size;

    return res.status(200).json({
      avg_response_ms: avgResponseMs,
      last_call_at:    rtLatestRes.data?.created_at || null,
      failures_today:  failuresTodayRes.count || 0,
      requests_today:  rtTodayCountRes.count || 0,
      active_sessions: activeSessions,
    });
  } catch (err) {
    console.error('[admin/vitals] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "failures"
async function handleFailures(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const today      = new Date().toISOString().slice(0, 10);
    const todayStart = `${today}T00:00:00.000Z`;

    const [rowsRes, countRes] = await Promise.all([
      supabaseAdmin.from('generation_failures').select('*').order('created_at', { ascending: false }).limit(20),
      supabaseAdmin.from('generation_failures').select('*', { count: 'exact', head: true }).gte('created_at', todayStart),
    ]);

    return res.status(200).json({
      rows:        rowsRes.data || [],
      total_today: countRes.count || 0,
    });
  } catch (err) {
    console.error('[admin/failures] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "resolve-failure"
async function handleResolveFailure(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const { id } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id required' });

  try {
    const { error } = await supabaseAdmin
      .from('generation_failures')
      .update({ resolved: true })
      .eq('id', id);
    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/resolve-failure] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "delete-user"
// Deletes the auth.users record, which cascades through the full chain:
//   auth.users → public.users → {user_entitlements, projects, project_steps,
//                                  defense_sessions, defense_turns, payments}
// generation_failures and payment_issues use ON DELETE SET NULL, so their rows
// are preserved with user_id=null for admin review.
// Run migrations/0007_cascade_audit.sql to verify cascades are in place.
// action: "reset-run-counts" — clears a user's per-feature usage counters so they can use features again
// Sets run_counts to { _reset_at: ISO } — the _reset_at key signals the client to discard its
// localStorage cache instead of merging with Math.max (which local would otherwise win).
async function handleResetRunCounts(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;
  const rl = await rateLimitCheck(req, { userDay: 50, ipDay: 60, prefix: 'admin:reset-run-counts' });
  if (!rl.allowed) return res.status(429).json({ error: 'Rate limited' });

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  try {
    console.log(`[audit] action=reset-run-counts admin=${caller.email} target=${userId} at=${new Date().toISOString()}`);
    const { error } = await supabaseAdmin
      .from('user_entitlements')
      .upsert({
        user_id:    userId,
        run_counts: { _reset_at: new Date().toISOString() },
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
    if (error) throw error;
    // Also clear the Redis reservation counters ai.js enforces against —
    // otherwise the reset only touches the DB copy and the user stays blocked.
    await redis.del(
      freeRunKey('topic_validator', userId),
      freeRunKey('chapter_architect', userId),
      freeRunKey('methodology_advisor', userId),
      freeRunKey('chapter_check', userId),
      freeRunKey('chapter_draft', userId),
      freeRunKey('comment_fix', userId),
      freeRunKey('project_slides', userId),
      freeRunKey('supervisor_corrections', userId),
      freeRunKey('project_reviewer', userId),
      freeRunKey('free_defence', userId),
    ).catch(err => console.error('[admin/reset-run-counts] redis del failed:', err?.message));
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/reset-run-counts]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function handleDeleteUser(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;
  const rl = await rateLimitCheck(req, { userDay: 20, ipDay: 30, prefix: 'admin:delete-user' });
  if (!rl.allowed) return res.status(429).json({ error: 'Rate limited' });

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  try {
    console.log(`[audit] action=delete-user admin=${caller.email} target=${userId} at=${new Date().toISOString()}`);

    // Explicitly delete from tables that may not have CASCADE DELETE on the FK chain.
    // Same pattern as handleSelfDelete — prevents FK constraint violations in deleteUser.
    const tablesToClear = [
      'notifications',
      'user_progress',
      'defense_certificates',
      'defense_credits',
      'feature_feedback',
      'email_preferences',
      'user_onboarding',
      'response_times',
      'auth_attempts',
      'email_log',
    ];
    await Promise.allSettled(
      tablesToClear.map(table => supabaseAdmin.from(table).delete().eq('user_id', userId))
    );
    await Promise.allSettled([
      supabaseAdmin.from('referrals').delete().eq('referrer_user_id', userId),
      supabaseAdmin.from('referrals').delete().eq('referred_user_id', userId),
    ]);

    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/delete-user]', err.message);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}

// auth_attempts has no user id, only the email each sign-in used
async function lastSignInIp(userId) {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = data?.user?.email;
  if (!email) return null;
  const { data: attempts } = await supabaseAdmin
    .from('auth_attempts')
    .select('ip')
    .ilike('email', email.replace(/[\\%_]/g, '\\$&'))
    .eq('success', true)
    .order('created_at', { ascending: false })
    .limit(1);
  return attempts?.[0]?.ip ?? null;
}

// action: "reset-usage" — clears Upstash rate limit keys for a user so they can make requests again
// Clears both user-day keys (matched by userId) and IP keys (matched by last known IP from auth_attempts)
async function handleResetUsage(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;
  const rl = await rateLimitCheck(req, { userDay: 50, ipDay: 60, prefix: 'admin:reset-usage' });
  if (!rl.allowed) return res.status(429).json({ error: 'Rate limited' });

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return res.status(500).json({ error: 'Redis not configured' });
  }

  try {
    const redis = getAdminRedis();

    // 1. User-day rate limit keys (contain the UUID)
    const userFound = await redis.keys(`*${userId}*`);
    const userRlKeys = (userFound || []).filter(k => k.startsWith('rl:'));

    // 2. IP rate limit keys — look up last known IP from auth_attempts
    let ipRlKeys = [];
    const lastIp = await lastSignInIp(userId);
    if (lastIp) {
      const ipFound = await redis.keys(`*${lastIp}*`);
      // Only clear Claude-API IP keys, not auth login keys
      ipRlKeys = (ipFound || []).filter(k => k.startsWith('rl:ip:') && !k.includes(':auth:'));
    }

    const allKeys = [...new Set([...userRlKeys, ...ipRlKeys])];
    let deleted = 0;
    if (allKeys.length > 0) {
      deleted = await redis.del(...allKeys);
    }

    return res.status(200).json({ ok: true, keys_deleted: deleted, user_keys: userRlKeys, ip_keys: ipRlKeys, last_ip: lastIp });
  } catch (err) {
    console.error('[admin/reset-usage]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "diagnose-user" — checks all three possible blocking conditions for a user
// Returns a plain-English status for each: user-day limit, IP limit, global spend cap
async function handleDiagnoseUser(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  const today = new Date().toISOString().slice(0, 10);
  const cap   = parseFloat(process.env.DAILY_CAP_USD || '10');

  try {
    // 1. Check user-day Redis rate limit keys
    const redis       = getAdminRedis();
    const userRlKeys  = ((await redis.keys(`*${userId}*`)) || []).filter(k => k.startsWith('rl:'));

    // 2. Find user's last known IP from auth_attempts, then check IP limit keys
    const lastIp   = await lastSignInIp(userId);
    let   ipRlKeys = [];
    if (lastIp) {
      ipRlKeys = ((await redis.keys(`*${lastIp}*`)) || []).filter(k => k.startsWith('rl:'));
    }

    // 3. Check global daily spend cap
    const { data: usage } = await supabaseAdmin
      .from('daily_usage')
      .select('total_cost_usd, request_count')
      .eq('date', today)
      .maybeSingle();
    const spent      = parseFloat(usage?.total_cost_usd || 0);
    const capHit     = spent >= cap;
    const capPct     = cap > 0 ? Math.round((spent / cap) * 100) : 0;

    const blocks = [];
    if (userRlKeys.length > 0) blocks.push(`user-day limit (${userRlKeys.length} key${userRlKeys.length > 1 ? 's' : ''})`);
    if (ipRlKeys.length  > 0) blocks.push(`IP limit for ${lastIp} (${ipRlKeys.length} key${ipRlKeys.length > 1 ? 's' : ''})`);
    if (capHit)               blocks.push(`global spend cap ($${spent.toFixed(2)} / $${cap.toFixed(2)}, ${capPct}%)`);

    return res.status(200).json({
      user_rl_keys:  userRlKeys,
      ip_rl_keys:    ipRlKeys,
      last_ip:       lastIp,
      cap_hit:       capHit,
      cap_pct:       capPct,
      spent_usd:     spent,
      cap_usd:       cap,
      is_blocked:    blocks.length > 0,
      block_reasons: blocks,
    });
  } catch (err) {
    console.error('[admin/diagnose-user]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "debug-redis-keys" — lists all rl: keys for a userId (admin diagnostics only)
async function handleDebugRedisKeys(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return res.status(500).json({ error: 'Redis not configured' });
  }

  try {
    const redis       = getAdminRedis();
    const userRlKeys  = await redis.keys(`rl:*${userId}*`);
    const allRlSample = await redis.keys('rl:*');
    return res.status(200).json({
      keys_for_user:       userRlKeys   || [],
      all_rl_keys_sample:  (allRlSample || []).slice(0, 20),
    });
  } catch (err) {
    console.error('[admin/debug-redis-keys]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "grant-entitlement" — admin grants student or defense plan to a user at no charge
async function handleGrantEntitlement(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;
  const rl = await rateLimitCheck(req, { userDay: 20, ipDay: 30, prefix: 'admin:grant-entitlement' });
  if (!rl.allowed) return res.status(429).json({ error: 'Rate limited' });

  const { userId, plan } = req.body || {};
  if (!userId || !['student', 'defense'].includes(plan)) {
    return res.status(400).json({ error: 'userId and plan (student|defense) required' });
  }

  try {
    console.log(`[audit] action=grant-entitlement admin=${caller.email} target=${userId} plan=${plan} at=${new Date().toISOString()}`);
    const { data: current } = await supabaseAdmin
      .from('user_entitlements')
      .select('paid_features, defense_packs_remaining, total_lifetime_paid_ngn')
      .eq('user_id', userId)
      .maybeSingle();

    const features      = new Set(Array.isArray(current?.paid_features) ? current.paid_features : []);
    let   defensePacks  = typeof current?.defense_packs_remaining === 'number' ? current.defense_packs_remaining : 0;
    const lifetimeTotal = typeof current?.total_lifetime_paid_ngn  === 'number' ? current.total_lifetime_paid_ngn  : 0;

    if (plan === 'student') {
      features.add('student_pack');
    } else {
      features.add('defense_pack');
      defensePacks += 1;
    }

    const { error } = await supabaseAdmin
      .from('user_entitlements')
      .upsert({
        user_id:                 userId,
        paid_features:           Array.from(features),
        defense_packs_remaining: defensePacks,
        total_lifetime_paid_ngn: lifetimeTotal,
        updated_at:              new Date().toISOString(),
      }, { onConflict: 'user_id' });

    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/grant-entitlement]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "ban-user"
// SQL required (run once in Supabase SQL Editor):
//   ALTER TABLE user_entitlements
//   ADD COLUMN IF NOT EXISTS banned_until TIMESTAMPTZ DEFAULT NULL;
async function handleBanUser(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;
  const rl = await rateLimitCheck(req, { userDay: 20, ipDay: 30, prefix: 'admin:ban-user' });
  if (!rl.allowed) return res.status(429).json({ error: 'Rate limited' });

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  try {
    console.log(`[audit] action=ban-user admin=${caller.email} target=${userId} at=${new Date().toISOString()}`);

    // 1. Server-side enforcement: ban at the GoTrue auth level so the user's JWT
    // can no longer be refreshed and is rejected by supabaseAdmin.auth.getUser()
    // across every API endpoint. Without this, the ban is cosmetic — a banned
    // user holding a valid token could still call /api/* directly.
    // 876000h ≈ 100 years. Use 'none' to lift (see unban-user).
    const { error: authBanErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      ban_duration: '876000h',
    });
    if (authBanErr) throw authBanErr;

    // 2. Mirror into user_entitlements so the admin dashboard shows banned status
    // and ProtectedRoute can sign the user out immediately on their next page load.
    const { error } = await supabaseAdmin
      .from('user_entitlements')
      .upsert({
        user_id: userId,
        banned_until: '2099-01-01T00:00:00.000Z',
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/ban-user]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "unban-user" — clears banned_until so the user can access the app again
async function handleUnbanUser(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;
  const rl = await rateLimitCheck(req, { userDay: 20, ipDay: 30, prefix: 'admin:unban-user' });
  if (!rl.allowed) return res.status(429).json({ error: 'Rate limited' });

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  try {
    console.log(`[audit] action=unban-user admin=${caller.email} target=${userId} at=${new Date().toISOString()}`);

    // 1. Lift the GoTrue auth-level ban so the user can log in / refresh again.
    const { error: authUnbanErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      ban_duration: 'none',
    });
    if (authUnbanErr) throw authUnbanErr;

    // 2. Clear the mirrored flag in user_entitlements.
    const { error } = await supabaseAdmin
      .from('user_entitlements')
      .upsert({
        user_id:      userId,
        banned_until: null,
        updated_at:   new Date().toISOString(),
      }, { onConflict: 'user_id' });
    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/unban-user]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "self-delete"
// Called by the authenticated user to permanently delete their own account.
// Verifies the user's own JWT — does NOT require ADMIN_EMAIL.
// Deletes all user data across every table, then deletes auth.users.
// Tables with CASCADE (handled automatically by deleteUser):
//   public.users → user_entitlements, projects, project_steps,
//                  defense_sessions, defense_turns, payments
// generation_failures and payment_issues use ON DELETE SET NULL — rows kept for admin.
// All other user-data tables are deleted explicitly before the auth delete.
async function handleSelfDelete(req, res) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  let userId;
  try {
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: 'Unauthorized' });
    userId = user.id;
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // 1. Explicitly delete from tables not guaranteed to CASCADE.
    //    Each delete is independent — a missing table or empty result is non-fatal.
    const singleColumnTables = [
      'notifications',
      'user_progress',
      'defense_certificates',
      'defense_credits',
      'feature_feedback',
      'email_preferences',
      'user_onboarding',
      'response_times',
      'auth_attempts',
      'email_log',
    ];
    await Promise.allSettled(
      singleColumnTables.map(table =>
        supabaseAdmin.from(table).delete().eq('user_id', userId)
      )
    );

    // referrals may store user as referrer or referred party
    await Promise.allSettled([
      supabaseAdmin.from('referrals').delete().eq('referrer_user_id', userId),
      supabaseAdmin.from('referrals').delete().eq('referred_user_id', userId),
    ]);

    // 2. Delete Upstash Redis rate-limit keys for this user (non-fatal if Redis unavailable).
    if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
      try {
        const redis = getAdminRedis();
        const found = await redis.keys(`*${userId}*`);
        const userKeys = (found || []).filter(k => k.startsWith('rl:user:'));
        if (userKeys.length > 0) await redis.del(...userKeys);
      } catch (redisErr) {
        console.error('[admin/self-delete] Redis cleanup non-fatal:', redisErr.message);
      }
    }

    // 3. Their files: the profile photo, and any project that was uploaded and never reviewed.
    try {
      const { data: files } = await supabaseAdmin.storage.from('project-uploads').list(userId, { limit: 1000 });
      if (files?.length) await supabaseAdmin.storage.from('project-uploads').remove(files.map(f => `${userId}/${f.name}`));
      await supabaseAdmin.storage.from('avatars').remove([`${userId}.jpg`]);
    } catch (fileErr) {
      console.error('[admin/self-delete] file cleanup non-fatal:', fileErr.message);
    }

    // 4. Delete auth user — cascades through public.users to all dependent tables.
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) throw error;

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/self-delete]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "auth-attempts" — last 24h of auth_attempts, with suspicious IP summary
async function handleAuthAttempts(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  try {
    const { data, error } = await supabaseAdmin
      .from('auth_attempts')
      .select('*')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;

    const rows = data || [];

    // Suspicious = IP with 5+ failed logins in the window
    const failsByIp = {};
    rows.forEach(r => {
      if (!r.success && r.action === 'login' && r.ip) {
        failsByIp[r.ip] = (failsByIp[r.ip] || 0) + 1;
      }
    });
    const suspicious = Object.entries(failsByIp)
      .filter(([, n]) => n >= 5)
      .sort(([, a], [, b]) => b - a)
      .map(([ip, failed_count]) => ({ ip, failed_count }));

    return res.status(200).json({ attempts: rows, suspicious });
  } catch (err) {
    console.error('[admin/auth-attempts] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "payment-issues"
async function handlePaymentIssues(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const { data, error } = await supabaseAdmin
      .from('payment_issues')
      .select('*')
      .eq('resolved', false)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;

    const issues  = data || [];
    const userIds = [...new Set(issues.map(i => i.user_id).filter(Boolean))];
    let emailMap  = {};
    if (userIds.length > 0) {
      const { data: usersData } = await supabaseAdmin
        .from('users')
        .select('id, email')
        .in('id', userIds);
      for (const u of usersData || []) emailMap[u.id] = u.email;
    }

    return res.status(200).json({
      issues: issues.map(i => ({ ...i, user_email: emailMap[i.user_id] || null })),
    });
  } catch (err) {
    console.error('[admin/payment-issues] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "resolve-payment-issue"
async function handleResolvePaymentIssue(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const { id } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id required' });

  try {
    const { error } = await supabaseAdmin
      .from('payment_issues')
      .update({ resolved: true })
      .eq('id', id);
    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/resolve-payment-issue] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "report-payment-issue" — user-facing (no admin gate)
async function handleReportPaymentIssue(req, res) {
  const rl = await rateLimitCheck(req, { userDay: 3, ipDay: 10, prefix: 'payment-issue' });
  if (!rl.allowed) return res.status(429).json({ error: 'Too many reports. Please try again tomorrow or email hello@fypro.com.ng directly.' });

  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  let userId, userEmail;
  try {
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: 'Unauthorized' });
    userId    = user.id;
    userEmail = user.email;
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { transactionRef } = req.body || {};
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 2000) : '';
  const ref = typeof transactionRef === 'string' ? transactionRef.trim() : '';
  if (!ref) return res.status(400).json({ error: 'Transaction reference is required.' });
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(ref)) return res.status(400).json({ error: 'Transaction reference format is invalid.' });

  try {
    const { error: insertError } = await supabaseAdmin.from('payment_issues').insert({
      user_id:         userId,
      transaction_ref: ref,
      description:     description || null,
    });
    if (insertError) throw insertError;
  } catch (err) {
    console.error('[admin/report-payment-issue] insert error:', err?.message, err?.code, err?.details);
    return res.status(500).json({ error: 'Failed to save report. Please email hello@fypro.com.ng directly.' });
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  await Promise.allSettled([
    resend.emails.send({
      from:    'FYPro Alerts <hello@fypro.com.ng>',
      to:      'hello@fypro.com.ng',
      subject: `URGENT: Payment issue — ${userEmail}`,
      html: inboxHtml({
        title: 'A student says they paid but have no access',
        facts: [['Email', userEmail], ['User ID', userId], ['Reference', ref], ['Reported at', new Date().toISOString()]],
        message: description,
        footer: 'Resolve it in the <a href="https://www.fypro.com.ng/admin/health">admin dashboard</a>.',
      }),
    }).catch(e => console.error('[admin/report-payment-issue] resend error:', e.message)),
    sendTelegramAlert(
      `🚨 Payment issue reported: ${escapeTgHtml(userEmail)} says they paid but don't have access.\nRef: ${ref}\nCheck Paystack dashboard.`
    ).catch(e => console.error('[admin/report-payment-issue] telegram error:', e.message)),
  ]);

  return res.status(200).json({ ok: true });
}

// action: "sentry_webhook"
// No admin auth — access is controlled by HMAC-SHA256 signature verification.
// Sentry webhook URL: https://fypro.com.ng/api/admin?action=sentry_webhook
async function handleSentryWebhook(req, res, rawBody) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const secret = process.env.SENTRY_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[sentry-webhook] SENTRY_WEBHOOK_SECRET is not set — rejecting request');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const sig      = req.headers['sentry-hook-signature'] || '';
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuf   = Buffer.from(sig);
  const expBuf   = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    console.error('[sentry-webhook] invalid signature');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' });
  }

  // Issue lifecycle webhooks (issue.created, issue.unresolved, etc.) use data.issue.
  // Error Alert Rule webhooks use data.event. Support both.
  const event      = payload?.data?.event || payload?.data?.issue || {};
  // Sentry also calls us when an issue is marked resolved or ignored. That is not a new error,
  // and logging it brought back the one that had just been sorted. A returning error arrives as unresolved.
  if (event.status === 'resolved' || event.status === 'ignored') return res.status(200).json({ ok: true, skipped: true });

  const level      = event.level || 'error';
  const title      = String(event.title || event.metadata?.value || 'Unknown Sentry event').slice(0, 200);
  const tags       = Array.isArray(event.tags) ? event.tags : [];
  const featureTag = tags.find(([k]) => k === 'feature');
  const feature    = featureTag ? featureTag[1] : (event.project?.slug || 'Unknown');

  await writeSystemLog({
    severity:      mapSentryLevel(level),
    feature,
    source:        'sentry',
    plain_message: title,
    raw_detail:    payload,
  });

  if (level === 'fatal' || level === 'error') {
    await sendTelegramAlert(`🚨 Sentry ${escapeTgHtml(level)}: [${escapeTgHtml(feature)}]\n${escapeTgHtml(title)}`);
  } else if (level === 'warning') {
    await sendTelegramAlert(`⚠️ Sentry warning: [${escapeTgHtml(feature)}]\n${escapeTgHtml(title)}`);
  }

  return res.status(200).json({ ok: true });
}

async function fetchSentryIssues() {
  const token   = process.env.SENTRY_AUTH_TOKEN;
  const org     = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_PROJECT;
  if (!token || !org || !project) return [];
  try {
    const r = await fetch(
      `https://sentry.io/api/0/projects/${org}/${project}/issues/?query=is:unresolved&limit=10`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!r.ok) {
      console.error('[admin/system_logs] Sentry API responded', r.status);
      return [];
    }
    const issues = await r.json();
    return Array.isArray(issues) ? issues.map(i => ({
      id:         i.id,
      title:      i.title,
      level:      i.level,
      count:      i.count,
      first_seen: i.firstSeen,
      last_seen:  i.lastSeen,
      permalink:  i.permalink,
    })) : [];
  } catch (err) {
    console.error('[admin/system_logs] Sentry fetch error:', err.message);
    return [];
  }
}

// action: "system_logs"
async function handleSystemLogs(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const [logsRes, sentryIssues] = await Promise.all([
      supabaseAdmin
        .from('system_logs')
        .select('*')
        .eq('resolved', false)
        .order('created_at', { ascending: false })
        .limit(50),
      fetchSentryIssues(),
    ]);
    if (logsRes.error) throw logsRes.error;
    return res.status(200).json({ logs: logsRes.data || [], sentry_issues: sentryIssues });
  } catch (err) {
    console.error('[admin/system_logs] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "resolve_log"
async function handleResolveLog(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const { id } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id required' });

  try {
    const { error } = await supabaseAdmin
      .from('system_logs')
      .update({ resolved: true })
      .eq('id', id);
    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/resolve_log] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "test-all-alerts" — fires one test message per alert type so you can
// verify the Telegram connection and all 10 wired events in one shot.
// Uses direct Telegram API calls (not sendTelegramAlert) so each result is
// individually reported even if the helper would swallow the error.
async function handleTestAllAlerts(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const token  = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return res.status(500).json({ error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured on server.' });
  }

  const ALERTS = [
    { key: 'signup',                 message: '👤 [TEST] New signup: test@example.com (free)' },
    { key: 'payment_success',        message: '💰 [TEST] Payment received: test@example.com paid ₦3,500 for Defense Pack' },
    { key: 'payment_failed',         message: '❌ [TEST] Payment failed: test@example.com — card declined' },
    { key: 'spend_warning_80pct',    message: '🔶 [TEST] Spend warning: 80% of daily cap used ($8.00/$10.00)' },
    { key: 'spend_cap_hit',          message: '⚠️ [TEST] Spend cap hit: $10.00 spent today. Claude requests blocked.' },
    { key: 'gen_failed_general',     message: '🔴 [TEST] Generation failed: topic-validator for anonymous — timeout' },
    { key: 'gen_failed_defense',     message: '🔴 [TEST] Generation failed: defense-simulator for test@example.com — timeout' },
    { key: 'defense_completed',      message: '🎓 [TEST] Defense completed: test@example.com scored 7/10' },
    { key: 'project_created',        message: '📁 [TEST] New project: test@example.com started \'My Research Project\'' },
  ];

  const results = await Promise.all(
    ALERTS.map(async ({ key, message }) => {
      try {
        const r    = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' }),
        });
        const data = await r.json();
        return { key, ok: r.ok && data.ok === true, http_status: r.status };
      } catch (err) {
        return { key, ok: false, error: err.message };
      }
    })
  );

  const allOk    = results.every(r => r.ok);
  const failures = results.filter(r => !r.ok);
  return res.status(200).json({ all_ok: allOk, sent: results.length, failures: failures.length, results });
}

// action: "test-sentry-webhook" — POSTs a fake signed Sentry payload to the webhook endpoint
// and returns whether the signature check passed and Telegram alert was sent.
async function handleTestSentryWebhook(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const secret = process.env.SENTRY_WEBHOOK_SECRET;
  if (!secret) {
    return res.status(500).json({ ok: false, error: 'SENTRY_WEBHOOK_SECRET is not set in Vercel env — webhook will reject all Sentry requests' });
  }

  const appUrl = process.env.APP_URL || 'https://www.fypro.com.ng';
  const payload = JSON.stringify({
    action: 'created',
    data: {
      event: {
        level:   'error',
        title:   '[TEST] Sentry webhook self-test — FYPro admin',
        tags:    [['feature', 'sentry-webhook-test']],
      },
    },
  });

  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  try {
    const r = await fetch(`${appUrl}/api/admin?action=sentry_webhook`, {
      method:  'POST',
      headers: {
        'Content-Type':                    'application/json',
        'sentry-hook-signature':           sig,
        'sentry-hook-resource':            'event_alert',
      },
      body: payload,
    });
    const data = await r.json().catch(() => ({}));
    return res.status(200).json({ ok: r.ok, status: r.status, response: data });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}

// action: "feedback-summary" — per-feature thumbs aggregates, last 30 days
async function handleFeedbackSummary(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabaseAdmin
      .from('feature_feedback')
      .select('feature, rating')
      .gte('created_at', since30d);

    if (error) throw error;

    const map = {};
    for (const row of data || []) {
      if (!map[row.feature]) map[row.feature] = { up: 0, down: 0 };
      if (row.rating === 1) map[row.feature].up++;
      else map[row.feature].down++;
    }

    const rows = Object.entries(map)
      .map(([feature, { up, down }]) => {
        const total = up + down;
        return { feature, up, down, total, score: total > 0 ? (up - down) / total : 0 };
      })
      .sort((a, b) => b.total - a.total);

    return res.status(200).json({ rows });
  } catch (err) {
    console.error('[admin/feedback-summary] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── Nurture email dispatcher helpers ────────────────────────────────────────

const NURTURE_FROM  = 'FYPro <hello@fypro.com.ng>';
const NURTURE_UNSUB = '<mailto:unsubscribe@fypro.com.ng>, <https://www.fypro.com.ng/settings#emails>';

async function sendOneNurtureEmail(resend, userId, email, name, emailType) {
  let resendId = null;
  let status   = 'sent';
  try {
    const { data, error } = await resend.emails.send({
      from:    NURTURE_FROM,
      to:      email,
      subject: STUDENT_EMAIL_SUBJECTS[emailType],
      html:    renderHtml(emailType, name || ''),
      text:    renderText(emailType, name || ''),
      headers: { 'List-Unsubscribe': NURTURE_UNSUB },
    });
    if (error) throw new Error(error.message);
    resendId = data?.id ?? null;
  } catch (err) {
    status = 'failed';
    console.error('[dispatch-nurture] send error', { userId, emailType, err: err.message });
  }
  try {
    await supabaseAdmin.from('email_log').insert({ user_id: userId, email_type: emailType, resend_id: resendId, status });
  } catch (dbErr) {
    if (dbErr?.code !== '23505') console.error('[dispatch-nurture] email_log insert failed', { userId, emailType });
  }
  return { userId, emailType, status };
}

// action: "dispatch-nurture-emails"
// Called every few minutes by cron-job.org.
// Sends the welcome email, defense_nudge (Day 3) and urgency_reminder (Day 7), only to confirmed addresses.
// Auth: x-cron-secret header or Authorization: Bearer CRON_SECRET.
export async function handleDispatchNurtureEmails(req, res) {
  if (!verifyCronSecret(req, res)) return;

  const now    = Date.now();
  const DAY    = 24 * 60 * 60 * 1000;
  const WINDOW = 13 * 60 * 60 * 1000; // ±13h so a daily cron never misses anyone

  const nudgeStart   = new Date(now - 3 * DAY - WINDOW).toISOString();
  const nudgeEnd     = new Date(now - 3 * DAY + WINDOW).toISOString();
  const remindStart  = new Date(now - 7 * DAY - WINDOW).toISOString();
  const remindEnd    = new Date(now - 7 * DAY + WINDOW).toISOString();
  const welcomeStart = new Date(now - 2 * DAY).toISOString(); // catch anyone missed in last 48h

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);

    const [nudgeRes, remindRes, welcomeCandRes] = await Promise.all([
      supabaseAdmin.from('users').select('id, email, full_name').gte('created_at', nudgeStart).lte('created_at', nudgeEnd),
      supabaseAdmin.from('users').select('id, email, full_name').gte('created_at', remindStart).lte('created_at', remindEnd),
      supabaseAdmin.from('users').select('id, email, full_name').gte('created_at', welcomeStart),
    ]);

    const nudgeUsers   = nudgeRes.data   || [];
    const remindUsers  = remindRes.data  || [];
    const welcomeCands = welcomeCandRes.data || [];

    const allIds = [...new Set([
      ...nudgeUsers.map(u => u.id),
      ...remindUsers.map(u => u.id),
      ...welcomeCands.map(u => u.id),
    ])];

    const sentinel = '00000000-0000-0000-0000-000000000000';
    const [logRes, prefsRes] = await Promise.all([
      supabaseAdmin.from('email_log').select('user_id, email_type').in('user_id', allIds.length ? allIds : [sentinel]),
      supabaseAdmin.from('email_preferences').select('user_id, welcome_enabled, defense_nudge_enabled, urgency_reminder_enabled, unsubscribed_all').in('user_id', allIds.length ? allIds : [sentinel]),
    ]);

    const sent    = new Set((logRes.data || []).map(r => `${r.user_id}:${r.email_type}`));
    const prefs   = {};
    for (const p of prefsRes.data || []) prefs[p.user_id] = p;

    const results = [];

    // Anyone can type someone else's address when signing up, so nothing goes out until it is confirmed.
    const waiting = [[welcomeCands, 'welcome'], [nudgeUsers, 'defense_nudge'], [remindUsers, 'urgency_reminder']]
      .some(([list, type]) => list.some(u => !sent.has(`${u.id}:${type}`)));
    const confirmed = new Set(waiting ? (await listAllAuthUsers()).filter(u => u.email_confirmed_at).map(u => u.id) : []);

    for (const u of welcomeCands) {
      if (sent.has(`${u.id}:welcome`)) continue;
      if (!confirmed.has(u.id)) { results.push({ userId: u.id, emailType: 'welcome', status: 'skipped_unconfirmed' }); continue; }
      const p = prefs[u.id];
      if (p?.unsubscribed_all || p?.welcome_enabled === false) { results.push({ userId: u.id, emailType: 'welcome', status: 'skipped_optout' }); continue; }
      results.push(await sendOneNurtureEmail(resend, u.id, u.email, u.full_name, 'welcome'));
    }

    // Day-3 defense_nudge
    for (const u of nudgeUsers) {
      if (sent.has(`${u.id}:defense_nudge`)) { results.push({ userId: u.id, emailType: 'defense_nudge', status: 'skipped_duplicate' }); continue; }
      if (!confirmed.has(u.id)) { results.push({ userId: u.id, emailType: 'defense_nudge', status: 'skipped_unconfirmed' }); continue; }
      const p = prefs[u.id];
      if (p?.unsubscribed_all || p?.defense_nudge_enabled === false) { results.push({ userId: u.id, emailType: 'defense_nudge', status: 'skipped_optout' }); continue; }
      results.push(await sendOneNurtureEmail(resend, u.id, u.email, u.full_name, 'defense_nudge'));
    }

    // Day-7 urgency_reminder
    for (const u of remindUsers) {
      if (sent.has(`${u.id}:urgency_reminder`)) { results.push({ userId: u.id, emailType: 'urgency_reminder', status: 'skipped_duplicate' }); continue; }
      if (!confirmed.has(u.id)) { results.push({ userId: u.id, emailType: 'urgency_reminder', status: 'skipped_unconfirmed' }); continue; }
      const p = prefs[u.id];
      if (p?.unsubscribed_all || p?.urgency_reminder_enabled === false) { results.push({ userId: u.id, emailType: 'urgency_reminder', status: 'skipped_optout' }); continue; }
      results.push(await sendOneNurtureEmail(resend, u.id, u.email, u.full_name, 'urgency_reminder'));
    }

    const sentCount    = results.filter(r => r.status === 'sent').length;
    const skippedCount = results.filter(r => r.status?.startsWith('skipped')).length;
    const failedCount  = results.filter(r => r.status === 'failed').length;
    console.log(`[dispatch-nurture] done — sent:${sentCount} skipped:${skippedCount} failed:${failedCount}`);
    return res.status(200).json({ ok: true, sent: sentCount, skipped: skippedCount, failed: failedCount, results });
  } catch (err) {
    console.error('[dispatch-nurture-emails] fatal error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "prune-ai-cost-log"
// Triggered by external cron (cron-job.org), same auth pattern as daily-report.
// Hard-deletes ai_call_log rows older than 90 days. No rollup: daily_usage already
// retains the long-term aggregate independently of this per-call table — see
// docs/specs/2026-08-03-w3-cost-telemetry-design.md.
async function handlePruneAiCostLog(req, res) {
  if (!verifyCronSecret(req, res)) return;

  try {
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const { error, count } = await supabaseAdmin
      .from('ai_call_log')
      .delete({ count: 'exact' })
      .lt('created_at', cutoff);

    if (error) throw error;

    console.log(`[prune-ai-cost-log] deleted ${count ?? 0} row(s) older than ${cutoff}`);
    return res.status(200).json({ deleted: count ?? 0 });
  } catch (err) {
    console.error('[prune-ai-cost-log] error:', err.message);
    Sentry.captureException(err);
    return res.status(500).json({ error: 'Prune failed.' });
  }
}

// action: "daily-report"
// Triggered by Vercel cron or external cron (cron-job.org).
// Accepts either Vercel-native (Authorization: Bearer) or x-cron-secret header.
// Aggregates today's key metrics and posts a summary to Telegram.
// action: "visits". Page views, visits, sources and tools, from PostHog. ?days=1, 7, 30 or 90
async function handleVisits(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json(await siteNumbers(req.query.days));
}

// Goes with the nightly report, but a muted report doesn't stop it. A failure always sends its own alert.
async function nightlyBackup() {
  try {
    const done = await runBackup();
    return done.saved ? `saved (${done.rows.toLocaleString()} rows, ${done.megabytes} MB)` : done.reason;
  } catch (err) {
    console.error('[admin/daily-report] backup failed:', err.message);
    Sentry.captureException(err);
    await sendTelegramAlert(`🔴 Tonight's backup failed: ${escapeTgHtml(err.message)}`);
    return 'FAILED';
  }
}

async function handleDailyReport(req, res) {
  if (!verifyCronSecret(req, res)) return;
  const backup = await nightlyBackup();

  try {
    const today      = new Date().toISOString().slice(0, 10);
    const todayStart = `${today}T00:00:00.000Z`;
    const cap        = parseFloat(process.env.DAILY_CAP_USD || '10');

    const hidden = await testAccounts();
    const [
      everyone,
      paymentsAllRes,
      paymentsTodayRes,
      usageRes,
      failedGenRes,
      defenseRes,
      projectsRes,
      stepFeaturesRes,
      aiReuse,
      newUsersRes,
      totalUsersRes,
      orphanedPaymentsRes,
      visits,
    ] = await Promise.all([
      listAllAuthUsers(),
      supabaseAdmin.from('payments').select('user_id, paystack_reference, amount_kobo').eq('status', 'success'),
      supabaseAdmin.from('payments').select('user_id, paystack_reference, amount_kobo').eq('status', 'success').gte('created_at', todayStart),
      supabaseAdmin.from('daily_usage').select('total_cost_usd, request_count').eq('date', today).maybeSingle(),
      supabaseAdmin.from('generation_failures').select('*', { count: 'exact', head: true }).gte('created_at', todayStart),
      without(supabaseAdmin.from('defense_sessions').select('*', { count: 'exact', head: true }).gte('completed_at', todayStart), 'user_id', hidden),
      without(supabaseAdmin.from('projects').select('*', { count: 'exact', head: true }).gte('created_at', todayStart), 'user_id', hidden),
      supabaseAdmin.from('project_steps').select('user_id, step_type').is('result_json->>skipped', null).gte('updated_at', todayStart),
      readAiReuse(),
      without(supabaseAdmin.from('users').select('*', { count: 'exact', head: true }).gte('created_at', todayStart), 'id', hidden),
      without(supabaseAdmin.from('users').select('*', { count: 'exact', head: true }), 'id', hidden),
      supabaseAdmin
        .from('payments')
        .select('paystack_reference, tier, created_at')
        .eq('status', 'pending')
        .lt('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
        .order('created_at', { ascending: false })
        .limit(10),
      siteNumbers(1),
    ]);

    const activeToday = realOnly(everyone, hidden, 'id').filter(u => u.last_sign_in_at >= todayStart).length;
    const totalUsers  = totalUsersRes.count || 0;
    const newUsers    = newUsersRes.count   || 0;

    const allPayments   = realOnly(paymentsAllRes.data, hidden);
    const todayPayments = realOnly(paymentsTodayRes.data, hidden);
    const totalRevNgn   = allPayments.reduce((s, p)   => s + Math.round((p.amount_kobo || 0) / 100), 0);
    const todayRevNgn   = todayPayments.reduce((s, p) => s + Math.round((p.amount_kobo || 0) / 100), 0);

    const usageRow         = usageRes.data;
    const spentUsd         = parseFloat(usageRow?.total_cost_usd || 0);
    const generationsToday = usageRow?.request_count || 0;
    const failedToday      = failedGenRes.count || 0;

    const defensesToday = defenseRes.count  || 0;
    const projectsToday = projectsRes.count || 0;

    // Top feature today from completed project_steps
    const stepRows   = realOnly(stepFeaturesRes.data, hidden);
    const stepCounts = {};
    for (const row of stepRows) {
      if (row.step_type) stepCounts[row.step_type] = (stepCounts[row.step_type] || 0) + 1;
    }
    const topEntry = Object.entries(stepCounts).sort((a, b) => b[1] - a[1])[0];
    const topFeatureLabel = topEntry
      ? `${topEntry[0].replace(/_/g, ' ')} (${topEntry[1]} saved)`
      : 'None yet';

    const orphanedRows = orphanedPaymentsRes.data || [];
    if (orphanedPaymentsRes.error) {
      console.warn('[admin/daily-report] orphaned payments query failed:', orphanedPaymentsRes.error.message);
    }
    const orphanedSection = orphanedRows.length > 0
      ? [
          ``,
          `⚠️ Orphaned Payments (${orphanedRows.length} stuck >24h)`,
          ...orphanedRows.slice(0, 3).map(p => {
            const age = Math.round((Date.now() - new Date(p.created_at).getTime()) / 3600000);
            return `- ${p.tier} | ${p.paystack_reference} | ${age}h ago`;
          }),
          ...(orphanedRows.length > 3 ? [`- ...and ${orphanedRows.length - 3} more`] : []),
        ]
      : [];

    const MONTHS  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const now     = new Date();
    const dateStr = `${now.getUTCDate()} ${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`;

    const message = [
      `📊 FYPro Daily Report — ${dateStr}`,
      ``,
      `👥 Users`,
      `- Total: ${totalUsers} | New today: ${newUsers} | Active: ${activeToday}`,
      ``,
      `💰 Revenue`,
      `- Today: ₦${todayRevNgn.toLocaleString()} | Total: ₦${totalRevNgn.toLocaleString()} | Payments: ${todayPayments.length}`,
      ``,
      `🤖 AI Usage`,
      `- Runs: ${generationsToday} | Failed: ${failedToday} | Spend: $${spentUsd.toFixed(2)}/$${cap.toFixed(0)} | Reused: ${aiReuse ? `${Math.round(aiReuse.pct)}%` : 'not known'}`,
      ``,
      `🎓 Academic`,
      `- Defenses: ${defensesToday} | Projects: ${projectsToday}`,
      ``,
      `🗣 Examiner voices: ${await getVoiceEnabled() ? 'on' : 'OFF'}`,
      `- ${voiceText(await voiceUsage())}`,
      ``,
      `📈 Top feature: ${topFeatureLabel}`,
      ``,
      `💾 Backup: ${backup}`,
      ...(visits.total ? [
        ``,
        `👀 Visits`,
        `- Visits: ${visits.total.visits} | Visitors: ${visits.total.visitors} | Page views: ${visits.total.views}`,
        ...(visits.sources.length > 0 ? [`- From: ${visits.sources.slice(0, 3).map(s => `${s.name} ${s.visits}`).join(' | ')}`] : []),
      ] : []),
      ...orphanedSection,
    ].join('\n');

    if (await getDailyReportEnabled()) {
      await sendTelegramAlert(message);
    } else {
      console.log('[admin/daily-report] skipped — disabled via Telegram /alerts toggle');
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/daily-report] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "resolve-sentry-issues"
// Resolves specific Sentry issues by ID using the bulk update API.
// Body: { ids: string[] }
async function handleResolveSentryIssues(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const { ids } = req.body || {};
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'ids array required' });
  }

  const token   = process.env.SENTRY_AUTH_TOKEN;
  const org     = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_PROJECT;
  if (!token || !org || !project) {
    return res.status(500).json({ error: 'Sentry env vars not configured' });
  }

  const query = ids.map(id => `id=${encodeURIComponent(id)}`).join('&');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const r = await fetch(
      `https://sentry.io/api/0/projects/${org}/${project}/issues/?${query}`,
      {
        method:  'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body:    JSON.stringify({ status: 'resolved' }),
        signal:  controller.signal,
      }
    );
    clearTimeout(timeout);
    const responseText = await r.text();
    if (!r.ok) {
      console.error('[admin/resolve-sentry-issues] Sentry API error', r.status, responseText.slice(0, 300));
      return res.status(502).json({ error: `Sentry returned ${r.status} — check token has Issues: Write scope` });
    }
    return res.status(200).json({ ok: true, resolved: ids.length });
  } catch (err) {
    clearTimeout(timeout);
    const msg = err.name === 'AbortError' ? 'Sentry API timed out (8s)' : err.message;
    console.error('[admin/resolve-sentry-issues] error:', msg);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "get-maintenance-mode" — admin only
async function handleGetMaintenanceMode(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    const { data, error } = await supabaseAdmin
      .from('app_config')
      .select('key, value, updated_at')
      .in('key', ['maintenance_mode', 'maintenance_message']);

    if (error) throw error;

    const rows    = data || [];
    const modeRow = rows.find(r => r.key === 'maintenance_mode');
    const msgRow  = rows.find(r => r.key === 'maintenance_message');

    return res.status(200).json({
      maintenance_mode:    modeRow?.value === 'true',
      maintenance_message: msgRow?.value  || '',
      updated_at:          modeRow?.updated_at || null,
    });
  } catch (err) {
    console.error('[admin/get-maintenance-mode] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "voice" — admin only. GET reads the switch and the usage, POST turns the voices on or off.
async function handleVoice(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  try {
    if (req.method === 'POST') {
      const { enabled } = req.body || {};
      if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled (boolean) required' });
      await setVoiceEnabled(enabled);
      sendTelegramAlert(`🗣 Examiner voices switched ${enabled ? 'ON' : 'OFF'} by admin`).catch(() => {});
    }
    const [enabled, usage] = await Promise.all([getVoiceEnabled(), voiceUsage()]);
    return res.status(200).json({ enabled, usage: voiceText(usage), percent: usage.ready ? usage.percent : null });
  } catch (err) {
    console.error('[admin/voice] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "set-maintenance-mode" — admin only
async function handleSetMaintenanceMode(req, res) {
  const caller = await verifyAdmin(req, res);
  if (!caller) return;

  const { enabled, message } = req.body || {};
  if (typeof enabled !== 'boolean') {
    return res.status(400).json({ error: 'enabled (boolean) required' });
  }

  try {
    await setMaintenanceModeLib(enabled);

    if (typeof message === 'string') {
      await supabaseAdmin.from('app_config').upsert({
        key:        'maintenance_message',
        value:      message,
        updated_at: new Date().toISOString(),
      });
    }

    sendTelegramAlert(
      `🔧 Maintenance mode ${enabled ? 'ENABLED 🔴' : 'DISABLED 🟢'} by admin${message ? `\nMessage: ${message}` : ''}`
    ).catch(() => {});

    return res.status(200).json({ ok: true, maintenance_mode: enabled });
  } catch (err) {
    console.error('[admin/set-maintenance-mode] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// action: "maintenance-info" — public, no auth, only exposes the maintenance message
async function handleMaintenanceInfo(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const { data } = await supabaseAdmin
      .from('app_config')
      .select('value')
      .eq('key', 'maintenance_message')
      .maybeSingle();
    return res.status(200).json({ maintenance_message: data?.value || '' });
  } catch {
    return res.status(200).json({ maintenance_message: '' });
  }
}

// ─── action: sync-run-counts ──────────────────────────────────────────────────
// Moved from api/ai.js — belongs in admin/entitlements surface, not the AI proxy.

async function handleSyncRunCounts(req, res) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  let user;
  try {
    const { data, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !data?.user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    user = data.user;
  } catch (authErr) {
    console.error('[admin/sync-run-counts] auth.getUser threw:', authErr.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }

  const { run_counts } = req.body || {};
  if (!run_counts || typeof run_counts !== 'object' || Array.isArray(run_counts)) {
    return res.status(400).json({ error: 'run_counts must be a plain object.' });
  }

  try {
    const { data: existing } = await supabaseAdmin
      .from('user_entitlements')
      .select('run_counts, paid_features')
      .eq('user_id', user.id)
      .maybeSingle();

    const serverCounts = (existing?.run_counts && typeof existing.run_counts === 'object')
      ? existing.run_counts
      : {};
    // The same plans api/ai.js treats as paid.
    const paid = ['student_pack', 'defense_pack', 'express_defense'].some(f => existing?.paid_features?.includes(f));

    const merged = mergeRunCounts(serverCounts, run_counts, paid);

    const { error } = await supabaseAdmin
      .from('user_entitlements')
      .upsert(
        { user_id: user.id, run_counts: merged, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      )
      .select('user_id');

    if (error) {
      console.error('[admin/sync-run-counts] upsert error:', error.message);
      return res.status(500).json({ error: 'Failed to sync run counts.' });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[admin/sync-run-counts] error:', err.message);
    return res.status(500).json({ error: 'Unexpected error syncing run counts.' });
  }
}

const ERROR_SPIKE_THRESHOLD = 5;

// action: "error-check" — cron-triggered (every 4 hours via cron-job.org).
// Fires a Telegram alert if unresolved errors in the last 24h exceed the threshold.
// Deduplicated via Redis so at most one alert fires per UTC day.
async function handleErrorCheck(req, res) {
  if (!verifyCronSecret(req, res)) return;

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const today    = new Date().toISOString().slice(0, 10);

  let errorCount = 0;
  try {
    const { count, error } = await supabaseAdmin
      .from('system_logs')
      .select('*', { count: 'exact', head: true })
      .eq('severity', 'error')
      .eq('resolved', false)
      .gte('created_at', since24h);

    if (error) throw error;
    errorCount = count || 0;
  } catch (err) {
    console.error('[admin/error-check] DB query failed:', err.message);
    return res.status(500).json({ error: 'DB query failed' });
  }

  // Runs every few hours, so this is where a nearly empty voice allowance is noticed.
  const warning = voiceWarning(await voiceUsage());
  if (warning) await sendTelegramAlertOnce(warning.text, `tg:${warning.key}`, 40 * 24 * 3600).catch(() => null);

  if (errorCount <= ERROR_SPIKE_THRESHOLD) {
    return res.status(200).json({ ok: true, error_count: errorCount, alert_sent: false });
  }

  // Deduplicate: only fire once per UTC day
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    console.error('[admin/error-check] Redis not configured — cannot deduplicate, skipping alert');
    return res.status(500).json({ error: 'Redis not configured' });
  }

  let alertSent = false;
  try {
    const redis     = getAdminRedis();
    const dedupeKey = `alert:error-spike:${today}`;
    const result    = await redis.set(dedupeKey, '1', { nx: true, ex: 90000 });
    // result is 'OK' when the key was freshly set (first alert of the day)
    // result is null when the key already existed (alert already sent today)
    if (result === 'OK') {
      await sendTelegramAlert(
        `🚨 Error spike: <b>${errorCount}</b> unresolved errors in the last 24h\nCheck /errors in the admin bot.`
      );
      alertSent = true;
    }
  } catch (err) {
    console.error('[admin/error-check] Redis/Telegram failed:', err.message);
    // Non-fatal — still return success so cron doesn't retry aggressively
  }

  return res.status(200).json({ ok: true, error_count: errorCount, alert_sent: alertSent });
}

// action: "ping" — public health check for UptimeRobot and other external monitors.
// No auth required. Returns 200 as long as the function is reachable.
async function handlePing(req, res) {
  return res.status(200).json({ ok: true, service: 'fypro', ts: Date.now() });
}

// ── Data Tab helpers ────────────────────────────────────────────────────────

// Groups rows by date bucket for the last `days` days, returns [{date,count}]
function groupByDay(rows, dateField, days) {
  const result = {}
  const now = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    result[d.toISOString().slice(0, 10)] = 0
  }
  for (const row of rows) {
    const key = (row[dateField] || '').slice(0, 10)
    if (key in result) result[key]++
  }
  return Object.entries(result).map(([date, count]) => ({ date, count }))
}

// Groups rows by a string field, returns [{name,value}] sorted desc by value
function groupByField(rows, field) {
  const result = {}
  for (const row of rows) {
    const key = String(row[field] || 'unknown')
    result[key] = (result[key] || 0) + 1
  }
  return Object.entries(result)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value }))
}

// Buckets defense session scores into 10 slots (score 1–10), returns [{bucket,count}]
function scoreHistogram(rows) {
  const buckets = Array.from({ length: 10 }, (_, i) => ({ bucket: i + 1, count: 0 }))
  for (const row of rows) {
    const s = Math.round(row.total_score || 0)
    if (s >= 1 && s <= 10) buckets[s - 1].count++
  }
  return buckets
}

// action: "data-tab" — curated KPIs + 8 chart datasets + 30 table row counts
async function handleDataTab(req, res) {
  const caller = await verifyAdmin(req, res)
  if (!caller) return

  try {
    const today        = new Date().toISOString().slice(0, 10)
    const todayStart   = `${today}T00:00:00.000Z`
    const sevenDaysAgo = new Date(Date.now() - 7  * 86400000).toISOString()
    const thirtyDaysAgo= new Date(Date.now() - 30 * 86400000).toISOString()

    const hidden = await testAccounts()

    // ── Parallel data fetches ────────────────────────────────────────────────
    const [
      { count: totalUsers },
      { count: usersToday },
      { data: successPayments },
      { data: todayPayments },
      { count: totalSessions },
      { data: sessionScores },
      { count: totalCerts },
      { data: usersByDayRows },
      { data: paymentTierRows },
      { data: projectRows },
      { data: certRows },
      { data: achievementRows },
      { data: referralRows },
      { data: failureRows },
    ] = await Promise.all([
      without(supabaseAdmin.from('users').select('*', { count: 'exact', head: true }), 'id', hidden),
      without(supabaseAdmin.from('users').select('*', { count: 'exact', head: true }).gte('created_at', todayStart), 'id', hidden),
      supabaseAdmin.from('payments').select('user_id, paystack_reference, amount_kobo').eq('status', 'success'),
      supabaseAdmin.from('payments').select('user_id, paystack_reference, amount_kobo').eq('status', 'success').gte('created_at', todayStart),
      without(supabaseAdmin.from('defense_sessions').select('*', { count: 'exact', head: true }), 'user_id', hidden),
      without(supabaseAdmin.from('defense_sessions').select('total_score').not('total_score', 'is', null), 'user_id', hidden),
      without(supabaseAdmin.from('defense_certificates').select('*', { count: 'exact', head: true }), 'user_id', hidden),
      without(supabaseAdmin.from('users').select('created_at').gte('created_at', sevenDaysAgo), 'id', hidden),
      supabaseAdmin.from('payments').select('user_id, paystack_reference, tier, amount_kobo').eq('status', 'success'),
      without(supabaseAdmin.from('projects').select('status, mode'), 'user_id', hidden),
      without(supabaseAdmin.from('defense_certificates').select('issued_at').gte('issued_at', thirtyDaysAgo), 'user_id', hidden),
      supabaseAdmin.from('user_achievements').select('achievement_key'),
      supabaseAdmin.from('referrals').select('created_at').gte('created_at', thirtyDaysAgo),
      supabaseAdmin.from('generation_failures').select('feature'),
    ])

    // ── KPIs ────────────────────────────────────────────────────────────────
    const revenueNgn      = Math.round(realOnly(successPayments, hidden).reduce((s, r) => s + (r.amount_kobo || 0), 0) / 100)
    const revenueTodayNgn = Math.round(realOnly(todayPayments, hidden).reduce((s, r) => s + (r.amount_kobo || 0), 0) / 100)
    const avgScore        = sessionScores?.length
      ? parseFloat((sessionScores.reduce((s, r) => s + (r.total_score || 0), 0) / sessionScores.length).toFixed(1))
      : 0
    const passRate        = totalSessions > 0
      ? parseFloat(((totalCerts / totalSessions) * 100).toFixed(1))
      : 0

    // ── Payment tier revenue (in ₦) ─────────────────────────────────────────
    const tierMap = {}
    for (const r of realOnly(paymentTierRows, hidden)) {
      const t = r.tier || 'unknown'
      tierMap[t] = (tierMap[t] || 0) + (r.amount_kobo || 0)
    }
    const paymentsByTier = Object.entries(tierMap)
      .sort((a, b) => b[1] - a[1])
      .map(([name, kobo]) => ({ name, value: Math.round(kobo / 100) }))

    // ── Table row counts (all 31 tables in parallel) ─────────────────────────
    const ALL_TABLES = [
      'admin_users','ai_call_log','app_config','auth_attempts','daily_usage',
      'defense_certificates','defense_credits','defense_sessions','defense_turns',
      'email_log','email_preferences','feature_feedback','generation_failures',
      'institutions','notifications','payment_issues','payments',
      'project_steps','projects','push_subscriptions','referrals',
      'response_times','system_logs','user_achievements','user_entitlements',
      'user_onboarding','user_progress','user_ratings','user_reports','users',
      'workspace_documents',
    ]
    const countResults = await Promise.all(
      ALL_TABLES.map(t =>
        supabaseAdmin.from(t).select('*', { count: 'exact', head: true })
          .then(({ count, error }) => [t, error ? 0 : (count || 0)])
      )
    )
    const tableCounts = Object.fromEntries(countResults)

    return res.status(200).json({
      kpis: {
        total_users:       totalUsers    || 0,
        users_today:       usersToday    || 0,
        revenue_ngn:       revenueNgn,
        revenue_today_ngn: revenueTodayNgn,
        defense_sessions:  totalSessions || 0,
        avg_score:         avgScore,
        certificates:      totalCerts    || 0,
        pass_rate:         passRate,
      },
      charts: {
        users_by_day:       groupByDay(usersByDayRows   || [], 'created_at', 7),
        payments_by_tier:   paymentsByTier,
        projects_by_status: groupByField(projectRows    || [], 'status'),
        projects_by_mode:   groupByField(projectRows    || [], 'mode'),
        defense_score_histogram: scoreHistogram(sessionScores || []),
        certs_by_day:            groupByDay(certRows          || [], 'issued_at', 30),
        achievements_by_key:     groupByField(achievementRows || [], 'achievement_key').slice(0, 8),
        referrals_by_day:   groupByDay(referralRows      || [], 'created_at', 30),
        failures_by_feature: groupByField(failureRows   || [], 'feature').slice(0, 6),
      },
      table_counts: tableCounts,
    })
  } catch (err) {
    console.error('[admin/data-tab] error:', err.message)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

// action: "data-browse" — paginated table viewer with search + sort
async function handleDataBrowse(req, res) {
  const caller = await verifyAdmin(req, res)
  if (!caller) return

  const table  = String(req.query.table  || '').toLowerCase()
  const search = String(req.query.search || '').slice(0, 200).trim()
  const page   = Math.max(1, parseInt(req.query.page)  || 1)
  const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20))
  const sort   = String(req.query.sort || 'created_at')
  const dir    = req.query.dir === 'asc'

  if (!ALLOWED_TABLES.has(table)) {
    return res.status(400).json({ error: `Unknown table: ${table}` })
  }

  try {
    const offset = (page - 1) * limit

    // Get a sample row first to discover text columns and validate sort column
    const { data: sample } = await supabaseAdmin.from(table).select('*').limit(1)
    const sampleRow = sample?.[0] || {}
    const textColumns = Object.entries(sampleRow)
      .filter(([k, v]) => typeof v === 'string' && k !== 'id' && !k.endsWith('_id'))
      .map(([k]) => k)
    // Only sort by a column that actually exists in this table
    const safeSortCol = (sort in sampleRow) ? sort
      : ('created_at' in sampleRow) ? 'created_at'
      : null

    // Build orFilter once — used by both count and main query
    const orFilter = (search && textColumns.length > 0)
      ? textColumns.map(col => `${col}.ilike."%${search.replace(/[\\"]/g, '\\$&')}%"`).join(',')
      : null

    // Get total count — with search filter applied when present
    let countQuery = supabaseAdmin.from(table).select('*', { count: 'exact', head: true })
    if (orFilter) countQuery = countQuery.or(orFilter)
    const { count: total, error: countErr } = await countQuery
    if (countErr) throw countErr

    // Build main query — with search filter applied when present
    let query = supabaseAdmin.from(table).select('*').range(offset, offset + limit - 1)
    if (orFilter) query = query.or(orFilter)

    const { data: rows, error: rowErr } = safeSortCol
      ? await query.order(safeSortCol, { ascending: dir })
      : await query
    if (rowErr) throw rowErr

    const allRows = rows || []
    return res.status(200).json({
      rows:    allRows,
      total:   total || 0,
      columns: allRows.length > 0 ? Object.keys(allRows[0]) : Object.keys(sampleRow),
      page,
      limit,
    })
  } catch (err) {
    console.error('[admin/data-browse] error:', err.message)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

async function handleGetFounderPhotoUploadUrl(req, res) {
  const caller = await verifyAdmin(req, res)
  if (!caller) return

  const { data, error } = await supabaseAdmin.storage
    .from('admin-assets')
    .createSignedUploadUrl('founder/profile.jpg', { upsert: true })

  if (error) {
    console.error('[admin/get-founder-photo-upload-url]', error.message)
    return res.status(500).json({ error: 'Failed to create upload URL' })
  }

  return res.status(200).json({ signedUrl: data.signedUrl, token: data.token, path: data.path })
}

async function handleUpdateFounderPhoto(req, res) {
  const caller = await verifyAdmin(req, res)
  if (!caller) return

  const { url } = req.body || {}
  if (!url || typeof url !== 'string' || !url.startsWith('https://')) {
    return res.status(400).json({ error: 'Invalid url' })
  }

  const { error } = await supabaseAdmin
    .from('app_config')
    .upsert({ key: 'founder_photo', value: url, updated_at: new Date().toISOString() })

  if (error) {
    console.error('[admin/update-founder-photo]', error.message)
    return res.status(500).json({ error: 'Failed to save photo URL' })
  }

  return res.status(200).json({ ok: true })
}

// ─── action: helpers ──────────────────────────────────────────────────────────
// GET lists everything. POST makes one change, named in `change`.

async function handleHelpers(req, res) {
  if (!(await verifyAdmin(req, res))) return;
  try {
    if (req.method === 'GET') return res.status(200).json(await listHelpers());

    const body = req.body || {};
    if (body.change === 'switch') {
      if (typeof body.enabled !== 'boolean') return res.status(400).json({ error: 'Say on or off.' });
      await setHelpersEnabled(body.enabled);
      return res.status(200).json({ ok: true });
    }
    if (body.change === 'add') {
      const v = validate(HelperSchema, body);
      if (!v.ok) return res.status(400).json({ error: v.error });
      const problem = await addHelper(v.data);
      return problem ? res.status(409).json({ error: problem }) : res.status(200).json({ ok: true });
    }
    if (body.change === 'active') {
      const v = validate(HelperActiveSchema, body);
      if (!v.ok) return res.status(400).json({ error: v.error });
      await setHelperActive(v.data.id, v.data.active);
      return res.status(200).json({ ok: true });
    }
    if (body.change === 'sale') {
      const v = validate(HelperSaleSchema, body);
      if (!v.ok) return res.status(400).json({ error: v.error });
      const done = await setSaleStatus(v.data.id, v.data.from, v.data.to);
      return done ? res.status(200).json({ ok: true }) : res.status(409).json({ error: 'That sale has changed since this page loaded.' });
    }
    return res.status(400).json({ error: 'Unknown change' });
  } catch (err) {
    console.error('[admin/helpers]', err.message);
    return res.status(500).json({ error: 'Please try again.' });
  }
}

// ─── action: test-accounts ──────────────────────────────────────────────────
// The owner ticks their own accounts so they stop counting. Nothing is changed or deleted.

export async function handleTestAccounts(req, res) {
  if (!(await verifyAdmin(req, res))) return;
  try {
    if (req.method === 'POST') {
      const v = validate(TestAccountsSchema, req.body || {});
      if (!v.ok) return res.status(400).json({ error: v.error });
      await saveTestAccounts(v.data);
      return res.status(200).json({ ok: true });
    }
    const [authUsers, paid, hidden] = await Promise.all([
      listAllAuthUsers(),
      supabaseAdmin.from('payments').select('user_id, paystack_reference, amount_kobo, tier, created_at').eq('status', 'success').order('created_at', { ascending: false }),
      testAccounts(),
    ]);
    if (paid.error) throw paid.error;
    const naira = rows => Math.round(rows.reduce((n, p) => n + (p.amount_kobo || 0), 0) / 100);
    return res.status(200).json({
      chosen: hidden,
      accounts: authUsers
        .map(u => ({ id: u.id, email: u.email || '', joined: u.created_at, paid_ngn: naira(paid.data.filter(p => p.user_id === u.id)) }))
        .sort((a, b) => b.joined.localeCompare(a.joined)),
      ownerless: paid.data.filter(p => !p.user_id)
        .map(p => ({ reference: p.paystack_reference, tier: p.tier, naira: naira([p]), date: p.created_at })),
    });
  } catch (err) {
    console.error('[admin/test-accounts]', err.message);
    return res.status(500).json({ error: 'Please try again.' });
  }
}

// ─── action: send-email ───────────────────────────────────────────────────────
// One email to one person, from hello@. Never a list: that is what /broadcast is for.

export async function handleSendEmail(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!(await verifyAdmin(req, res))) return;
  const rl = await rateLimitCheck(req, { userDay: 50, ipDay: 80, prefix: 'admin:send-email' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  const v = validate(AdminEmailSchema, req.body || {});
  if (!v.ok) return res.status(400).json({ error: v.error });
  const { to, subject, message } = v.data;
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: 'FYPro <hello@fypro.com.ng>', to, subject, text: message, html: personalHtml(subject, message),
  });
  if (error) {
    console.error('[admin/send-email]', error.message);
    return res.status(502).json({ error: 'The email could not be sent. Please try again.' });
  }
  return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
  try {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method === 'HEAD' && req.query.action === 'ping') return res.status(200).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const action = req.query.action;

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch (err) {
    console.error('[admin] readRawBody failed:', err.message);
    return res.status(500).json({ error: 'Failed to read request body' });
  }

  if (action === 'sentry_webhook') return handleSentryWebhook(req, res, rawBody);
  if (action === 'ping')           return handlePing(req, res);

  try {
    req.body = rawBody.length ? JSON.parse(rawBody.toString('utf8')) : {};
  } catch {
    req.body = {};
  }

  if (action === 'health')           return handleHealth(req, res);
  if (action === 'alert-check')      return handleAlertCheck(req, res);
  if (action === 'dashboard')        return handleDashboard(req, res);
  if (action === 'vitals')           return handleVitals(req, res);
  if (action === 'failures')         return handleFailures(req, res);
  if (action === 'resolve-failure')  return handleResolveFailure(req, res);
  if (action === 'delete-user')        return handleDeleteUser(req, res);
  if (action === 'ban-user')           return handleBanUser(req, res);
  if (action === 'unban-user')         return handleUnbanUser(req, res);
  if (action === 'reset-usage')        return handleResetUsage(req, res);
  if (action === 'reset-run-counts')   return handleResetRunCounts(req, res);
  if (action === 'grant-entitlement')  return handleGrantEntitlement(req, res);
  if (action === 'debug-redis-keys')   return handleDebugRedisKeys(req, res);
  if (action === 'diagnose-user')      return handleDiagnoseUser(req, res);
  if (action === 'self-delete')            return handleSelfDelete(req, res);
  if (action === 'auth-attempts')          return handleAuthAttempts(req, res);
  if (action === 'payment-issues')         return handlePaymentIssues(req, res);
  if (action === 'resolve-payment-issue')  return handleResolvePaymentIssue(req, res);
  if (action === 'system_logs')        return handleSystemLogs(req, res);
  if (action === 'resolve_log')         return handleResolveLog(req, res);
  if (action === 'feedback-summary')        return handleFeedbackSummary(req, res);
  if (action === 'report-payment-issue')    return handleReportPaymentIssue(req, res);
  if (action === 'test-all-alerts')         return handleTestAllAlerts(req, res);
  if (action === 'test-sentry-webhook')     return handleTestSentryWebhook(req, res);
  if (action === 'daily-report')            return handleDailyReport(req, res);
  if (action === 'prune-ai-cost-log')       return handlePruneAiCostLog(req, res);
  if (action === 'error-check')             return handleErrorCheck(req, res);
  if (action === 'dispatch-nurture-emails') return handleDispatchNurtureEmails(req, res);
  if (action === 'resolve-sentry-issues')   return handleResolveSentryIssues(req, res);
  if (action === 'get-maintenance-mode')    return handleGetMaintenanceMode(req, res);
  if (action === 'set-maintenance-mode')    return handleSetMaintenanceMode(req, res);
  if (action === 'maintenance-info')        return handleMaintenanceInfo(req, res);
  if (action === 'voice')                   return handleVoice(req, res);
  if (action === 'sync-run-counts') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    return handleSyncRunCounts(req, res);
  }
  if (action === 'visits')      return handleVisits(req, res);
  if (action === 'helpers')     return handleHelpers(req, res);
  if (action === 'send-email')  return handleSendEmail(req, res);
  if (action === 'test-accounts') return handleTestAccounts(req, res);
  if (action === 'data-tab')    return handleDataTab(req, res);
  if (action === 'data-browse') return handleDataBrowse(req, res);
  if (action === 'get-founder-photo-upload-url') return handleGetFounderPhotoUploadUrl(req, res)
  if (action === 'update-founder-photo')         return handleUpdateFounderPhoto(req, res)

  return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (err) {
    Sentry.captureException(err);
    console.error('[api/admin] unhandled error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
