import { useState, useRef, useEffect } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { showToast } from '../components/Toast'
import { supabase } from '../lib/supabase'
import { trackEvent } from '../lib/analytics'
import { saveReviewFirstFrom } from '../lib/draftTopic'
import { useUser } from '../hooks/useUser'
import AuthLayout from '../components/AuthLayout'
import { GoogleButton, OrLine, PasswordField } from '../components/AuthFields'
import { useHumanCheck } from '../components/useHumanCheck'

export default function Signup() {
  const { user, loading: authLoading } = useUser()

  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [agreed, setAgreed] = useState(false)
  const [consentError, setConsentError] = useState(false)
  const [authError, setAuthError] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const googleClickedRef = useRef(false)
  const { humanCheck, getHuman } = useHumanCheck()

  const set = (field) => (e) => setForm(f => ({ ...f, [field]: e.target.value }))

  useEffect(() => { saveReviewFirstFrom(window.location.search) }, [])

  // If the user hits Back/Cancel on Google's account picker, the browser
  // restores this page from the bfcache with googleLoading still true —
  // pageshow (persisted) is the only signal that fires on that restore.
  useEffect(() => {
    const onPageShow = (e) => {
      if (e.persisted) {
        setGoogleLoading(false)
        googleClickedRef.current = false
      }
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  async function handleGoogleSignIn() {
    if (googleClickedRef.current) return
    googleClickedRef.current = true
    setTimeout(() => { googleClickedRef.current = false }, 3000)
    setGoogleLoading(true)
    // Always redirect to the canonical www origin so the PKCE code verifier
    // is stored and retrieved from the same localStorage origin.
    const callbackOrigin = import.meta.env.PROD
      ? 'https://www.fypro.com.ng'
      : window.location.origin
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${callbackOrigin}/auth/callback` },
    })
    if (error) {
      showToast('Google sign-in failed. Please try again.')
      setGoogleLoading(false)
    }
    // Browser redirects on success — component unmounts naturally
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setAuthError('')

    if (!agreed) { setConsentError(true); return }

    if (form.password.length < 8) {
      setAuthError('Password must be at least 8 characters')
      return
    }

    setLoading(true)
    try {
      const res  = await fetch('/api/auth?action=signup', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          email:      form.email,
          password:   form.password,
          full_name:  form.name,
          human:      await getHuman(),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setAuthError(data.error || 'Sign up failed. Please try again.')
      } else {
        setSuccess(true)
        trackEvent('signed_up', { method: 'email' })
      }
    } catch {
      setAuthError('Connection failed. Check your internet and try again.')
    } finally {
      setLoading(false)
    }
  }

  if (!authLoading && user) return <Navigate to="/dashboard" replace />

  if (success) {
    return (
      <AuthLayout
        title="Check your email"
        intro={<>We sent a link to <strong style={{ color: 'var(--ink)' }}>{form.email}</strong>. Open it to finish creating your account.</>}
      >
        <p className="fy-small fy-muted">Nothing after a few minutes? Look in your spam folder, or <Link to="/verify-email" state={{ email: form.email }} className="fy-link">send it again</Link>.</p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create your account"
      intro="Free to start. No card needed."
      below={<>Already have an account? <Link to="/login" className="fy-link">Log in</Link></>}
    >
      <GoogleButton loading={googleLoading} onClick={handleGoogleSignIn} />
      <OrLine />
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18 }}>
        <div className="fy-field">
          <label htmlFor="signup-name">Full name</label>
          <input id="signup-name" className="fy-input" type="text" autoComplete="name" required value={form.name} onChange={set('name')} />
        </div>
        <div className="fy-field">
          <label htmlFor="signup-email">Email</label>
          <input id="signup-email" className="fy-input" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        </div>
        <PasswordField
          label="Password" id="signup-password" autoComplete="new-password" hint="At least 8 characters"
          value={form.password} onChange={set('password')}
        />
        <div>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }} className="fy-small">
            <input
              type="checkbox" checked={agreed} style={{ width: 18, height: 18, marginTop: 1, accentColor: 'var(--blue)', flexShrink: 0 }}
              onChange={(e) => { setAgreed(e.target.checked); setConsentError(false) }}
            />
            <span>I agree to the <Link to="/terms" className="fy-link">Terms</Link> and <Link to="/privacy" className="fy-link">Privacy Policy</Link></span>
          </label>
          {consentError && <p role="alert" className="fy-small" style={{ color: 'var(--red)', marginTop: 6 }}>Tick the box to create an account.</p>}
        </div>
        {humanCheck}
        {authError && <p className="fy-note fy-note--bad" role="alert">{authError}</p>}
        <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={loading}>{loading ? 'Creating account…' : 'Create account'}</button>
      </form>
    </AuthLayout>
  )
}
