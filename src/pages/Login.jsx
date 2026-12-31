import { useState, useRef, useEffect } from 'react'
import { useNavigate, useSearchParams, Link, Navigate } from 'react-router-dom'
import { showToast } from '../components/Toast'
import { supabase } from '../lib/supabase'
import { trackEvent } from '../lib/analytics'
import { resolveRouteAfterLogin } from '../lib/routingCache'
import { useUser } from '../hooks/useUser'
import AuthLayout from '../components/AuthLayout'
import { GoogleButton, OrLine, PasswordField } from '../components/AuthFields'
import { useHumanCheck } from '../components/useHumanCheck'

export default function Login() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, loading: authLoading } = useUser()

  const [form, setForm] = useState({ email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [authError, setAuthError] = useState('')
  const googleClickedRef = useRef(false)
  const { humanCheck, getHuman } = useHumanCheck()

  const set = (field) => (e) => setForm(f => ({ ...f, [field]: e.target.value }))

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
    // Persist the returnUrl so AuthConfirm can redirect there after OAuth completes.
    // Google's auth flow leaves this page entirely, so the URL param would be lost.
    const returnUrl = searchParams.get('returnUrl')
    if (returnUrl?.startsWith('/')) {
      try { sessionStorage.setItem('fypro_oauth_return', returnUrl) } catch {}
    }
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
    setLoading(true)
    try {
      const res  = await fetch('/api/auth?action=login', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ email: form.email, password: form.password, human: await getHuman() }),
      })
      const data = await res.json()
      if (res.status === 429 || data.code === 'human_check') {
        setAuthError(data.error)
        return
      }
      if (!res.ok || !data.access_token) {
        setAuthError('Invalid email or password')
        return
      }
      const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
        access_token:  data.access_token,
        refresh_token: data.refresh_token,
      })
      if (sessionError) {
        setAuthError('Invalid email or password')
        return
      }
      trackEvent('logged_in', { method: 'email' })
      const returnUrl = searchParams.get('returnUrl')
      if (returnUrl?.startsWith('/')) {
        navigate(returnUrl, { replace: true })
      } else {
        try {
          const destination = await resolveRouteAfterLogin(sessionData.user.id)
          navigate(destination, { replace: true })
        } catch {
          navigate('/dashboard', { replace: true })
        }
      }
    } catch {
      setAuthError('Invalid email or password')
    } finally {
      setLoading(false)
    }
  }

  if (!authLoading && user) {
    const dest = searchParams.get('returnUrl')
    return <Navigate to={dest?.startsWith('/') ? dest : '/dashboard'} replace />
  }

  return (
    <AuthLayout title="Log in" below={<>New to FYPro? <Link to="/signup" className="fy-link">Create an account</Link></>}>
      <GoogleButton loading={googleLoading} onClick={handleGoogleSignIn} />
      <OrLine />
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18 }}>
        <div className="fy-field">
          <label htmlFor="login-email">Email</label>
          <input id="login-email" className="fy-input" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        </div>
        <PasswordField
          label="Password" id="login-password" autoComplete="current-password"
          value={form.password} onChange={set('password')}
          action={<Link to="/forgot-password" className="fy-link fy-small">Forgot password?</Link>}
        />
        {humanCheck}
        {authError && <p className="fy-note fy-note--bad" role="alert">{authError}</p>}
        <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={loading}>{loading ? 'Logging in…' : 'Log in'}</button>
      </form>
    </AuthLayout>
  )
}
