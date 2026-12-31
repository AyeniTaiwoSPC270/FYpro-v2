import { useCallback, useEffect, useState } from 'react'
import AuthLayout from '../../components/AuthLayout'
import Spinner from '../../components/Spinner'
import { supabase } from '../../lib/supabase'

const NAME = 'FYPro admin'

// Asks for the code from the authenticator app before the admin page opens, and sets the app up the first time.
// The server refuses every admin request without it, so skipping this page gets nobody in.
export default function SecondStep({ children }) {
  const [step, setStep] = useState('checking') // checking | setup | code | open | failed
  const [factorId, setFactorId] = useState(null)
  const [secret, setSecret] = useState(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const begin = useCallback(async () => {
    try {
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (level.error) throw level.error
      if (level.data.currentLevel === 'aal2') { setStep('open'); return }

      const factors = await supabase.auth.mfa.listFactors()
      if (factors.error) throw factors.error
      const ready = factors.data.totp[0]
      if (ready) { setFactorId(ready.id); setStep('code'); return }

      // A setup that was started and never finished blocks a new one with the same name.
      for (const old of factors.data.all.filter(f => f.factor_type === 'totp' && f.status === 'unverified')) {
        await supabase.auth.mfa.unenroll({ factorId: old.id })
      }
      const made = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: NAME, issuer: 'FYPro' })
      if (made.error) throw made.error
      setFactorId(made.data.id)
      setSecret({ picture: made.data.totp.qr_code, text: made.data.totp.secret })
      setStep('setup')
    } catch {
      setStep('failed')
    }
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request returns
  useEffect(() => { begin() }, [begin])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { error: refused } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
      if (refused) {
        setCode('')
        setError('That code didn’t work. Wait for the next one in your app and try again.')
      } else {
        setSecret(null)
        setStep('open')
      }
    } catch {
      setError('We couldn’t check the code. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (step === 'open') return children
  if (step === 'checking') return (
    <div className="hm-page" style={{ display: 'grid', placeItems: 'center', color: 'var(--blue)' }}><Spinner size={34} /></div>
  )
  if (step === 'failed') return (
    <AuthLayout title="We couldn’t open the admin page" intro="Check your connection and try again.">
      <button className="fy-btn fy-btn--blue fy-btn--wide" onClick={() => { setStep('checking'); begin() }}>Try again</button>
    </AuthLayout>
  )

  return (
    <AuthLayout
      title={secret ? 'Protect the admin page' : 'Enter your code'}
      intro={secret
        ? 'Scan this with an authenticator app, such as Google Authenticator. From now on the admin page asks for a code from the app as well as your login.'
        : 'Open your authenticator app and type the 6 numbers it shows for FYPro.'}
    >
      {secret && (
        <div className="fy-field" style={{ marginBottom: 24 }}>
          <img src={secret.picture} alt="Code to scan with your authenticator app" width="200" height="200" style={{ display: 'block', margin: '0 auto 8px', background: 'var(--surface)' }} />
          <p className="fy-small fy-muted">
            On the same phone? Copy this key into the app instead: <strong style={{ overflowWrap: 'anywhere', color: 'var(--ink)' }}>{secret.text}</strong>
          </p>
        </div>
      )}
      <form onSubmit={submit} style={{ display: 'grid', gap: 18 }}>
        <div className="fy-field">
          <label htmlFor="second-step-code" className="fy-label">6-number code</label>
          <input
            id="second-step-code" className="fy-input" inputMode="numeric" autoComplete="one-time-code" autoFocus={!secret} required
            value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            aria-describedby={error ? 'second-step-error' : undefined}
          />
        </div>
        {error && <div id="second-step-error" className="fy-note fy-note--bad" role="alert">{error}</div>}
        <button className="fy-btn fy-btn--blue fy-btn--wide" disabled={busy || code.length !== 6}>{busy ? 'Checking' : 'Open the admin page'}</button>
      </form>
    </AuthLayout>
  )
}
