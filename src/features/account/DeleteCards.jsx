import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useProjectState } from '../../hooks/useProjectState'
import { supabase } from '../../lib/supabase'
import { resetUser } from '../../lib/analytics'
import { showToast } from '../../components/Toast'
import Dialog from '../../components/Dialog'

const ASK = {
  projects: { title: 'Delete all your projects?', text: 'Every project, result and past defence is removed. Your account and plan stay. You cannot undo this.', yes: 'Delete projects' },
  account:  { title: 'Delete your account?', text: 'Your account, projects, certificates and plan are removed. A plan you paid for does not come back if you sign up again. You cannot undo this.', yes: 'Delete account' },
}

export default function DeleteCards() {
  const navigate = useNavigate()
  const { clearState, clearProjectData } = useApp()
  const { resetProject } = useProjectState()
  const [asking, setAsking] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const close = useCallback(() => { if (!busy) { setAsking(null); setError(null) } }, [busy])

  async function deleteProjects() {
    await resetProject()
    clearProjectData()
    showToast('Projects deleted')
    navigate('/dashboard')
  }

  async function deleteAccount() {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/admin?action=self-delete', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` } })
    if (!res.ok) throw new Error(`self-delete ${res.status}`)
    // The account is gone, so a failed sign-out call must not leave its data on this device.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    resetUser()
    clearState()
    navigate('/')
  }

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      await (asking === 'account' ? deleteAccount() : deleteProjects())
    } catch (err) {
      console.error('[settings] delete failed:', err)
      setError(asking === 'account' ? 'Your account was not deleted. Check your connection and try again.' : 'Your projects may not all be deleted. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="ac-row">
        <p><b>Delete all projects</b>Start clean but keep your account.</p>
        <button type="button" className="fy-btn fy-btn--line" onClick={() => setAsking('projects')}>Delete projects</button>
      </div>
      <div className="ac-row">
        <p><b>Delete account</b>Remove your account and everything in it.</p>
        <button type="button" className="fy-btn fy-btn--danger" onClick={() => setAsking('account')}>Delete account</button>
      </div>
      {asking && (
        <Dialog title={ASK[asking].title} onClose={close}>
          <p>{ASK[asking].text}</p>
          {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
          <div className="fy-dialog__row">
            <button type="button" className="fy-btn fy-btn--line" onClick={close} disabled={busy}>Cancel</button>
            <button type="button" className="fy-btn fy-btn--danger" onClick={confirm} disabled={busy}>{busy ? 'Deleting…' : ASK[asking].yes}</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
