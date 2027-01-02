import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, memo } from 'react'
import { Link } from 'react-router-dom'
import { useUser } from '../../hooks/useUser'
import FyproLogo from '../../components/FyproLogo'
import Dialog from '../../components/Dialog'
import FeatureFeedbackWidget from './widgets/FeatureFeedbackWidget'
import Visits from './Visits'
import Helpers from './Helpers'
import Mail from './Mail'
import TestAccounts from './TestAccounts'
import SecondStep from './SecondStep'
import { Bars, DiagnoseResult, Empty, Failed, LiveFeed, Section, SortHead, SpendStat, Stat, Table, Tag, Trend, Waiting } from './parts'
import { featureName, fmtDate, naira, plural, tierName, timeAgo, words } from './format'
import { supabase } from '../../lib/supabase'
import '../../styles/admin.css'

const BROWSER_TABLES = [
  'admin_users', 'ai_call_log', 'app_config', 'auth_attempts', 'daily_usage',
  'defense_certificates', 'defense_credits', 'defense_sessions', 'defense_turns',
  'email_log', 'email_preferences', 'feature_feedback', 'generation_failures',
  'institutions', 'notifications', 'payment_issues', 'payments',
  'project_steps', 'projects', 'push_subscriptions', 'referrals',
  'response_times', 'system_logs', 'user_achievements', 'user_entitlements',
  'user_onboarding', 'user_progress', 'user_ratings', 'user_reports', 'users',
  'workspace_documents',
]

const PAGE_SIZE = 20

const USER_COLUMNS = [['email', 'Email'], ['plan', 'Plan'], ['status', 'Status'], ['signup_date', 'Joined'], ['last_active', 'Last active']]

const STATUS = {
  active:     { tone: 'good', label: 'Active' },
  inactive:   { tone: 'warn', label: 'Not active' },
  churned:    { tone: null,   label: 'Left' },
  never_used: { tone: null,   label: 'Never used' },
  banned:     { tone: 'bad',  label: 'Banned' },
}

const LEVELS = {
  error:   { tone: 'bad',  label: 'Error' },
  warning: { tone: 'warn', label: 'Warning' },
  info:    { tone: 'blue', label: 'Info' },
}

const REPORT_FILTERS = [['open', 'Open'], ['acknowledged', 'Seen'], ['resolved', 'Sorted'], ['all', 'All']]
const REPORT_STATUS = {
  open:         { tone: 'bad',  label: 'Open' },
  acknowledged: { tone: 'warn', label: 'Seen' },
  resolved:     { tone: 'good', label: 'Sorted' },
}

const QUIET = { level: 0, label: 'Quiet' }

// Healthy: answers under 3 seconds and no failures. Slow: 3 to 8 seconds, or 1 to 5 failures.
// Down: over 8 seconds, or 6 or more failures. Nothing in the last 30 minutes: nothing to judge.
function aiHealth(v) {
  if (!v?.last_call_at || Date.now() - new Date(v.last_call_at).getTime() > 30 * 60 * 1000) return null
  const ms = v.avg_response_ms
  const failed = v.failures_today ?? 0
  if ((ms !== null && ms > 8000) || failed >= 6) return { level: 2, label: 'Down', tone: 'bad' }
  if ((ms !== null && ms > 3000) || failed >= 1) return { level: 1, label: 'Having trouble', tone: 'warn' }
  return { level: 0, label: 'Healthy', tone: 'good' }
}

function cellText(value) {
  if (value === null || value === undefined) return { text: '' }
  if (typeof value === 'boolean') return { text: value ? 'Yes' : 'No' }
  const full = typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(full)) return { text: `${full.slice(0, 8)}…`, full }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(full)) {
    return { text: `${fmtDate(full)}, ${new Date(full).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`, full }
  }
  return full.length > 60 ? { text: `${full.slice(0, 60)}…`, full } : { text: full }
}

function Gate({ title, children, onRetry }) {
  return (
    <div className="adm-page adm-gate" role="status">
      <FyproLogo height={32} />
      {title && <h1 className="fy-h3">{title}</h1>}
      <p>{children}</p>
      {onRetry && <button className="fy-btn fy-btn--blue" onClick={onRetry}>Try again</button>}
    </div>
  )
}

function Result({ toast }) {
  return <div className={`fy-note ${toast.type === 'success' ? 'fy-note--good' : 'fy-note--bad'} adm-gap`} role="status">{toast.message}</div>
}

function ChartBox({ title, children }) {
  return <div className="fy-card adm-box"><h3>{title}</h3>{children}</div>
}

// One log, failure, payment problem or report, with its buttons on the right.
function Item({ tag, title, text, note, time, more, children }) {
  return (
    <article className="fy-card adm-item">
      <div className="adm-item__row">
        {tag && <Tag tone={tag.tone}>{tag.label}</Tag>}
        <div className="adm-item__text">
          {title && <b>{title}</b>}
          {text && <p>{text}</p>}
          <small>{[note, timeAgo(time)].filter(Boolean).join(' · ')}</small>
        </div>
        <div className="adm-row">{children}</div>
      </div>
      {more}
    </article>
  )
}

