import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useUser } from '../hooks/useUser'
import { supabase } from '../lib/supabase'
import { resetUser } from '../lib/analytics'
import { showToast } from '../components/Toast'
import { PasswordField } from '../components/AuthFields'
import { useHumanCheck } from '../components/useHumanCheck'
import AccountLayout from '../features/account/AccountLayout'
import EmailSettings from '../features/account/EmailSettings'
import DeleteCards from '../features/account/DeleteCards'
import { clearRoom } from '../features/defensePrep/savedRoom'

const EMPTY = { current: '', next: '' }

function ChangePassword({ email }) {
  const [values, setValues] = useState(EMPTY)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const { humanCheck, getHuman } = useHumanCheck()

  async function submit(e) {
    e.preventDefault()
    if (values.next.length < 8) { setError('Your new password needs at least 8 characters.'); return }
    setError(null)
    setBusy(true)
    try {
      const { error: wrong } = await supabase.auth.signInWithPassword({ email, password: values.current, options: { captchaToken: await getHuman() } })
      if (wrong) { setError(wrong.code === 'captcha_failed' ? 'We couldn’t confirm you’re a person. Refresh the page and try again.' : wrong.status === 400 ? 'Your current password is not right.' : 'We could not check your password. Try again in a moment.'); return }
      const { error: failed } = await supabase.auth.updateUser({ password: values.next })
      if (failed) { setError(failed.message || 'Your password did not change. Please try again.'); return }
      setValues(EMPTY)
      showToast('Password changed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ac-form" onSubmit={submit}>
      <PasswordField label="Current password" id="current-password" autoComplete="current-password" value={values.current} onChange={e => setValues(v => ({ ...v, current: e.target.value }))} />
      <PasswordField label="New password" id="new-password" autoComplete="new-password" hint="At least 8 characters" value={values.next} onChange={e => setValues(v => ({ ...v, next: e.target.value }))} />
      {humanCheck}
      {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
      <button type="submit" className="fy-btn fy-btn--blue" disabled={busy || !values.current || !values.next}>{busy ? 'Changing…' : 'Change password'}</button>
    </form>
  )
}

export default function Settings() {
  const { clearState } = useApp()
  const { user } = useUser()
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  const hasPassword = !user?.identities?.length || user.identities.some(id => id.provider === 'email')

  // Links in our emails land on the email section.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView() }, [hash])

  async function signOutEverywhere() {
    setSigningOut(true)
    const { error } = await supabase.auth.signOut({ scope: 'global' })
    setSigningOut(false)
    if (error) { showToast('That did not work. Please try again.', 'error'); return }
    clearRoom()
    resetUser()
    clearState()
    navigate('/')
  }

  return (
    <AccountLayout title="Settings">
      <section className="ac-card">
        <h2 className="fy-h3">Password</h2>
        {hasPassword ? <ChangePassword email={user?.email} /> : <p className="ac-intro">You sign in with Google, so there is no FYPro password to change.</p>}
      </section>
      <section className="ac-card" id="emails">
        <h2 className="fy-h3">Emails</h2>
        <EmailSettings />
      </section>
      <section className="ac-card">
        <h2 className="fy-h3">Your account</h2>
        <div className="ac-row">
          <p><b>Sign out everywhere</b>For when you used FYPro on a phone or computer that is not yours.</p>
          <button type="button" className="fy-btn fy-btn--line" onClick={signOutEverywhere} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out everywhere'}</button>
        </div>
        <DeleteCards />
      </section>
    </AccountLayout>
  )
}
