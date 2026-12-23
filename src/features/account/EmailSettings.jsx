import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useUser } from '../../hooks/useUser'
import { showToast } from '../../components/Toast'

const EMAILS = [
  ['welcome_enabled',          'Welcome email',     'One email when you join, to help you start.'],
  ['defense_nudge_enabled',    'Defence Simulator', 'One email three days after you join.'],
  ['urgency_reminder_enabled', 'Project reminder',  'One email seven days after you join.'],
]
const DEFAULTS = { welcome_enabled: true, defense_nudge_enabled: true, urgency_reminder_enabled: true, unsubscribed_all: false }

export default function EmailSettings() {
  const { user } = useUser()
  const [prefs, setPrefs] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!user?.id) return
    let gone = false
    supabase
      .from('email_preferences')
      .select(Object.keys(DEFAULTS).join(', '))
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (gone) return
        setFailed(!!error)
        if (!error) setPrefs({ ...DEFAULTS, ...data })
      })
    return () => { gone = true }
  }, [user?.id, attempt])

  async function change(field) {
    const before = prefs
    const next = { ...prefs, [field]: !prefs[field] }
    setPrefs(next)
    setSaving(true)
    const { error } = await supabase
      .from('email_preferences')
      .upsert({ user_id: user.id, ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    setSaving(false)
    if (error) { setPrefs(before); showToast('That did not save. Please try again.', 'error') } else showToast('Saved')
  }

  if (failed) {
    return (
      <div className="fy-note fy-note--bad fy-error">
        <p>Your email settings did not load.</p>
        <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setAttempt(a => a + 1)}>Try again</button>
      </div>
    )
  }
  if (!prefs) return <p className="fy-muted">Loading…</p>

  const off = prefs.unsubscribed_all
  return (
    <div className="ac-switches">
      {EMAILS.map(([field, title, text]) => (
        <label key={field} className="ac-switch">
          <span><b>{title}</b>{text}</span>
          <input type="checkbox" role="switch" checked={prefs[field] && !off} disabled={off || saving} onChange={() => change(field)} />
        </label>
      ))}
      <label className="ac-switch">
        <span><b>Stop all of these</b>You still get receipts and password emails.</span>
        <input type="checkbox" role="switch" checked={off} disabled={saving} onChange={() => change('unsubscribed_all')} />
      </label>
    </div>
  )
}