function Pages({ page, pages, total, size, noun, onPage }) {
  return (
    <div className="adm-pages">
      <span>{pages > 1 ? `${(page - 1) * size + 1} to ${Math.min(page * size, total)} of ${plural(total, noun)}` : plural(total, noun)}</span>
      {pages > 1 && (
        <div className="adm-row">
          <button className="fy-btn fy-btn--line fy-btn--small" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className="fy-btn fy-btn--line fy-btn--small" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  )
}

const POLL_OVERVIEW = 30 * 1000   // overview / users tab
const POLL_VITALS   = 15 * 1000   // vitals tab
const POLL_FEED     = 10 * 1000   // live activity feed (failures) when overview active
const POLL_PAYMENTS = 60 * 1000   // payments tab
const POLL_LOGS     = 30 * 1000   // logs tab
const POLL_BG       = 60 * 1000   // any non-active or hidden tab

// ── Main component ────────────────────────────────────────────────────
function AdminHealth() {
  const { user, session, loading } = useUser()
  const [data, setData]           = useState(null)
  const [error, setError]         = useState(null)
  const [, setFetching]   = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [secondsAgo, setSecondsAgo]   = useState(null)
  const timerRef        = useRef(null)
  const secondsTimerRef = useRef(null)
  const authTimerRef    = useRef(null)
  const paymentTimerRef = useRef(null)
  const rtPollTimerRef  = useRef(null)
  const isFetchingRef   = useRef(false)

  const [vitals, setVitals]               = useState(null)
  const [vitalsLoading, setVitalsLoading] = useState(true)
  const vitalsTimerRef                    = useRef(null)

  const [failures, setFailures]               = useState(null)
  const [failuresLoading, setFailuresLoading] = useState(true)
  const failuresTimerRef                      = useRef(null)
  const [resolvingId, setResolvingId]         = useState(null)

  const [paymentIssues, setPaymentIssues]               = useState(null)
  const [paymentIssuesLoading, setPaymentIssuesLoading] = useState(true)
  const [resolvingIssueId, setResolvingIssueId]         = useState(null)

  const [systemLogs, setSystemLogs]               = useState(null)
  const [systemLogsLoading, setSystemLogsLoading] = useState(true)
  const [resolvingLogId, setResolvingLogId]       = useState(null)
  const [expandedLogIds, setExpandedLogIds]       = useState(new Set())
  const systemLogsTimerRef                        = useRef(null)
  const [sentryIssues, setSentryIssues]           = useState([])
  const [resolvingAllSentry, setResolvingAllSentry] = useState(false)
  const [sentryResolveError, setSentryResolveError] = useState(null)

  const [feedbackData, setFeedbackData]             = useState(null)
  const [feedbackLoading, setFeedbackLoading]       = useState(true)
  const [feedbackError, setFeedbackError]           = useState(null)
  const feedbackTimerRef                            = useRef(null)

  const [authAttempts, setAuthAttempts]       = useState(null)
  const [authAttemptsLoading, setAuthAttemptsLoading] = useState(true)

  const [vitalsError, setVitalsError]               = useState(null)
  const [failuresError, setFailuresError]           = useState(null)
  const [authAttemptsError, setAuthAttemptsError]   = useState(null)
  const [paymentIssuesError, setPaymentIssuesError] = useState(null)
  const [systemLogsError, setSystemLogsError]       = useState(null)
  const [initialLoading, setInitialLoading]         = useState(true)

  // Direct Supabase real-time metrics (bypass /api/admin for live fields)
  const [rtMetrics, setRtMetrics]               = useState(null)
  const [rtMetricsLoading, setRtMetricsLoading] = useState(true)
  const [, setRtMetricsError]     = useState(null)
  const isFetchingRtRef                         = useRef(false)

  // User table state
  const [search, setSearch]   = useState('')
  const [sortKey, setSortKey] = useState('signup_date')
  const [sortDir, setSortDir] = useState('desc')
  const [page, setPage]       = useState(0)
  const [actionState, setActionState] = useState({}) // { userId: 'pending' | 'banned' | 'deleted' | 'error' }
  const [userActionToast,  setUserActionToast]  = useState(null)  // { type: 'success'|'error', message }
  const userActionToastTimer                    = useRef(null)
  const [diagnoseModal,    setDiagnoseModal]    = useState(null)  // { email, loading, result, error }
  const [diagnoseBusy,     setDiagnoseBusy]     = useState({})
  const [manageId,         setManageId]         = useState(null)

  const [testAlertsBusy,   setTestAlertsBusy]   = useState(false)
  const [testAlertsResult, setTestAlertsResult] = useState(null)

  const [sentrySending,   setSentrySending]   = useState(false)
  const [sentryResult,    setSentryResult]    = useState(null) // null | 'ok' | 'fail'

  const [maintenanceMode,      setMaintenanceMode]      = useState(false)
  const [maintenanceLoading,   setMaintenanceLoading]   = useState(true)
  const [maintenanceBusy,      setMaintenanceBusy]      = useState(false)
  const [maintenanceMessage,   setMaintenanceMessage]   = useState('')
  const [maintenanceUpdatedAt, setMaintenanceUpdatedAt] = useState(null)
  const [maintenanceToast,     setMaintenanceToast]     = useState(null)
  const maintenanceToastTimer                           = useRef(null)


  const [confirmModal, setConfirmModal] = useState(null) // { title, body, onConfirm, danger }

  const [activeTab, setActiveTab] = useState('overview')

  const [reports, setReports]               = useState([])
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportFilter, setReportFilter]     = useState('open')
  const [expandedReport, setExpandedReport] = useState(null)



  const [dataTabData,    setDataTabData]    = useState(null)
  const [, setDataTabLoading] = useState(false)
  const [dataTabError,   setDataTabError]   = useState(null)
  const dataTabTimerRef                     = useRef(null)

  const [browserTable,   setBrowserTable]   = useState('users')
  const [browserSearch,  setBrowserSearch]  = useState('')
  const [browserPage,    setBrowserPage]    = useState(1)
  const [browserLimit,   setBrowserLimit]   = useState(20)
  const [browserSort,    setBrowserSort]    = useState('created_at')
  const [browserDir,     setBrowserDir]     = useState('desc')
  const [browserData,    setBrowserData]    = useState(null)
  const [browserLoading, setBrowserLoading] = useState(false)
  const [browserError,   setBrowserError]   = useState(null)
  const browserSearchTimerRef               = useRef(null)

  // isAdmin is determined by the server response (403 = not admin), not by comparing
  // against a client-side email value that would be visible in the JS bundle.
  const [isAdmin, setIsAdmin] = useState(null) // null = loading; server response sets true/false

  const [founderPhotoUrl,    setFounderPhotoUrl]    = useState(null)
  const [showPhotoModal,     setShowPhotoModal]      = useState(false)
  const [photoFile,          setPhotoFile]           = useState(null)
  const [photoUploading,     setPhotoUploading]      = useState(false)
  const [photoError,         setPhotoError]          = useState(null)
  const [photoSuccess,       setPhotoSuccess]        = useState(false)
  const photoSuccessTimerRef                         = useRef(null)
  const photoPreview = useMemo(() => (photoFile ? URL.createObjectURL(photoFile) : null), [photoFile])
  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview) }, [photoPreview])

  // Load founder photo from app_config
  useEffect(() => {
    supabase
      .from('app_config')
      .select('value')
      .eq('key', 'founder_photo')
      .single()
      .then(({ data }) => {
        if (data?.value) setFounderPhotoUrl(data.value)
      })
  }, [])

  // Cleanup success timer on unmount
  useEffect(() => {
    return () => clearTimeout(photoSuccessTimerRef.current)
  }, [])

  const loadData = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    if (isFetchingRef.current) return Promise.resolve()
    isFetchingRef.current = true
    setFetching(true)
    setError(null)
    return fetch('/api/admin?action=dashboard', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => {
        if (r.status === 403) { setIsAdmin(false); throw new Error('Forbidden') }
        setIsAdmin(true)
        return r.json()
      })
      .then(d => { if (d.error) throw new Error(d.error); setData(d); setLastUpdated(new Date()) })
      .catch(e => setError(e.message))
      .finally(() => { isFetchingRef.current = false; setFetching(false) })
  }, [session?.access_token])

  const loadVitals = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    return fetch('/api/admin?action=vitals', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => { if (d.error) throw new Error(d.error); setVitals(d); setVitalsError(null); setLastUpdated(new Date()) })
      .catch(e => setVitalsError(e.message || 'Failed to load'))
      .finally(() => setVitalsLoading(false))
  }, [session?.access_token])

  const loadFailures = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    return fetch('/api/admin?action=failures', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => { if (d.error) throw new Error(d.error); setFailures(d); setFailuresError(null); setLastUpdated(new Date()) })
      .catch(e => setFailuresError(e.message || 'Failed to load'))
      .finally(() => setFailuresLoading(false))
  }, [session?.access_token])

  const loadAuthAttempts = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    return fetch('/api/admin?action=auth-attempts', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => { if (d.error) throw new Error(d.error); setAuthAttempts(d); setAuthAttemptsError(null); setLastUpdated(new Date()) })
      .catch(e => setAuthAttemptsError(e.message || 'Failed to load'))
      .finally(() => setAuthAttemptsLoading(false))
  }, [session?.access_token])

  const loadPaymentIssues = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    return fetch('/api/admin?action=payment-issues', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => { if (d.error) throw new Error(d.error); setPaymentIssues(d.issues); setPaymentIssuesError(null); setLastUpdated(new Date()) })
      .catch(e => setPaymentIssuesError(e.message || 'Failed to load'))
      .finally(() => setPaymentIssuesLoading(false))
  }, [session?.access_token])

  const loadSystemLogs = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    return fetch('/api/admin?action=system_logs', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => { if (d.error) throw new Error(d.error); setSystemLogs(d.logs); setSentryIssues(d.sentry_issues || []); setSystemLogsError(null); setLastUpdated(new Date()) })
      .catch(e => setSystemLogsError(e.message || 'Failed to load'))
      .finally(() => setSystemLogsLoading(false))
  }, [session?.access_token])

  const loadFeedbackSummary = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    return fetch('/api/admin?action=feedback-summary', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => { if (d.error) throw new Error(d.error); setFeedbackData(d.rows); setFeedbackError(null); setLastUpdated(new Date()) })
      .catch(e => setFeedbackError(e.message || 'Failed to load'))
      .finally(() => setFeedbackLoading(false))
  }, [session?.access_token])

  const loadReports = useCallback(async () => {
    if (!session?.access_token) return
    setReportsLoading(true)
    try {
      const res = await fetch('/api/notify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: 'get-reports' }),
      })
      if (!res.ok) return
      const data = await res.json()
      setReports(data.reports || [])
    } catch (err) {
      console.error('[Health/loadReports]', err)
    } finally {
      setReportsLoading(false)
    }
  }, [session?.access_token])

  const loadDataTab = useCallback(() => {
    if (!session?.access_token) return
    setDataTabLoading(true)
    setDataTabError(null)
    return fetch('/api/admin?action=data-tab', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => {
        if (d.error) throw new Error(d.error)
        setDataTabData(d)
        setDataTabError(null)
      })
      .catch(e => setDataTabError(e.message || 'Failed to load'))
      .finally(() => setDataTabLoading(false))
  }, [session?.access_token])

  const loadTableBrowser = useCallback((table, search, page, limit, sort, dir) => {
    if (!session?.access_token) return
    setBrowserLoading(true)
    setBrowserError(null)
    const params = new URLSearchParams({
      action: 'data-browse',
      table,
      search: search || '',
      page:   String(page),
      limit:  String(limit),
      sort,
      dir,
    })
    return fetch(`/api/admin?${params}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => {
        if (d.error) throw new Error(d.error)
        setBrowserData(d)
        setBrowserError(null)
      })
      .catch(e => setBrowserError(e.message || 'Failed to load'))
      .finally(() => setBrowserLoading(false))
  }, [session?.access_token])

  // Examiner voices: the switch and what is left of the ElevenLabs allowance.
  const [voices, setVoices] = useState(null)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const token = session?.access_token
  const callVoices = useCallback((body) => {
    if (!token) return Promise.resolve()
    return fetch('/api/admin?action=voice', {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    })
      .then(r => r.json())
      .then(d => { if (d.error) throw new Error(d.error); setVoices(d) })
      .catch(err => setVoices(v => ({ ...v, error: err.message })))
  }, [token])
  useEffect(() => { if (isAdmin) callVoices() }, [isAdmin, callVoices])

  const loadMaintenanceMode = useCallback(() => {
    if (!session?.access_token) return Promise.resolve()
    return fetch('/api/admin?action=get-maintenance-mode', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(r => r.json())
      .then(d => {
        if (d.error) throw new Error(d.error)
        setMaintenanceMode(d.maintenance_mode)
        setMaintenanceMessage(d.maintenance_message || '')
        setMaintenanceUpdatedAt(d.updated_at)
      })
      .catch(() => {})
      .finally(() => setMaintenanceLoading(false))
  }, [session?.access_token])

  // fetchRtMetrics — 9 parallel direct Supabase queries for the 7 live metrics.
  // Preferred over /api/admin for these fields; falls back gracefully if RLS blocks
  // access (migration 0018 must be applied and admin seeded into admin_users).
  const fetchRtMetrics = useCallback(async () => {
    console.log('[fetchRtMetrics] called')
    console.log('[fetchRtMetrics] isFetchingRtRef:', isFetchingRtRef.current)
    if (!isAdmin) { console.log('[fetchRtMetrics] bailing — isAdmin falsy'); return }
    // Guard removed: reads are safe to overlap; last setRtMetrics wins.
    // The old isFetchingRtRef guard was causing all calls after the first to bail permanently
    // if the ref got stuck true (e.g. slow initial fetch + rapid realtime events).
    isFetchingRtRef.current = true
    try {
      const todayUTC      = new Date().toISOString().split('T')[0]   // 'YYYY-MM-DD'
      const todayStart    = `${todayUTC}T00:00:00Z`
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString()

      const [
        usageRes, activeRes, latencyRes, failCountRes, lastCallRes,
        revenueRes, signupsRes, payFeedRes, failFeedRes,
      ] = await Promise.allSettled([
        // Requests today — daily_usage.request_count for today's date
        supabase.from('daily_usage').select('request_count').eq('date', todayUTC).maybeSingle(),
        // Active sessions — rows in response_times in last 30 min
        supabase.from('response_times').select('id', { count: 'exact', head: true }).gt('created_at', thirtyMinsAgo),
        // API latency — avg of last 10 duration_ms values
        supabase.from('response_times').select('duration_ms').order('created_at', { ascending: false }).limit(10),
        // Failures today — count from generation_failures since midnight UTC
        supabase.from('generation_failures').select('id', { count: 'exact', head: true }).gte('created_at', todayStart),
        // Last API call — most recent created_at from response_times
        supabase.from('response_times').select('created_at').order('created_at', { ascending: false }).limit(1).maybeSingle(),
        // Revenue today — sum of successful payment amounts since midnight UTC
        supabase.from('payments').select('amount_kobo').eq('status', 'success').gte('created_at', todayStart),
        // Live feed: recent signups
        supabase.from('users').select('id, email, created_at').order('created_at', { ascending: false }).limit(7),
        // Live feed: recent successful payments
        supabase.from('payments').select('user_id, created_at, amount_kobo, tier').eq('status', 'success').order('created_at', { ascending: false }).limit(7),
        // Live feed: recent generation failures
        supabase.from('generation_failures').select('created_at, feature, error_message').order('created_at', { ascending: false }).limit(7),
      ])

      console.log('[fetchRtMetrics] requests today raw:', usageRes)
      console.log('[fetchRtMetrics] latency raw:', latencyRes)

      const requestsToday = (usageRes.status === 'fulfilled' && !usageRes.value.error)
        ? (usageRes.value.data?.request_count ?? 0) : null

      const activeSessions = (activeRes.status === 'fulfilled' && !activeRes.value.error)
        ? (activeRes.value.count ?? 0) : null

      let avgLatencyMs = null
      if (latencyRes.status === 'fulfilled' && !latencyRes.value.error && latencyRes.value.data?.length) {
        const rows = latencyRes.value.data
        avgLatencyMs = rows.reduce((s, r) => s + (r.duration_ms || 0), 0) / rows.length
      }

      const failuresToday = (failCountRes.status === 'fulfilled' && !failCountRes.value.error)
        ? (failCountRes.value.count ?? 0) : null

      const lastCallAt = (lastCallRes.status === 'fulfilled' && !lastCallRes.value.error)
        ? (lastCallRes.value.data?.created_at ?? null) : null

      let revenueTodayNgn = null
      if (revenueRes.status === 'fulfilled' && !revenueRes.value.error && revenueRes.value.data) {
        revenueTodayNgn = revenueRes.value.data.reduce((s, p) => s + (p.amount_kobo || 0), 0) / 100
      }

      // Batch-fetch emails for payment user_ids so the feed shows email prefixes
      let paymentEmailMap = {}
      if (payFeedRes.status === 'fulfilled' && !payFeedRes.value.error && payFeedRes.value.data?.length) {
        const uids = [...new Set(payFeedRes.value.data.map(p => p.user_id).filter(Boolean))]
        if (uids.length > 0) {
          try {
            const { data: userRows } = await supabase.from('users').select('id, email').in('id', uids)
            if (userRows) userRows.forEach(u => { paymentEmailMap[u.id] = u.email })
          } catch { /* the feed still works without the email */ }
        }
      }

      const feedEvents = []
      if (signupsRes.status === 'fulfilled' && !signupsRes.value.error && signupsRes.value.data) {
        signupsRes.value.data.forEach(u => feedEvents.push({
          type: 'signup', label: 'New signup',
          user_prefix: u.email ? u.email.split('@')[0] : u.id.slice(0, 8),
          time: u.created_at,
        }))
      }
      if (payFeedRes.status === 'fulfilled' && !payFeedRes.value.error && payFeedRes.value.data) {
        payFeedRes.value.data.forEach(p => {
          const email = paymentEmailMap[p.user_id]
          feedEvents.push({
            type: 'payment',
            label: p.tier || 'payment',
            amount: Math.round((p.amount_kobo || 0) / 100),
            user_prefix: email ? email.split('@')[0] : (p.user_id || '').slice(0, 8),
            time: p.created_at,
          })
        })
      }
      if (failFeedRes.status === 'fulfilled' && !failFeedRes.value.error && failFeedRes.value.data) {
        failFeedRes.value.data.forEach(f => feedEvents.push({
          type: 'failure',
          label: (f.feature || 'unknown').replace(/_/g, ' '),
          user_prefix: '', time: f.created_at,
        }))
      }
      feedEvents.sort((a, b) => new Date(b.time) - new Date(a.time))

      console.log('[fetchRtMetrics] setting metrics:', { requestsToday, avgLatencyMs, activeSessions })
      setRtMetrics({
        requests_today:    requestsToday,
        active_sessions:   activeSessions,
        avg_latency_ms:    avgLatencyMs,
        failures_today:    failuresToday,
        last_call_at:      lastCallAt,
        revenue_today_ngn: revenueTodayNgn,
        live_feed:         feedEvents.slice(0, 20),
      })
      setRtMetricsError(null)
    } catch (err) {
      setRtMetricsError(err.message || 'Real-time metrics unavailable')
    } finally {
      isFetchingRtRef.current = false
      setRtMetricsLoading(false)
    }
  }, [isAdmin])

  // Fire all 9 loaders simultaneously; owns the refreshing flag and lastUpdated stamp.
  const handleRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.allSettled([
      loadData(),
      loadVitals(),
      loadFailures(),
      loadAuthAttempts(),
      loadPaymentIssues(),
      loadSystemLogs(),
      loadFeedbackSummary(),
      loadMaintenanceMode(),
      fetchRtMetrics(),
      loadDataTab(),
    ])
    setLastUpdated(new Date())
    setRefreshing(false)
  }, [loadData, loadVitals, loadFailures, loadAuthAttempts, loadPaymentIssues, loadSystemLogs, loadFeedbackSummary, loadMaintenanceMode, fetchRtMetrics, loadDataTab])

  // Initial parallel fetch — all 9 widgets at once; one failure never blocks the rest
  // Guard uses === false (not !isAdmin) so the null loading state still triggers the fetch
  // that establishes isAdmin. Once isAdmin is true, polling effects take over.
  useEffect(() => {
    if (isAdmin === false || !session) return
    setInitialLoading(true)
    Promise.allSettled([
      loadData(),
      loadVitals(),
      loadFailures(),
      loadAuthAttempts(),
      loadPaymentIssues(),
      loadSystemLogs(),
      loadFeedbackSummary(),
      loadMaintenanceMode(),
      fetchRtMetrics(),
      loadDataTab(),
    ]).finally(() => setInitialLoading(false))
  }, [isAdmin, session, loadData, loadVitals, loadFailures, loadAuthAttempts, loadPaymentIssues, loadSystemLogs, loadFeedbackSummary, loadMaintenanceMode, fetchRtMetrics, loadDataTab])

  // Polling — each loader uses a tab-specific rate.
  // Callbacks are no-ops when document is hidden; the visibilitychange handler
  // (below) fires an immediate refresh when the tab becomes visible again.
  useEffect(() => {
    if (!isAdmin || !session) return
    const ms = (activeTab === 'overview' || activeTab === 'users') ? POLL_OVERVIEW : POLL_BG
    timerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadData()
    }, ms)
    return () => clearInterval(timerRef.current)
  }, [isAdmin, session, loadData, activeTab])

  useEffect(() => {
    if (!isAdmin || !session) return
    const ms = activeTab === 'vitals' ? POLL_VITALS : POLL_BG
    vitalsTimerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadVitals()
    }, ms)
    return () => clearInterval(vitalsTimerRef.current)
  }, [isAdmin, session, loadVitals, activeTab])

  // Live feed runs at POLL_FEED (10s) when overview is active so new events appear quickly
  useEffect(() => {
    if (!isAdmin || !session) return
    const ms = activeTab === 'overview' ? POLL_FEED : activeTab === 'logs' ? POLL_LOGS : POLL_BG
    failuresTimerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadFailures()
    }, ms)
    return () => clearInterval(failuresTimerRef.current)
  }, [isAdmin, session, loadFailures, activeTab])

  useEffect(() => {
    if (!isAdmin || !session) return
    const ms = activeTab === 'vitals' ? POLL_VITALS : POLL_BG
    authTimerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadAuthAttempts()
    }, ms)
    return () => clearInterval(authTimerRef.current)
  }, [isAdmin, session, loadAuthAttempts, activeTab])

  useEffect(() => {
    if (!isAdmin || !session) return
    const ms = activeTab === 'payments' ? POLL_PAYMENTS : POLL_BG
    paymentTimerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadPaymentIssues()
    }, ms)
    return () => clearInterval(paymentTimerRef.current)
  }, [isAdmin, session, loadPaymentIssues, activeTab])

  useEffect(() => {
    if (!isAdmin || !session) return
    const ms = activeTab === 'logs' ? POLL_LOGS : POLL_BG
    systemLogsTimerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadSystemLogs()
    }, ms)
    return () => clearInterval(systemLogsTimerRef.current)
  }, [isAdmin, session, loadSystemLogs, activeTab])

  useEffect(() => {
    if (!isAdmin || !session) return
    feedbackTimerRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadFeedbackSummary()
    }, POLL_PAYMENTS)
    return () => clearInterval(feedbackTimerRef.current)
  }, [isAdmin, session, loadFeedbackSummary])

  useEffect(() => {
    if (!isAdmin || !session) return
    loadReports()
    if (activeTab !== 'reports') return
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      loadReports()
    }, 30_000)
    return () => clearInterval(id)
  }, [isAdmin, session, loadReports, activeTab])

  useEffect(() => {
    if (!isAdmin || !session) return
    dataTabTimerRef.current = setInterval(() => {
      if (activeTab === 'data' && document.visibilityState === 'visible') loadDataTab()
    }, 60 * 1000)
    return () => clearInterval(dataTabTimerRef.current)
  }, [isAdmin, session, loadDataTab])

  // Table browser — loads whenever browser state changes (debounced for search)
  useEffect(() => {
    if (activeTab !== 'data' || !isAdmin || !session?.access_token) return
    if (browserSearchTimerRef.current) clearTimeout(browserSearchTimerRef.current)
    browserSearchTimerRef.current = setTimeout(() => {
      loadTableBrowser(browserTable, browserSearch, browserPage, browserLimit, browserSort, browserDir)
    }, 300)
    return () => clearTimeout(browserSearchTimerRef.current)
  }, [activeTab, isAdmin, session, browserTable, browserSearch, browserPage, browserLimit, browserSort, browserDir, loadTableBrowser])

  // Guaranteed 15s fallback for daily_usage-derived metrics (requests today,
  // API spend today, active sessions). Fires even when Realtime misses RPC updates.
  // Uses the stable ref so this effect never needs to re-run on fetchRtMetrics changes.
  useEffect(() => {
    if (!isAdmin || !session) return
    rtPollTimerRef.current = setInterval(() => {
      console.log('[poll] interval firing, isAdmin:', isAdmin)
      if (document.visibilityState !== 'visible') return
      fetchRtRef.current()
    }, POLL_VITALS)
    return () => clearInterval(rtPollTimerRef.current)
  }, [isAdmin, session])

  // Log once on actual mount (not on every re-render)
  useEffect(() => { console.log('Health component mounted') }, [])

  // Stable refs so the Realtime subscription never needs to tear down when
  // these callbacks are recreated (e.g. when session object reference changes).
  const loadVitalsRef   = useRef(loadVitals)
  const loadFailuresRef = useRef(loadFailures)
  const loadDataRef     = useRef(loadData)
  const fetchRtRef      = useRef(fetchRtMetrics)
  // useLayoutEffect (no deps) runs synchronously after every render — refs are
  // always current before any pending useEffect fires.
  useLayoutEffect(() => {
    loadVitalsRef.current   = loadVitals
    loadFailuresRef.current = loadFailures
    loadDataRef.current     = loadData
    fetchRtRef.current      = fetchRtMetrics
  })

  // Realtime subscriptions — each table change triggers both the API loader (for complex
  // aggregates) and fetchRtMetrics (for the 7 direct-query live metrics).
  // Deps: isAdmin (subscription only makes sense once admin is confirmed) and
  // session?.access_token (a stable string — rotates only when the JWT expires,
  // not on every session object re-creation from onAuthStateChange).
  useEffect(() => {
    console.log('useEffect running', { isAdmin })
    if (!isAdmin || !session?.access_token) {
      console.log('[admin-realtime] skipped — isAdmin:', isAdmin, 'session:', !!session)
      return
    }
    // Inject the current JWT so Realtime authenticates as the admin user, not anon.
    // Required because supabase.auth.stopAutoRefresh() prevents the automatic token push.
    supabase.realtime.setAuth(session.access_token)
    console.log('Realtime subscribing...')
    const channel = supabase
      .channel('admin-realtime-v1')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'response_times' }, () => {
        if (document.visibilityState === 'visible') { loadVitalsRef.current(); fetchRtRef.current() }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_usage' }, () => {
        console.log('[realtime] daily_usage change received')
        if (document.visibilityState === 'visible') { loadVitalsRef.current(); fetchRtRef.current() }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'generation_failures' }, () => {
        if (document.visibilityState === 'visible') { loadFailuresRef.current(); loadVitalsRef.current(); fetchRtRef.current() }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => {
        if (document.visibilityState === 'visible') { loadDataRef.current(); fetchRtRef.current() }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'users' }, () => {
        if (document.visibilityState === 'visible') fetchRtRef.current()
      })
      .on('broadcast', { event: 'usage_updated' }, () => {
        if (document.visibilityState === 'visible') fetchRtRef.current()
      })
      .subscribe((status) => {
        console.log('Realtime status:', status)
      })
    return () => { supabase.removeChannel(channel) }
  }, [isAdmin, session?.access_token])

  // "X seconds ago" counter
  useEffect(() => {
    if (!lastUpdated) return
    setSecondsAgo(0)
    clearInterval(secondsTimerRef.current)
    secondsTimerRef.current = setInterval(() => {
      setSecondsAgo(Math.floor((Date.now() - lastUpdated.getTime()) / 1000))
    }, 1000)
    return () => clearInterval(secondsTimerRef.current)
  }, [lastUpdated])

  // Refresh immediately on OS focus AND when browser tab becomes visible
  useEffect(() => {
    const onFocus = () => handleRefresh()
    const onVisible = () => { if (document.visibilityState === 'visible') handleRefresh() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [handleRefresh])

  // Live activity events — prefers direct Supabase data; falls back to API events
  const liveEvents = useMemo(() => {
    if (rtMetrics?.live_feed?.length > 0) return rtMetrics.live_feed
    const evts = []
    if (data?.recent_events) evts.push(...data.recent_events)
    if (failures?.rows) {
      failures.rows
        .filter(r => !r.resolved)
        .slice(0, 5)
        .forEach(r => evts.push({
          type: 'failure',
          label: (r.feature || 'unknown').replace(/_/g, ' '),
          user_prefix: '',
          time: r.created_at,
        }))
    }
    return evts.sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 20)
  }, [rtMetrics, data, failures])

  // Filtered + sorted user rows
  const filteredUsers = useMemo(() => {
    if (!data?.users) return []
    let rows = data.users
    if (search.trim()) {
      const q = search.toLowerCase()
      rows = rows.filter(u => u.email.toLowerCase().includes(q))
    }
    return [...rows].sort((a, b) => {
      let av = a[sortKey] ?? '', bv = b[sortKey] ?? ''
      if (av < bv) return sortDir === 'asc' ? -1 : 1
      if (av > bv) return sortDir === 'asc' ?  1 : -1
      return 0
    })
  }, [data, search, sortKey, sortDir])

  // Merged vitals: direct Supabase data preferred, API response as fallback.
  // Enables the Vitals tab to display as soon as either source resolves.
  const displayVitals = useMemo(() => {
    if (!vitals && !rtMetrics) return null
    return {
      avg_response_ms: rtMetrics?.avg_latency_ms  ?? vitals?.avg_response_ms  ?? null,
      last_call_at:    rtMetrics?.last_call_at     ?? vitals?.last_call_at     ?? null,
      failures_today:  rtMetrics?.failures_today   ?? vitals?.failures_today   ?? 0,
      requests_today:  rtMetrics?.requests_today   ?? vitals?.requests_today   ?? 0,
      active_sessions: rtMetrics?.active_sessions  ?? vitals?.active_sessions  ?? 0,
    }
  }, [vitals, rtMetrics])

  const totalPages = Math.ceil(filteredUsers.length / PAGE_SIZE)
  const pageRows   = filteredUsers.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  function handleSort(key) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('desc') }
    setPage(0)
  }

  async function handleTestAlerts() {
    if (testAlertsBusy || !session?.access_token) return
    setTestAlertsBusy(true)
    setTestAlertsResult(null)
    try {
      const res  = await fetch('/api/admin?action=test-all-alerts', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const data = await res.json()
      setTestAlertsResult(data)
    } catch (err) {
      setTestAlertsResult({ all_ok: false, error: err.message, results: [] })
    } finally {
      setTestAlertsBusy(false)
    }
  }

  async function handleSentryTest() {
    if (sentrySending) return
    setSentrySending(true)
    setSentryResult(null)
    try {
      const Sentry = await import('../../lib/sentry')
      Sentry.captureException(new Error('Manual Sentry test from admin'))
      setSentryResult('ok')
    } catch {
      setSentryResult('fail')
    } finally {
      setSentrySending(false)
      setTimeout(() => setSentryResult(null), 4000)
    }
  }

  async function handleDeleteUser(userId, email) {
    askConfirm(
      'Delete this account?',
      'Delete for good',
      `${email} and all their work will be deleted. This cannot be undone.`,
      async () => {
        setActionState(s => ({ ...s, [userId]: 'pending' }))
        try {
          const res = await fetch('/api/admin?action=delete-user', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ userId }),
          })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error)
          setData(prev => prev ? { ...prev, users: prev.users.filter(u => u.id !== userId) } : prev)
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          showUserToast('success', `${email} was deleted.`)
        } catch (err) {
          setActionState(s => ({ ...s, [userId]: 'error' }))
          showUserToast('error', `The account was not deleted. ${err.message}`)
        }
      },
      true
    )
  }

  async function handleBanUser(userId, email) {
    askConfirm(
      'Ban this student?',
      'Ban them',
      `${email} will not be able to sign in until you let them back in.`,
      async () => {
        setActionState(s => ({ ...s, [userId]: 'pending' }))
        try {
          const res = await fetch('/api/admin?action=ban-user', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ userId }),
          })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error)
          setActionState(s => ({ ...s, [userId]: 'banned' }))
          setData(prev => ({
            ...prev,
            users: prev.users.map(u => u.id === userId ? { ...u, status: 'banned' } : u),
          }))
          showUserToast('success', `${email} was banned.`)
        } catch (err) {
          setActionState(s => ({ ...s, [userId]: 'error' }))
          showUserToast('error', `They were not banned. ${err.message}`)
        }
      },
      true
    )
  }

  async function handleUnbanUser(userId, email) {
    askConfirm(
      'Let them back in?',
      'Let them in',
      `${email} will be able to sign in again straight away.`,
      async () => {
        setActionState(s => ({ ...s, [userId]: 'pending' }))
        try {
          const res = await fetch('/api/admin?action=unban-user', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ userId }),
          })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error)
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          setData(prev => prev ? { ...prev, users: prev.users.map(u => u.id === userId ? { ...u, status: u.project_count > 0 ? 'inactive' : 'never_used' } : u) } : prev)
          showUserToast('success', `${email} can sign in again.`)
          loadData()
        } catch (err) {
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          showUserToast('error', `They were not let back in. ${err.message}`)
        }
      }
    )
  }

  function showUserToast(type, message) {
    clearTimeout(userActionToastTimer.current)
    setUserActionToast({ type, message })
    userActionToastTimer.current = setTimeout(() => setUserActionToast(null), 4000)
  }

  function askConfirm(title, button, body, onConfirm, danger = false) {
    setConfirmModal({ title, button, body, onConfirm, danger })
  }

  async function handleResetRunCounts(userId, email) {
    askConfirm(
      'Give back their free tries?',
      'Give them back',
      `Every feature will count from zero again for ${email}.`,
      async () => {
        setActionState(s => ({ ...s, [userId]: 'pending' }))
        try {
          const res  = await fetch('/api/admin?action=reset-run-counts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ userId }),
          })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error)
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          showUserToast('success', `${email} has their free tries back.`)
        } catch (err) {
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          showUserToast('error', `Nothing was changed. ${err.message}`)
        }
      }
    )
  }

  async function handleResetUsage(userId, email) {
    askConfirm(
      'Clear their limits?',
      'Clear limits',
      `${email} will be able to use everything again without waiting.`,
      async () => {
        setActionState(s => ({ ...s, [userId]: 'pending' }))
        try {
          const res  = await fetch('/api/admin?action=reset-usage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ userId }),
          })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error)
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          showUserToast('success', `Limits cleared for ${email}.`)
        } catch (err) {
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          showUserToast('error', `Nothing was changed. ${err.message}`)
        }
      }
    )
  }

  async function handleGrantPlan(userId, email, plan) {
    const label = plan === 'student' ? 'Student Plan' : plan === 'express' ? 'Express Defence' : 'Defence Plan'
    askConfirm(
      `Give the ${label}?`,
      'Give it',
      `${email} will get paid access without paying.`,
      async () => {
        setActionState(s => ({ ...s, [userId]: 'pending' }))
        try {
          const res  = await fetch('/api/admin?action=grant-entitlement', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ userId, plan }),
          })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error)
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          setData(prev => prev ? { ...prev, users: prev.users.map(u => u.id === userId ? { ...u, plan: plan === 'defense' ? 'Defense' : plan === 'express' ? 'Express' : 'Student' } : u) } : prev)
          showUserToast('success', `${email} now has the ${label}.`)
          loadData()
        } catch (err) {
          setActionState(s => { const n = { ...s }; delete n[userId]; return n })
          showUserToast('error', `The plan was not given. ${err.message}`)
        }
      }
    )
  }

  async function handleDiagnose(userId, email) {
    setDiagnoseBusy(s => ({ ...s, [userId]: true }))
    setDiagnoseModal({ email, userId, loading: true, result: null, error: null })
    try {
      const res  = await fetch('/api/admin?action=diagnose-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ userId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setDiagnoseModal({ email, userId, loading: false, result: json, error: null })
    } catch (err) {
      setDiagnoseModal({ email, userId, loading: false, result: null, error: err.message })
    } finally {
      setDiagnoseBusy(s => ({ ...s, [userId]: false }))
    }
  }

  async function handleResolvePaymentIssue(id) {
    setResolvingIssueId(id)
    try {
      const res = await fetch('/api/admin?action=resolve-payment-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ id }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setPaymentIssues(prev => (prev || []).filter(issue => issue.id !== id))
    } catch (err) {
      console.error('[admin] resolve payment issue failed:', err.message)
    } finally {
      setResolvingIssueId(null)
    }
  }

  async function handleResolveLog(id) {
    setResolvingLogId(id)
    setSystemLogs(prev => (prev || []).filter(log => log.id !== id))
    try {
      const res = await fetch('/api/admin?action=resolve_log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ id }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
    } catch (err) {
      console.error('[admin] resolve log failed:', err.message)
      loadSystemLogs()
    } finally {
      setResolvingLogId(null)
    }
  }

  async function handleResolveAllSentryIssues() {
    if (sentryIssues.length === 0) return
    setResolvingAllSentry(true)
    setSentryResolveError(null)
    const ids = sentryIssues.map(i => i.id)
    setSentryIssues([])
    try {
      const res = await fetch('/api/admin?action=resolve-sentry-issues', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body:    JSON.stringify({ ids }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || `Sentry API returned ${res.status}`)
    } catch (err) {
      console.error('[admin] resolve sentry issues failed:', err.message)
      setSentryResolveError(err.message)
      loadSystemLogs()
    } finally {
      setResolvingAllSentry(false)
    }
  }

  function toggleLogExpanded(id) {
    setExpandedLogIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleResolveFailure(id) {
    setResolvingId(id)
    try {
      const res = await fetch('/api/admin?action=resolve-failure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ id }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setFailures(prev => ({
        ...prev,
        rows: prev.rows.map(r => r.id === id ? { ...r, resolved: true } : r),
      }))
    } catch (err) {
      showUserToast('error', `That was not marked as sorted. ${err.message}`)
    } finally {
      setResolvingId(null)
    }
  }

  // ── Maintenance mode handlers ───────────────────────────────────
  async function handleToggleMaintenance() {
    const next = !maintenanceMode
    if (maintenanceBusy) return
    if (next) {
      askConfirm(
        'Close the site?',
        'Close the site',
        'Every student will be locked out straight away until you open it again.',
        () => _doToggleMaintenance(next),
        true
      )
      return
    }
    _doToggleMaintenance(next)
  }

  async function _doToggleMaintenance(next) {
    setMaintenanceBusy(true)
    clearTimeout(maintenanceToastTimer.current)
    try {
      const res  = await fetch('/api/admin?action=set-maintenance-mode', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body:    JSON.stringify({ enabled: next, message: maintenanceMessage }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setMaintenanceMode(next)
      setMaintenanceUpdatedAt(new Date().toISOString())
      setMaintenanceToast({ type: 'success', message: next ? 'The site is closed.' : 'The site is open again.' })
    } catch (err) {
      setMaintenanceToast({ type: 'error', message: err.message })
    } finally {
      setMaintenanceBusy(false)
      maintenanceToastTimer.current = setTimeout(() => setMaintenanceToast(null), 4000)
    }
  }

  async function handleSaveMaintenanceMessage() {
    if (maintenanceBusy) return
    setMaintenanceBusy(true)
    clearTimeout(maintenanceToastTimer.current)
    try {
      const res  = await fetch('/api/admin?action=set-maintenance-mode', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body:    JSON.stringify({ enabled: maintenanceMode, message: maintenanceMessage }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setMaintenanceUpdatedAt(new Date().toISOString())
      setMaintenanceToast({ type: 'success', message: 'Message saved.' })
    } catch (err) {
      setMaintenanceToast({ type: 'error', message: err.message })
    } finally {
      setMaintenanceBusy(false)
      maintenanceToastTimer.current = setTimeout(() => setMaintenanceToast(null), 4000)
    }
  }

  // ── Before the page can show ─────────────────────────────────────
  if (loading) return <Gate>Loading</Gate>
  if (isAdmin === null && error) return <Gate title="The dashboard did not load" onRetry={handleRefresh}>{error}</Gate>
  if (isAdmin === null) return <Gate>Checking your access</Gate>
  if (!isAdmin) return <Gate title="Admin only">This page is only for the owner of FYPro.</Gate>
  if (initialLoading && !data) return <Gate>Loading the dashboard</Gate>
  if (error && !data) return <Gate title="The dashboard did not load" onRetry={handleRefresh}>{error}</Gate>
  if (!data) return null

  const { overview, revenue_chart, signups_chart, feature_usage, funnel, never_converted,
          daily_spend, cache_hit_rate, top_active_users, failed_payments_today, signups_yesterday,
          revenue_today_ngn, paying_users_today, ngn_per_usd } = data
  // Direct Supabase revenue preferred; falls back to API aggregate
  const displayRevenueTodayNgn = rtMetrics?.revenue_today_ngn ?? revenue_today_ngn
  const openReportCount = reports.filter(r => r.status === 'open').length

  async function updateReportStatus(reportId, status) {
    if (!session?.access_token) return
    setReports(prev => prev.map(r => r.id === reportId ? { ...r, status } : r))
    try {
      const res = await fetch('/api/notify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: 'update-report-status', report_id: reportId, status }),
      })
      if (!res.ok) loadReports()
    } catch {
      loadReports()
    }
  }

  const health = aiHealth(displayVitals)
  const unreadLogs = (systemLogs?.length ?? 0) + (sentryIssues?.length ?? 0)

  const TAB_ITEMS = [
    { id: 'overview', label: 'Overview' },
    { id: 'visits',   label: 'Visits' },
    { id: 'users',    label: 'Students' },
    { id: 'payments', label: 'Payments' },
    { id: 'helpers',  label: 'Helpers' },
    { id: 'mail',     label: 'Email' },
    { id: 'tests',    label: 'Test accounts' },
    { id: 'vitals',   label: 'Health', count: health?.level ?? 0, bad: true },
    { id: 'logs',     label: 'Logs', count: unreadLogs },
    { id: 'reports',  label: 'Reports', count: openReportCount },
    { id: 'data',     label: 'Data' },
  ]

  function switchTab(id) {
    setActiveTab(id)
    // Immediately fetch the newly-active tab's data instead of waiting for next poll tick
    if (id === 'overview' || id === 'users') loadData()
    else if (id === 'vitals') { loadVitals(); loadAuthAttempts() }
    else if (id === 'payments') { loadPaymentIssues(); loadFeedbackSummary() }
    else if (id === 'logs') { loadSystemLogs(); loadFailures() }
    else if (id === 'reports') loadReports()
    else if (id === 'data') loadDataTab()
  }

  const userInitials = (user?.email || 'AD').slice(0, 2).toUpperCase()

  async function handlePhotoUpload() {
    if (!photoFile || !session?.access_token) return
    setPhotoUploading(true)
    setPhotoError(null)

    try {
      // 1. Get signed upload URL from server
      const urlRes = await fetch('/api/admin?action=get-founder-photo-upload-url', {
        method:  'POST',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!urlRes.ok) {
        const e = await urlRes.json().catch(() => ({}))
        throw new Error(e.error || `HTTP ${urlRes.status}`)
      }
      const { path, token: uploadToken } = await urlRes.json()

      // 2. Upload file directly to Supabase Storage
      const { error: uploadErr } = await supabase.storage
        .from('admin-assets')
        .uploadToSignedUrl(path, uploadToken, photoFile, { contentType: photoFile.type })
      if (uploadErr) throw uploadErr

      // 3. Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('admin-assets')
        .getPublicUrl('founder/profile.jpg')

      // Cache-bust URL to prevent stale images on browser update
      const bustUrl = `${publicUrl}?v=${Date.now()}`

      // 4. Persist URL
      const saveRes = await fetch('/api/admin?action=update-founder-photo', {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          Authorization:   `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ url: bustUrl }),
      })
      if (!saveRes.ok) {
        const e = await saveRes.json().catch(() => ({}))
        throw new Error(e.error || `HTTP ${saveRes.status}`)
      }

      // 5. Update local state
      setFounderPhotoUrl(bustUrl)
      setPhotoSuccess(true)
      setPhotoFile(null)
      photoSuccessTimerRef.current = setTimeout(() => {
        setPhotoSuccess(false)
        setShowPhotoModal(false)
      }, 1500)
    } catch (err) {
      console.error('[admin/photo-upload]', err.message)
      setPhotoError(err.message || 'Upload failed')
    } finally {
      setPhotoUploading(false)
    }
  }
  const tabTitle = TAB_ITEMS.find(t => t.id === activeTab)?.label
  const shownReports = reports.filter(r => reportFilter === 'all' || r.status === reportFilter)
  const openFailures = (failures?.rows || []).filter(r => !r.resolved)
  const charts = dataTabData?.charts
  const kpis = dataTabData?.kpis
  const managed = manageId ? data.users.find(u => u.id === manageId) : null
  const manage = (run) => { setManageId(null); run(managed.id, managed.email) }

  const revenueToday = (
    <Stat label="Revenue today" value={displayRevenueTodayNgn != null ? naira(displayRevenueTodayNgn) : 'Not known'} sub={plural(paying_users_today, 'payment')} />
  )
  const failedPayments = (
    <Stat label="Failed payments today" value={failed_payments_today ?? 0} tone={failed_payments_today > 0 ? 'bad' : 'good'} />
  )
  const revenueTrend = (
    <div className="fy-card adm-box">
      <h3>Revenue by day, last 30 days</h3>
      <Trend data={revenue_chart} field="amount" name="Revenue" money empty="No revenue yet" />
    </div>
  )

  return (
    <div className="adm-page">
      <header className="adm-head">
        <div className="adm-wrap">
          <div className="adm-head__row">
            <Link to="/dashboard" className="adm-head__logo" aria-label="Back to FYPro"><FyproLogo height={28} /></Link>
            <Tag>Admin</Tag>
            {secondsAgo !== null && (
              <span className="adm-head__time">
                {secondsAgo < 5 ? 'Updated just now' : secondsAgo < 60 ? `Updated ${secondsAgo}s ago` : `Updated ${Math.floor(secondsAgo / 60)}m ago`}
              </span>
            )}
            <button className="fy-btn fy-btn--line fy-btn--small" onClick={handleRefresh} disabled={refreshing}>{refreshing ? 'Refreshing' : 'Refresh'}</button>
            <button
              className="adm-photo" aria-label="Change the founder photo"
              onClick={() => { setShowPhotoModal(true); setPhotoFile(null); setPhotoError(null); setPhotoSuccess(false) }}
            >
              {founderPhotoUrl ? <img src={founderPhotoUrl} alt="" /> : userInitials}
            </button>
          </div>
          <nav className="adm-tabs" aria-label="Admin sections">
            {TAB_ITEMS.map(t => (
              <button key={t.id} onClick={() => switchTab(t.id)} aria-current={activeTab === t.id ? 'page' : undefined}>
                {t.label}
                {t.count > 0 && <span className={`adm-count${t.bad ? ' adm-count--bad' : ''}`}>{t.count}</span>}
              </button>
            ))}
          </nav>
          <div className="adm-tabselect">
            <select className="fy-input" aria-label="Admin section" value={activeTab} onChange={e => switchTab(e.target.value)}>
              {TAB_ITEMS.map(t => <option key={t.id} value={t.id}>{t.label}{t.count > 0 ? ` (${t.count})` : ''}</option>)}
            </select>
          </div>
        </div>
      </header>

      <main className="adm-wrap adm-main">
        <h1 className="fy-h2">{tabTitle}</h1>

        {/* ═══════════ VISITS ═══════════ */}
        {activeTab === 'visits' && <Visits token={session?.access_token} />}

        {/* ═══════════ HELPERS ═══════════ */}
        {activeTab === 'helpers' && <Helpers token={session?.access_token} />}

        {/* ═══════════ EMAIL ═══════════ */}
        {activeTab === 'mail' && <Mail token={session?.access_token} />}
        {activeTab === 'tests' && <TestAccounts token={session?.access_token} />}

        {/* ═══════════ OVERVIEW ═══════════ */}
        {activeTab === 'overview' && (
          <>
            <Section title="So far">
              <div className="adm-stats">
                <Stat label="Students" value={(overview?.total_users || 0).toLocaleString()} sub={`${overview?.signups_today || 0} joined today`} />
                <Stat label="Paying students" value={(overview?.total_paid || 0).toLocaleString()} sub={`${overview?.conversion_rate || 0}% of all students`} />
                <Stat label="Revenue" value={naira(overview?.total_revenue_ngn)} sub={overview?.total_users > 0 ? `${naira(Math.round((overview.total_revenue_ngn || 0) / overview.total_users))} for each student` : undefined} />
                <Stat label="Used the Defence Simulator" value={(funnel?.find(f => f.step === 'defense_simulator')?.count || 0).toLocaleString()} />
              </div>
            </Section>

            <Section title="Today">
              <div className="adm-stats">
                <Stat label="Sign-ups today" value={overview?.signups_today ?? 0} sub={`${signups_yesterday ?? 0} yesterday`} />
                {revenueToday}
                {failedPayments}
                <SpendStat spend={daily_spend} />
              </div>
            </Section>

            <Section title="What is happening">
              <div className="adm-two adm-two--wide">
                <div className="fy-card adm-box">
                  <h3>Sign-ups by day, last 14 days</h3>
                  <Trend data={signups_chart?.slice(-14)} name="Sign-ups" bars height={280} empty="No sign-ups yet" />
                </div>
                <div className="fy-card adm-box">
                  <h3>Latest activity</h3>
                  <LiveFeed events={liveEvents} />
                </div>
              </div>
              <div className="adm-gap">{revenueTrend}</div>
            </Section>

            <Section title="How students use it">
              <div className="adm-two">
                <div className="fy-card adm-box">
                  <h3>Most used features</h3>
                  <Bars rows={feature_usage?.slice(0, 8).map(f => ({ name: featureName(f.feature), value: f.count }))} />
                </div>
                <div className="fy-card adm-box">
                  <h3>How far students get</h3>
                  <Bars rows={funnel?.map((f, i) => {
                    const first = funnel[0]?.count || 0
                    const before = i > 0 ? funnel[i - 1].count : 0
                    const lost = before > 0 ? Math.round(((before - f.count) / before) * 100) : 0
                    return {
                      name: featureName(f.step), value: f.count,
                      text: `${f.count.toLocaleString()} (${first > 0 ? Math.round((f.count / first) * 100) : 0}%)`,
                      note: lost > 0 ? `${lost}% fewer than the step before` : null,
                    }
                  })} />
                </div>
              </div>
            </Section>

            <Section title="Running costs">
              <div className="adm-stats">
                <Stat label="Answers reused, not paid for again" value={cache_hit_rate?.hit_rate_pct != null ? `${Number(cache_hit_rate.hit_rate_pct).toFixed(1)}%` : 'Not known'} sub={cache_hit_rate?.answers_total != null ? `${cache_hit_rate.hits_total} of ${plural(cache_hit_rate.answers_total, 'AI answer')} today` : undefined} />
                {ngn_per_usd && <Stat label="Exchange rate used" value={`${naira(ngn_per_usd)} to $1`} />}
              </div>
            </Section>

            <Section title="Controls">
              <div className="adm-two">
                <div className="fy-card adm-box">
                  <h3>Maintenance mode</h3>
                  <div className="adm-row">
                    <Tag tone={maintenanceLoading ? null : maintenanceMode ? 'warn' : 'good'}>{maintenanceLoading ? 'Checking' : maintenanceMode ? 'Site is closed' : 'Site is open'}</Tag>
                    {maintenanceUpdatedAt && <span className="fy-small fy-muted">Changed {timeAgo(maintenanceUpdatedAt).toLowerCase()}</span>}
                  </div>
                  <div className="fy-field adm-gap">
                    <label htmlFor="adm-message">Message students see while it is closed</label>
                    <div className="adm-row">
                      <input id="adm-message" className="fy-input" value={maintenanceMessage} onChange={e => setMaintenanceMessage(e.target.value)} />
                      <button className="fy-btn fy-btn--line" onClick={handleSaveMaintenanceMessage} disabled={maintenanceBusy}>Save message</button>
                    </div>
                  </div>
                  <button className={`fy-btn ${maintenanceMode ? 'fy-btn--blue' : 'fy-btn--line'} adm-gap`} onClick={handleToggleMaintenance} disabled={maintenanceBusy || maintenanceLoading}>
                    {maintenanceMode ? 'Open the site again' : 'Close the site'}
                  </button>
                  {maintenanceToast && <Result toast={maintenanceToast} />}
                </div>
                <div className="fy-card adm-box">
                  <h3>Examiner voices</h3>
                  <div className="adm-row">
                    <Tag tone={voices?.enabled === undefined ? null : voices.enabled ? 'good' : 'warn'}>{voices?.enabled === undefined ? 'Checking' : voices.enabled ? 'ElevenLabs is on' : 'Browser voice only'}</Tag>
                  </div>
                  <p className="fy-muted adm-gap">{voices?.error ?? voices?.usage ?? 'Reading the usage'}</p>
                  <button
                    className={`fy-btn ${voices?.enabled === false ? 'fy-btn--blue' : 'fy-btn--line'} adm-gap`}
                    disabled={voiceBusy || voices?.enabled === undefined}
                    onClick={() => { setVoiceBusy(true); callVoices({ enabled: !voices.enabled }).finally(() => setVoiceBusy(false)) }}
                  >
                    {voices?.enabled === false ? 'Turn ElevenLabs back on' : 'Turn ElevenLabs off'}
                  </button>
                </div>
                <div className="fy-card adm-box">
                  <h3>Test the alerts</h3>
                  <p className="fy-muted">Sends one of every Telegram alert, marked as a test, or one test error to Sentry.</p>
                  <div className="adm-row adm-gap">
                    <button className="fy-btn fy-btn--line" onClick={handleTestAlerts} disabled={testAlertsBusy}>{testAlertsBusy ? 'Sending' : 'Test Telegram alerts'}</button>
                    <button className="fy-btn fy-btn--line" onClick={handleSentryTest} disabled={sentrySending}>{sentrySending ? 'Sending' : 'Test Sentry'}</button>
                  </div>
                  {sentryResult && <Result toast={sentryResult === 'ok' ? { type: 'success', message: 'Test error sent to Sentry.' } : { type: 'error', message: 'The test error was not sent.' }} />}
                  {testAlertsResult && (
                    <div className={`fy-note ${testAlertsResult.all_ok ? 'fy-note--good' : 'fy-note--bad'} adm-gap`} role="status">
                      {testAlertsResult.error ? `The alerts were not sent. ${testAlertsResult.error}`
                        : testAlertsResult.all_ok ? `All ${testAlertsResult.sent} alerts sent.`
                        : `${plural(testAlertsResult.failures, 'alert')} failed: ${(testAlertsResult.results || []).filter(r => !r.ok).map(r => words(r.key)).join(', ')}`}
                    </div>
                  )}
                </div>
              </div>
            </Section>
          </>
        )}

        {/* ═══════════ STUDENTS ═══════════ */}
        {activeTab === 'users' && (
          <>
            {userActionToast && <Result toast={userActionToast} />}
            <Section title="Everyone">
              <div className="adm-row">
                <input type="search" className="fy-input" aria-label="Search students by email" value={search} onChange={e => { setSearch(e.target.value); setPage(0) }} placeholder="Search by email" />
              </div>
              <div className="adm-gap">
                {filteredUsers.length === 0 ? <Empty>{data.users.length === 0 ? 'No students yet' : 'Nobody matches that search'}</Empty> : (
                  <Table head={(
                    <>
                      {USER_COLUMNS.map(([key, label]) => <SortHead key={key} active={sortKey === key} dir={sortDir} onSort={() => handleSort(key)}>{label}</SortHead>)}
                      <th><span className="sr-only">Actions</span></th>
                    </>
                  )}>
                    {pageRows.map(u => (
                      <tr key={u.id}>
                        <td className="is-main">{u.email}{u.test && <> <Tag>Test</Tag></>}</td>
                        <td><Tag tone={u.plan === 'Free' ? null : 'blue'}>{u.plan === 'Defense' ? 'Defence' : u.plan}</Tag></td>
                        <td><Tag tone={STATUS[u.status]?.tone}>{STATUS[u.status]?.label || 'Never used'}</Tag></td>
                        <td>{fmtDate(u.signup_date)}</td>
                        <td>{fmtDate(u.last_active)}</td>
                        <td className="is-action">
                          <button className="fy-btn fy-btn--line fy-btn--small" aria-label={`Manage ${u.email}`} disabled={actionState[u.id] === 'pending' || diagnoseBusy[u.id]} onClick={() => setManageId(u.id)}>
                            {actionState[u.id] === 'pending' ? 'Working' : 'Manage'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </div>
              {filteredUsers.length > 0 && (
                <Pages page={page + 1} pages={totalPages} total={filteredUsers.length} size={PAGE_SIZE} noun="student" onPage={p => setPage(p - 1)} />
              )}
            </Section>

            {top_active_users?.length > 0 && (
              <Section title="Most active">
                <Table head={['Email', 'Times used', 'Uses most'].map(h => <th key={h}>{h}</th>)}>
                  {top_active_users.map((u, i) => (
                    <tr key={u.email || i}>
                      <td className="is-main">{u.email}</td>
                      <td>{u.total_runs}</td>
                      <td>{u.top_feature ? featureName(u.top_feature) : 'Nothing yet'}</td>
                    </tr>
                  ))}
                </Table>
              </Section>
            )}

            {never_converted && (
              <Section title={`Started but never paid (${never_converted.length})`} note="On the free plan, joined 3 or more days ago, with at least one project.">
                {never_converted.length === 0 ? <Empty>Nobody yet</Empty> : (
                  <Table head={['Email', 'Joined', 'Last active', 'Features used'].map(h => <th key={h}>{h}</th>)}>
                    {never_converted.map(u => (
                      <tr key={u.id}>
                        <td className="is-main">{u.email}</td>
                        <td>{fmtDate(u.signup_date)}</td>
                        <td>{fmtDate(u.last_active)}</td>
                        <td>{u.steps_completed}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Section>
            )}
          </>
        )}

        {/* ═══════════ PAYMENTS ═══════════ */}
        {activeTab === 'payments' && (
          <>
            <Section title="Revenue">
              <div className="adm-stats">
                <Stat label="Revenue so far" value={naira(overview?.total_revenue_ngn)} sub={plural(overview?.total_paid, 'paying student')} />
                {revenueToday}
                {failedPayments}
                <SpendStat spend={daily_spend} />
              </div>
              <div className="adm-gap">{revenueTrend}</div>
            </Section>

            <Section title="Payment problems">
              {paymentIssuesLoading ? <Waiting />
                : paymentIssuesError ? <Failed what="Payment problems" error={paymentIssuesError} onRetry={loadPaymentIssues} />
                : !paymentIssues?.length ? <Empty>No payment problems reported</Empty>
                : (
                  <div className="adm-list">
                    {paymentIssues.map(issue => (
                      <Item key={issue.id} title={issue.user_email} text={issue.description || issue.transaction_ref} time={issue.created_at}>
                        <button className="fy-btn fy-btn--line fy-btn--small" disabled={resolvingIssueId === issue.id} onClick={() => handleResolvePaymentIssue(issue.id)}>Mark as sorted</button>
                      </Item>
                    ))}
                  </div>
                )}
            </Section>

            <FeatureFeedbackWidget data={feedbackData} loading={feedbackLoading} error={feedbackError} onRetry={loadFeedbackSummary} />
          </>
        )}

        {/* ═══════════ HEALTH ═══════════ */}
        {activeTab === 'vitals' && (
          <>
            <Section title="The AI right now">
              {(vitalsLoading && rtMetricsLoading) ? <Waiting />
                : vitalsError && !displayVitals ? <Failed what="Health" error={vitalsError} onRetry={loadVitals} />
                : displayVitals ? (() => {
                  const avgMs    = displayVitals.avg_response_ms
                  const failed   = displayVitals.failures_today ?? 0
                  const requests = displayVitals.requests_today ?? 0
                  const status   = health || (requests > 0 ? QUIET : { label: 'No data yet' })
                  return (
                    <div className="adm-stats adm-stats--three">
                      <Stat label="Overall" value={status.label} tone={status.tone || 'none'} />
                      <Stat label="Average answer time" value={avgMs !== null ? `${(avgMs / 1000).toFixed(1)} s` : 'Not known'} tone={avgMs === null ? 'none' : avgMs <= 3000 ? 'good' : avgMs <= 8000 ? 'warn' : 'bad'} />
                      <Stat label="Failed today" value={failed} tone={failed === 0 ? 'good' : failed < 6 ? 'warn' : 'bad'} />
                      <Stat label="Requests today" value={requests.toLocaleString()} />
                      <Stat label="Last request" value={displayVitals.last_call_at ? timeAgo(displayVitals.last_call_at) : 'None today'} />
                      <Stat label="Active in the last 30 minutes" value={displayVitals.active_sessions ?? 0} />
                    </div>
                  )
                })() : null}
            </Section>

            <Section title="Sign-in attempts">
              {authAttemptsLoading ? <Waiting />
                : authAttemptsError ? <Failed what="Sign-in attempts" error={authAttemptsError} onRetry={loadAuthAttempts} />
                : !authAttempts?.attempts?.length ? <Empty>No recent attempts</Empty>
                : (
                  <Table head={['Email', 'Type', 'Result', 'IP address', 'When'].map(h => <th key={h}>{h}</th>)}>
                    {authAttempts.attempts.slice(0, 50).map((a, i) => (
                      <tr key={a.id || i}>
                        <td className="is-main">{a.email}</td>
                        <td>{words(a.action)}</td>
                        <td><Tag tone={a.success ? 'good' : 'bad'}>{a.success ? 'Worked' : 'Failed'}</Tag></td>
                        <td>{a.ip || 'Not known'}</td>
                        <td>{timeAgo(a.created_at)}</td>
                      </tr>
                    ))}
                  </Table>
                )}
            </Section>
          </>
        )}

        {/* ═══════════ LOGS ═══════════ */}
        {activeTab === 'logs' && (
          <>
            <Section title="System logs">
              {systemLogsLoading ? <Waiting rows={4} />
                : systemLogsError ? <Failed what="System logs" error={systemLogsError} onRetry={loadSystemLogs} />
                : !systemLogs?.length ? <Empty>No system logs</Empty>
                : (
                  <div className="adm-list">
                    {systemLogs.map(log => {
                      const isExpanded = expandedLogIds.has(log.id)
                      return (
                        <Item
                          key={log.id} tag={LEVELS[log.severity] || LEVELS.info} text={log.plain_message} time={log.created_at}
                          more={isExpanded && log.raw_detail && <pre className="adm-code">{JSON.stringify(log.raw_detail, null, 2)}</pre>}
                        >
                          {log.raw_detail && <button className="fy-btn fy-btn--quiet fy-btn--small" aria-expanded={isExpanded} onClick={() => toggleLogExpanded(log.id)}>{isExpanded ? 'Hide details' : 'Details'}</button>}
                          <button className="fy-btn fy-btn--line fy-btn--small" disabled={resolvingLogId === log.id} onClick={() => handleResolveLog(log.id)}>Mark as sorted</button>
                        </Item>
                      )
                    })}
                  </div>
                )}
            </Section>

            {sentryResolveError && <div className="fy-note fy-note--bad adm-gap" role="alert">The Sentry errors were not marked as sorted. {sentryResolveError}</div>}
            {!systemLogsLoading && sentryIssues.length > 0 && (
              <Section
                title={`Sentry errors (${sentryIssues.length})`}
                action={<button className="fy-btn fy-btn--line fy-btn--small" onClick={handleResolveAllSentryIssues} disabled={resolvingAllSentry}>Mark all as sorted</button>}
              >
                <div className="adm-list">
                  {sentryIssues.map(issue => (
                    <Item key={issue.id} tag={LEVELS[issue.level] || LEVELS.info} text={issue.title} time={issue.last_seen} note={plural(issue.count, 'time')}>
                      <a href={issue.permalink} target="_blank" rel="noreferrer" className="fy-btn fy-btn--line fy-btn--small">Open in Sentry</a>
                    </Item>
                  ))}
                </div>
              </Section>
            )}

            <Section title="AI failures">
              {failuresLoading ? <Waiting />
                : failuresError ? <Failed what="AI failures" error={failuresError} onRetry={loadFailures} />
                : openFailures.length === 0 ? <Empty>No AI failures to look at</Empty>
                : (
                  <div className="adm-list">
                    {openFailures.map(r => (
                      <Item key={r.id} title={featureName(r.feature)} text={r.error_message || 'Unknown error'} time={r.created_at}>
                        <button className="fy-btn fy-btn--line fy-btn--small" disabled={resolvingId === r.id} onClick={() => handleResolveFailure(r.id)}>Mark as sorted</button>
                      </Item>
                    ))}
                  </div>
                )}
            </Section>
          </>
        )}

        {/* ═══════════ REPORTS ═══════════ */}
        {activeTab === 'reports' && (
          <Section title="Problems students sent in">
            <div className="fy-choices" role="radiogroup" aria-label="Which reports to show">
              {REPORT_FILTERS.map(([id, label]) => (
                <label key={id} className="fy-choice">
                  <input type="radio" name="adm-reports" checked={reportFilter === id} onChange={() => setReportFilter(id)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div className="adm-gap">
              {reportsLoading && reports.length === 0 ? <Waiting />
                : shownReports.length === 0 ? <Empty>{reportFilter === 'open' ? 'No open reports' : 'No reports here'}</Empty>
                : (
                  <div className="adm-list">
                    {shownReports.map(r => {
                      const isExpanded = expandedReport === r.id
                      const long = (r.description || '').length > 140
                      return (
                        <Item
                          key={r.id} tag={REPORT_STATUS[r.status]} title={r.email || 'No email'} time={r.created_at}
                          text={`${(r.description || '').slice(0, 140)}${long ? '…' : ''}`}
                          note={[r.type === 'error' ? 'Error' : 'General', r.context?.step_name || r.context?.url].filter(Boolean).join(', ')}
                          more={isExpanded && (
                            <div className="adm-more">
                              <p>{r.description}</p>
                              <pre className="adm-code">{JSON.stringify(r.context, null, 2)}</pre>
                            </div>
                          )}
                        >
                          <button className="fy-btn fy-btn--quiet fy-btn--small" aria-expanded={isExpanded} onClick={() => setExpandedReport(isExpanded ? null : r.id)}>{isExpanded ? 'Hide details' : 'Details'}</button>
                          {r.status === 'open' && <button className="fy-btn fy-btn--line fy-btn--small" onClick={() => updateReportStatus(r.id, 'acknowledged')}>Mark as seen</button>}
                          {r.status !== 'resolved' && <button className="fy-btn fy-btn--line fy-btn--small" onClick={() => updateReportStatus(r.id, 'resolved')}>Mark as sorted</button>}
                        </Item>
                      )
                    })}
                  </div>
                )}
            </div>
          </Section>
        )}

        {/* ═══════════ DATA ═══════════ */}
        {activeTab === 'data' && (
          <>
            <Section title="Main numbers">
              {dataTabError && <Failed what="The numbers" error={dataTabError} onRetry={loadDataTab} />}
              {!dataTabData && !dataTabError && <Waiting />}
              {kpis && (
                <div className="adm-stats">
                  <Stat label="Students" value={kpis.total_users ?? 'Not known'} sub={`${kpis.users_today ?? 0} joined today`} />
                  <Stat label="Revenue" value={naira(kpis.revenue_ngn)} sub={`${naira(kpis.revenue_today_ngn)} today`} />
                  <Stat label="Defence sessions" value={kpis.defense_sessions ?? 'Not known'} sub={`Average score ${Number(kpis.avg_score ?? 0).toFixed(1)} out of 10`} />
                  <Stat label="Certificates" value={kpis.certificates ?? 'Not known'} sub={`${Number(kpis.pass_rate ?? 0).toFixed(1)}% pass`} />
                </div>
              )}
            </Section>

            {charts && (
              <Section title="Charts">
                <div className="adm-two">
                  <ChartBox title="Sign-ups, last 7 days"><Trend data={charts.users_by_day} name="Sign-ups" /></ChartBox>
                  <ChartBox title="Certificates, last 30 days"><Trend data={charts.certs_by_day} name="Certificates" /></ChartBox>
                  <ChartBox title="Revenue by plan"><Bars rows={charts.payments_by_tier?.map(t => ({ name: tierName(t.name), value: t.value, text: naira(t.value) }))} /></ChartBox>
                  <ChartBox title="Projects by status">
                    <Bars rows={charts.projects_by_status?.map(s => ({ name: words(s.name), value: s.value }))} />
                    {charts.projects_by_mode?.length > 0 && <p className="fy-small fy-muted adm-gap">{charts.projects_by_mode.map(m => `${words(m.name)}: ${m.value}`).join(', ')}</p>}
                  </ChartBox>
                  <ChartBox title="Defence scores, 7 and above gets a certificate"><Trend data={charts.defense_score_histogram?.map(d => ({ day: String(d.bucket), count: d.count }))} name="Sessions" bars /></ChartBox>
                  <ChartBox title="AI failures by feature"><Bars tone="bad" rows={charts.failures_by_feature?.map(f => ({ name: featureName(f.name), value: f.value }))} /></ChartBox>
                  <ChartBox title="Achievements (removed)"><Bars rows={charts.achievements_by_key?.map(a => ({ name: words(a.name), value: a.value }))} /></ChartBox>
                  <ChartBox title="Referrals (removed), last 30 days"><Trend data={charts.referrals_by_day} name="Referrals" /></ChartBox>
                </div>
              </Section>
            )}

            <Section title="Look inside a table">
              <div className="adm-row">
                <select className="fy-input" aria-label="Table" value={browserTable} onChange={e => { setBrowserTable(e.target.value); setBrowserPage(1); setBrowserSearch('') }}>
                  {BROWSER_TABLES.map(t => (
                    <option key={t} value={t}>{t}{dataTabData?.table_counts?.[t] != null ? ` (${dataTabData.table_counts[t]})` : ''}</option>
                  ))}
                </select>
                <input type="search" className="fy-input" aria-label="Search rows" value={browserSearch} onChange={e => { setBrowserSearch(e.target.value); setBrowserPage(1) }} placeholder="Search rows" />
                <select className="fy-input" aria-label="Rows on a page" value={browserLimit} onChange={e => { setBrowserLimit(Number(e.target.value)); setBrowserPage(1) }}>
                  {[10, 20, 50, 100].map(n => <option key={n} value={n}>{n} rows</option>)}
                </select>
              </div>
              <div className="adm-gap" aria-busy={browserLoading}>
                {browserError && <Failed what="The table" error={browserError} onRetry={() => loadTableBrowser(browserTable, browserSearch, browserPage, browserLimit, browserSort, browserDir)} />}
                {!browserData && !browserError && <Waiting />}
                {browserData && !browserError && (browserData.rows.length === 0 ? <Empty>No rows found</Empty> : (
                  <>
                    <Table head={(browserData.columns || []).map(col => (
                      <SortHead
                        key={col} active={browserSort === col} dir={browserDir}
                        onSort={() => { setBrowserSort(col); setBrowserDir(browserSort === col && browserDir === 'desc' ? 'asc' : 'desc'); setBrowserPage(1) }}
                      >{col}</SortHead>
                    ))}>
                      {browserData.rows.map((row, ri) => (
                        <tr key={row.id || ri}>
                          {(browserData.columns || Object.keys(row)).map(col => {
                            const cell = cellText(row[col])
                            return <td key={col} title={cell.full} className={cell.text.length > 30 ? 'is-wide' : undefined}>{cell.text}</td>
                          })}
                        </tr>
                      ))}
                    </Table>
                    <Pages page={browserPage} pages={Math.ceil((browserData.total || 0) / browserLimit) || 1} total={browserData.total || 0} size={browserLimit} noun="row" onPage={setBrowserPage} />
                  </>
                ))}
              </div>
            </Section>
          </>
        )}
      </main>

      {/* ── Everything you can do to one account ── */}
      {managed && (
        <Dialog title="Manage this student" onClose={() => setManageId(null)}>
          <p>{managed.email}</p>
          <div className="adm-actions">
            <button className="fy-btn fy-btn--line" onClick={() => manage((id, email) => handleGrantPlan(id, email, 'student'))}>Give the Student Plan</button>
            <button className="fy-btn fy-btn--line" onClick={() => manage((id, email) => handleGrantPlan(id, email, 'defense'))}>Give the Defence Plan</button>
            <button className="fy-btn fy-btn--line" onClick={() => manage(handleResetUsage)}>Clear their hourly and daily limits</button>
            <button className="fy-btn fy-btn--line" onClick={() => manage(handleResetRunCounts)}>Give back their free tries</button>
            <button className="fy-btn fy-btn--line" onClick={() => manage(handleDiagnose)}>Check why they are stuck</button>
            {managed.status === 'banned'
              ? <button className="fy-btn fy-btn--line" onClick={() => manage(handleUnbanUser)}>Let them back in</button>
              : <button className="fy-btn fy-btn--line adm-remove" onClick={() => manage(handleBanUser)}>Ban them</button>}
            <button className="fy-btn fy-btn--line adm-remove" onClick={() => manage(handleDeleteUser)}>Delete the account</button>
            <button className="fy-btn fy-btn--quiet" onClick={() => setManageId(null)}>Close</button>
          </div>
        </Dialog>
      )}

      {confirmModal && (
        <Dialog title={confirmModal.title} onClose={() => setConfirmModal(null)}>
          <p>{confirmModal.body}</p>
          <div className="fy-dialog__row">
            <button className="fy-btn fy-btn--line" onClick={() => setConfirmModal(null)}>Cancel</button>
            <button className={`fy-btn ${confirmModal.danger ? 'fy-btn--danger' : 'fy-btn--blue'}`} onClick={() => { confirmModal.onConfirm(); setConfirmModal(null) }}>{confirmModal.button}</button>
          </div>
        </Dialog>
      )}

      {diagnoseModal && (
        <Dialog title="Why they are stuck" onClose={() => setDiagnoseModal(null)}>
          <p>{diagnoseModal.email}</p>
          <div className="adm-gap">
            {diagnoseModal.loading ? <Waiting label="Checking" />
              : diagnoseModal.error ? <div className="fy-note fy-note--bad" role="alert">The check did not work. {diagnoseModal.error}</div>
              : diagnoseModal.result ? <DiagnoseResult result={diagnoseModal.result} />
              : null}
          </div>
          <div className="fy-dialog__row"><button className="fy-btn fy-btn--line" onClick={() => setDiagnoseModal(null)}>Close</button></div>
        </Dialog>
      )}

      {showPhotoModal && (
        <Dialog title="Change the founder photo" onClose={() => setShowPhotoModal(false)}>
          <p>This is the photo on the About page.</p>
          {(photoPreview || founderPhotoUrl) && <img src={photoPreview || founderPhotoUrl} alt="How it will look" className="adm-dialog-photo" />}
          <label className="adm-file">
            <input
              type="file"
              accept="image/*"
              onChange={e => {
                const f = e.target.files?.[0]
                if (!f) return
                if (f.size > 2 * 1024 * 1024) { setPhotoError('Pick a picture under 2 MB.'); return }
                setPhotoError(null)
                setPhotoFile(f)
              }}
            />
            {photoFile ? photoFile.name : 'Choose a picture, up to 2 MB'}
          </label>
          {photoError && <div className="fy-note fy-note--bad adm-gap" role="alert">{photoError}</div>}
          {photoSuccess && <div className="fy-note fy-note--good adm-gap" role="status">Photo changed.</div>}
          <div className="fy-dialog__row">
            <button className="fy-btn fy-btn--line" onClick={() => setShowPhotoModal(false)}>Cancel</button>
            <button className="fy-btn fy-btn--blue" onClick={handlePhotoUpload} disabled={!photoFile || photoUploading}>{photoUploading ? 'Uploading' : 'Use this photo'}</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

const Admin = memo(AdminHealth)

export default function ProtectedAdmin() {
  return <SecondStep><Admin /></SecondStep>
}
