import { useState, useEffect } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { resolveRouteAfterLogin } from '../lib/routingCache'
import AuthLayout from '../components/AuthLayout'
import { useHumanCheck } from '../components/useHumanCheck'

export default function VerifyEmail() {
  const navigate = useNavigate()
  const location = useLocation()
  const email = location.state?.email || ''

  // waiting | verifying | success | error
  const [phase, setPhase] = useState('waiting')
  // idle | sending | sent | cooldown
  const [resendState, setResendState] = useState('idle')
  // resolved destination — used by success state and "Go now" button
  const [destination, setDestination] = useState('/dashboard')
  const [resendError, setResendError] = useState('')
  const { humanCheck, getHuman } = useHumanCheck()

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const hash   = new URLSearchParams(window.location.hash.slice(1))

    const token_hash    = params.get('token_hash')
    const type          = params.get('type')
    const access_token  = hash.get('access_token')
    const refresh_token = hash.get('refresh_token')

    let cancelled = false

    async function resolveAndRedirect(userId) {
      try {
        const dest = await resolveRouteAfterLogin(userId)
        if (cancelled) return
        setDestination(dest)
        setPhase('success')
        setTimeout(() => navigate(dest, { replace: true }), 3000)
      } catch {
        if (cancelled) return
        setDestination('/dashboard')
        setPhase('success')
        setTimeout(() => navigate('/dashboard', { replace: true }), 3000)
      }
    }

    if (token_hash && type) {
      // PKCE OTP flow — token arrives as query params
      setPhase('verifying')
      supabase.auth.verifyOtp({ token_hash, type }).then(async ({ data, error }) => {
        if (cancelled) return
        if (error) { setPhase('error'); return }
        const userId = data?.user?.id
        if (userId) {
          resolveAndRedirect(userId)
        } else {
          // OTP already consumed (e.g. user clicked link twice) — fall back to session
          const { data: { session } } = await supabase.auth.getSession()
          const fallbackId = session?.user?.id
          if (fallbackId && !cancelled) {
            resolveAndRedirect(fallbackId)
          } else if (!cancelled) {
            setDestination('/dashboard')
            setPhase('success')
            setTimeout(() => navigate('/dashboard', { replace: true }), 3000)
          }
        }
      })
      return () => { cancelled = true }
    }

    if (access_token && refresh_token) {
      // Implicit flow — tokens arrived in the URL hash fragment
      setPhase('verifying')
      window.history.replaceState(null, '', window.location.pathname)
      supabase.auth.setSession({ access_token, refresh_token }).then(({ data, error }) => {
        if (cancelled) return
        if (error) { setPhase('error'); return }
        const userId = data?.user?.id
        if (userId) {
          resolveAndRedirect(userId)
        } else if (!cancelled) {
          setDestination('/dashboard')
          setPhase('success')
          setTimeout(() => navigate('/dashboard', { replace: true }), 3000)
        }
      })
      return () => { cancelled = true }
    }

    // No explicit tokens in URL. Listen for SIGNED_IN to catch the case where
    // the Supabase SDK silently processes hash tokens via detectSessionInUrl
    // (fires before our code can extract them) or the server-side flow redirects
    // here with the session already established but no params in the URL.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return
      if (event === 'SIGNED_IN' && session?.user?.id) {
        resolveAndRedirect(session.user.id)
      }
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [navigate])

  async function handleResend() {
    if (resendState !== 'idle' || !email) return
    setResendState('sending')
    setResendError('')
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { captchaToken: await getHuman() } })
      if (error?.code === 'captcha_failed') {
        setResendError('We couldn’t confirm you’re a person. Refresh the page and try again.')
        setResendState('idle')
        return
      }
    } catch {
      // swallow — never reveal if email is registered
    }
    setResendState('sent')
    setTimeout(() => setResendState('cooldown'), 2000)
    setTimeout(() => setResendState('idle'), 30000)
  }

  if (phase === 'verifying') return <AuthLayout title="Confirming your email…" />

  if (phase === 'success') {
    return (
      <AuthLayout title="Email confirmed" intro={destination === '/start' ? 'Next, set up your project.' : 'Taking you to your projects…'}>
        <button type="button" className="fy-btn fy-btn--blue fy-btn--wide" onClick={() => navigate(destination, { replace: true })}>Continue</button>
      </AuthLayout>
    )
  }

  const resendLabel = { idle: 'Send the link again', sending: 'Sending…', sent: 'Sent. Check your inbox', cooldown: 'Sent. Wait 30 seconds to resend' }[resendState]
  const expired = phase === 'error'

  return (
    <AuthLayout
      title={expired ? 'This link has expired' : 'Check your email'}
      intro={expired
        ? 'Confirmation links work once and last for 24 hours.'
        : <>We sent a link{email && <> to <strong style={{ color: 'var(--ink)' }}>{email}</strong></>}. Open it to finish creating your account.</>}
      below={<Link to="/signup" className="fy-link">Use a different email</Link>}
    >
      {email && humanCheck}
      {resendError && <p className="fy-note fy-note--bad" role="alert" style={{ marginBottom: 16 }}>{resendError}</p>}
      {email ? (
        <button type="button" className="fy-btn fy-btn--line fy-btn--wide" onClick={handleResend} disabled={resendState !== 'idle'}>{resendLabel}</button>
      ) : (
        <Link to="/login" className="fy-btn fy-btn--line fy-btn--wide">Go to log in</Link>
      )}
      {!expired && <p className="fy-small fy-muted" style={{ marginTop: 16 }}>Not there? Look in your spam folder.</p>}
    </AuthLayout>
  )
}
