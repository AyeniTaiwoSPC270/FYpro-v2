import { useState } from 'react'
import { supabase } from '../lib/supabase'
import Dialog from './Dialog'

export default function ReportButton({
  type = 'general',
  context = {},
  label = 'Report a problem',
  initialOpen = false,
  onClose,
}) {
  const [open, setOpen]               = useState(initialOpen ?? false)
  const [description, setDescription] = useState('')
  const [status, setStatus]           = useState('idle') // idle | submitting | success | error
  const [errorMsg, setErrorMsg]       = useState('')

  async function handleSubmit() {
    if (!description.trim()) return
    setStatus('submitting')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Not signed in')

      const res = await fetch('/api/notify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action: 'submit-report',
          type,
          description: description.trim(),
          context: { url: window.location.pathname, ...context },
        }),
      })

      if (res.status === 429) throw new Error("You've submitted too many reports today. Please try again tomorrow.")
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to submit report')
      }

      setStatus('success')
    } catch (err) {
      setErrorMsg(err.message || 'That did not send. Please try again.')
      setStatus('error')
    }
  }

  function handleClose() {
    setOpen(false)
    onClose?.()
    setTimeout(() => {
      setDescription('')
      setStatus('idle')
      setErrorMsg('')
    }, 300)
  }

  return (
    <>
      {label && <button type="button" className="fy-link" onClick={() => setOpen(true)}>{label}</button>}
      {open && (status === 'success' ? (
        <Dialog title="Thank you, we have it" onClose={handleClose}>
          <p>We read every report and will look into this one.</p>
          <div className="fy-dialog__row"><button type="button" className="fy-btn fy-btn--blue" onClick={handleClose}>Done</button></div>
        </Dialog>
      ) : (
        <Dialog title="Report a problem" onClose={handleClose}>
          <div className="fy-field" style={{ marginTop: 16 }}>
            <label htmlFor="report-text">What happened?</label>
            <textarea id="report-text" className="fy-input" rows={5} value={description} onChange={e => setDescription(e.target.value.slice(0, 1000))} />
          </div>
          {status === 'error' && <p className="fy-note fy-note--bad" role="alert">{errorMsg}</p>}
          <div className="fy-dialog__row">
            <button type="button" className="fy-btn fy-btn--line" onClick={handleClose} disabled={status === 'submitting'}>Cancel</button>
            <button type="button" className="fy-btn fy-btn--blue" onClick={handleSubmit} disabled={!description.trim() || status === 'submitting'}>{status === 'submitting' ? 'Sending…' : 'Send'}</button>
          </div>
        </Dialog>
      ))}
    </>
  )
}
