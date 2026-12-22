// The editor's two AI tools. The server holds the prompts, checks the plan and counts runs.
import { supabase } from '../../lib/supabase'
import { setTraceId } from '../../lib/sentry'
import { noteRunsUsed } from '../../hooks/useRunLimit'

const RUN_KEYS = { review: 'chapter_check', draft: 'chapter_draft' }
const WAIT_MS = 65000

/** @returns the server's answer. Throws an Error whose message can be shown as it is. */
export async function askWorkspace(body) {
  if (!navigator.onLine) throw new Error('You are offline. Your writing is safe. Try this again when you are back online.')
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Please log in again, then try once more. Your writing is safe.')

  let res
  try {
    res = await fetch('/api/ai?action=workspace', {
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
  noteRunsUsed(RUN_KEYS[body.mode], out.runsUsed)
  if (!res.ok) throw new Error(out.error || 'That did not work. Please try again.')
  return out
}
