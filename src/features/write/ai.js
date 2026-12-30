// The editor's calls to our server. It holds the prompts, checks the plan and counts runs.
import { supabase } from '../../lib/supabase'
import { setTraceId } from '../../lib/sentry'
import { trackEvent } from '../../lib/analytics'
import { noteRunsUsed } from '../../hooks/useRunLimit'
import { warnOnLeave } from '../../lib/leaveWarning'

const RUN_KEYS = { review: 'chapter_check', draft: 'chapter_draft', fix: 'comment_fix', slides: 'project_slides', corrections: 'supervisor_corrections' }
const WAIT_MS = 65000

const post = warnOnLeave(async (url, body) => {
  if (!navigator.onLine) throw new Error('You are offline. Your writing is safe. Try this again when you are back online.')
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Please log in again, then try once more. Your writing is safe.')

  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT_MS),
    })
  } catch {
    throw new Error('That took too long or your connection dropped. Please try again.')
  }
  const traceId = res.headers.get('X-Trace-Id')
  if (traceId) setTraceId(traceId)
  const out = await res.json().catch(() => ({}))
  if (body.mode) noteRunsUsed(RUN_KEYS[body.mode], out.runsUsed)
  if (!res.ok) throw Object.assign(new Error(out.error || 'That did not work. Please try again.'), { status: res.status })
  return out
})

// Both return the server's answer, or throw an Error whose message can be shown as it is.
export const askWorkspace = body => post('/api/ai?action=workspace', body).catch(err => {
  trackEvent('tool_failed', { tool: RUN_KEYS[body.mode], reason: err.status ? String(err.status) : 'connection' })
  throw err
})
export const findSources = q => post('/api/research?action=cite', { q })
