import { useState, useEffect } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import AuthLayout from '../components/AuthLayout'
import { PasswordField } from '../components/AuthFields'

export default function ResetPassword() {
  const navigate = useNavigate()
  const location = useLocation()

  // loading | form | updating | success | invalid
  const [phase, setPhase] = useState('loading')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [fieldError, setFieldError] = useState('')

  // On mount: read token_hash + type=recovery from URL and verify OTP.
  // Supabase password reset emails use this PKCE-style token approach.
  useEffect(() => {
    // Implicit flow: AuthConfirm already set the session and navigated here
    // with state.fromRecovery — skip token verification, show the form.
    if (location.state?.fromRecovery) {
      setPhase('form')
      return
    }

    const params = new URLSearchParams(window.location.search)
    const token_hash = params.get('token_hash')
    const type = params.get('type')

    if (token_hash && type === 'recovery') {
      supabase.auth.verifyOtp({ token_hash, type: 'recovery' })
        .then(({ error }) => {
          if (error) {
            setPhase('invalid')
          } else {
            // Strip the token from the URL so back/refresh doesn't re-use it
            window.history.replaceState({}, '', window.location.pathname)
            setPhase('form')
          }
        })
      return
    }

    // Fallback: Supabase may fire PASSWORD_RECOVERY via onAuthStateChange
    // when the page loads with a recovery fragment (#access_token=...).
    // Check for an active session from that flow.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        window.history.replaceState({}, '', window.location.pathname)
        setPhase('form')
      }
    })

    // If no token in URL and no PASSWORD_RECOVERY event arrives quickly,
    // treat the link as invalid.
    const timeout = setTimeout(() => {
      setPhase((prev) => (prev === 'loading' ? 'invalid' : prev))
    }, 2000)

    return () => {
      subscription.unsubscribe()
      clearTimeout(timeout)
    }
  }, [])

  function validate() {
    if (password.length < 8) return 'Password must be at least 8 characters.'
    if (password !== confirm) return 'Passwords do not match.'
    return ''
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const err = validate()
    if (err) { setFieldError(err); return }
    setFieldError('')
    setPhase('updating')

    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setFieldError(error.message || 'Something went wrong. Please try again.')
      setPhase('form')
      return
    }

    // Sign out ALL sessions so any stolen session tokens are invalidated.
    await supabase.auth.signOut({ scope: 'global' })
    setPhase('success')
    setTimeout(() => navigate('/login'), 3500)
  }

  if (phase === 'loading') return <AuthLayout title="Checking your link…" />

  if (phase === 'success') {
    return (
      <AuthLayout title="Password changed" intro="You have been signed out everywhere. Taking you to log in…">
        <Link to="/login" className="fy-btn fy-btn--blue fy-btn--wide">Log in now</Link>
      </AuthLayout>
    )
  }

  if (phase === 'invalid') {
    return (
      <AuthLayout
        title="This link has expired" intro="Reset links work once and last for one hour."
        below={<Link to="/login" className="fy-link">Back to log in</Link>}
      >
        <Link to="/forgot-password" className="fy-btn fy-btn--blue fy-btn--wide">Send a new link</Link>
      </AuthLayout>
    )
  }

  const updating = phase === 'updating'
  return (
    <AuthLayout title="Set a new password">
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18 }}>
        <PasswordField
          label="New password" id="rp-password" autoComplete="new-password" hint="At least 8 characters" disabled={updating}
          value={password} onChange={(e) => { setPassword(e.target.value); setFieldError('') }}
        />
        <PasswordField
          label="Type it again" id="rp-confirm" autoComplete="new-password" disabled={updating}
          value={confirm} onChange={(e) => { setConfirm(e.target.value); setFieldError('') }}
        />
        {fieldError && <p className="fy-note fy-note--bad" role="alert">{fieldError}</p>}
        <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={updating}>{updating ? 'Saving…' : 'Save new password'}</button>
      </form>
    </AuthLayout>
  )
}
