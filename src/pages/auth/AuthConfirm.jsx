import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { trackEvent } from '../../lib/analytics'
import AuthLayout from '../../components/AuthLayout'



// Reads and clears the returnUrl saved before Google OAuth redirect.
function consumeOAuthReturn() {
  try {
    const val = sessionStorage.getItem('fypro_oauth_return')
    sessionStorage.removeItem('fypro_oauth_return')
    return val?.startsWith('/') ? val : null
  } catch {
    return null
  }
}

// phase: 'processing' | 'error'
export default function AuthConfirm() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState('processing')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    const hash        = new URLSearchParams(window.location.hash.slice(1))
    const params      = new URLSearchParams(window.location.search)
    const access_token  = hash.get('access_token')
    const refresh_token = hash.get('refresh_token')
    const code          = params.get('code')
    const token_hash    = params.get('token_hash')
    const type          = params.get('type')

    async function confirm() {
      // Safety-net: if the callback landed on the bare domain (fypro.com.ng)
      // instead of www, the PKCE verifier won't be found because it was stored
      // under the www origin. Hard-redirect to www, preserving all params.
      if (import.meta.env.PROD && window.location.hostname === 'fypro.com.ng') {
        window.location.replace(
          `https://www.fypro.com.ng${window.location.pathname}${window.location.search}${window.location.hash}`
        )
        return
      }

      // Provider returned an error (e.g. user cancelled the Google account
      // picker → access_denied). PKCE puts it in the query string, implicit
      // flow in the hash — check both before anything else.
      const oauthErrCode = params.get('error') || hash.get('error')
      if (oauthErrCode) {
        const description = params.get('error_description') || hash.get('error_description')
        window.history.replaceState(null, '', window.location.pathname)
        setErrorMsg(
          oauthErrCode === 'access_denied'
            ? 'Sign-in was cancelled. You can head back and try again.'
            : description || 'Sign-in failed. Please try again.'
        )
        setPhase('error')
        return
      }

      let error = null

      if (access_token && refresh_token) {
        // Implicit flow — tokens arrive in the URL hash fragment.
        const hashType = hash.get('type')
        ;({ error } = await supabase.auth.setSession({ access_token, refresh_token }))
        window.history.replaceState(null, '', window.location.pathname)
        if (error) {
          setErrorMsg(error.message || 'Confirmation failed. The link may have expired.')
          setPhase('error')
        } else if (hashType === 'recovery') {
          // Recovery session established — hand off to ResetPassword with a flag
          // so it shows the form immediately without needing a token in the URL.
          navigate('/reset-password', { replace: true, state: { fromRecovery: true } })
        } else {
          const pending = consumeOAuthReturn()
          navigate(pending || (hashType === 'signup' ? '/start' : '/dashboard'), { replace: true })
        }
        return
      }

      if (token_hash && type === 'recovery') {
        // Let ResetPassword.jsx own the full recovery flow — it reads the
        // token_hash itself and calls verifyOtp. Navigating here would consume
        // the token before ResetPassword mounts, leaving it with no session.
        navigate(`/reset-password${window.location.search}`, { replace: true })
        return
      }

      if (token_hash && type) {
        ;({ error } = await supabase.auth.verifyOtp({ token_hash, type }))
      } else if (code) {
        const { data: oauthData, error: oauthError } = await supabase.auth.exchangeCodeForSession(code)
        if (!oauthError && oauthData?.user) {
          const u = oauthData.user
          // Route to onboarding if the user has never completed it (new Google user)
          const hasOnboarded = u.user_metadata?.onboarding_completed === true
          window.history.replaceState(null, '', window.location.pathname)

          // Ensure a profile row exists for this Google user.
          // ignoreDuplicates: true means returning users are completely unaffected.
          const profilePayload = {
            id:        u.id,
            email:     u.email ?? '',
            full_name: u.user_metadata?.full_name || u.user_metadata?.name || null,
          }
          const avatarUrl = u.user_metadata?.avatar_url || u.user_metadata?.picture || null
          if (avatarUrl) profilePayload.avatar_url = avatarUrl

          const { error: upsertErr } = await supabase.from('users').upsert(
            profilePayload,
            { onConflict: 'id', ignoreDuplicates: true },
          )
          if (upsertErr) {
            console.error('[auth/callback] profile upsert failed:', upsertErr.message)
            // Non-fatal — onboarding will collect and save profile data
          }

          // Alert admin only for genuinely new Google accounts (created within last 2 minutes).
          // Using account age rather than onboarding_completed because Supabase can overwrite
          // user_metadata with Google profile data when an existing user links their Google
          // account, which would otherwise cause a false "new signup" alert on every login.
          const accountAgeMs = Date.now() - new Date(u.created_at).getTime()
          const isNewGoogleSignup = accountAgeMs < 2 * 60 * 1000
          trackEvent(isNewGoogleSignup ? 'signed_up' : 'logged_in', { method: 'google' })
          if (isNewGoogleSignup && oauthData.session?.access_token) {
            fetch('/api/notify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${oauthData.session.access_token}`,
              },
              body: JSON.stringify({ action: 'oauth_signup' }),
            }).catch(() => {})
          } else if (oauthData.session?.access_token) {
            // Existing user logging back in via Google — send the same
            // login alert that password logins get (api/auth.js). Unlike
            // that path, delivery here depends on this fetch actually
            // executing in the browser (Supabase's own redirect never
            // touches our servers) — a closed tab or blocked request means
            // no alert, which is an accepted tradeoff, not a bug.
            fetch('/api/notify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${oauthData.session.access_token}`,
              },
              body: JSON.stringify({ action: 'oauth_login' }),
            }).catch(() => {})
          }
          const pending = consumeOAuthReturn()
          navigate(pending || (hasOnboarded ? '/dashboard' : '/start'), { replace: true })
          return
        }
        error = oauthError
      } else {
        // No params — Supabase OTP flow authenticates before redirecting here.
        // Check whether a session was already established.
        const { data: sessionData } = await supabase.auth.getSession()
        if (sessionData?.session) {
          window.history.replaceState(null, '', window.location.pathname)
          const pending = consumeOAuthReturn()
          navigate(pending || '/dashboard', { replace: true })
        } else {
          setErrorMsg('No confirmation token found. The link may be invalid or already used.')
          setPhase('error')
        }
        return
      }

      if (error) {
        setErrorMsg(error.message || 'Confirmation failed. The link may have expired.')
        setPhase('error')
        return
      }

      window.history.replaceState(null, '', window.location.pathname)
      const pending = consumeOAuthReturn()
      navigate(pending || '/dashboard', { replace: true })
    }

    confirm()
  }, [navigate])

  if (phase !== 'error') return <AuthLayout title="Signing you in…" />

  return (
    <AuthLayout
      title="That link did not work" intro={errorMsg}
      below={<>Need a new link? <Link to="/signup" className="fy-link">Sign up again</Link></>}
    >
      <Link to="/login" className="fy-btn fy-btn--blue fy-btn--wide">Back to log in</Link>
    </AuthLayout>
  )
}
