import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import { useHumanCheck } from '../components/useHumanCheck'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { humanCheck, getHuman } = useHumanCheck()

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    let stopped = null
    try {
      // Fire and forget — never reveal whether the email is registered.
      // Rate-limited server-side; 429 is also swallowed to prevent enumeration.
      const res = await fetch('/api/auth?action=forgot-password', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ email, human: await getHuman() }),
      })
      const data = await res.json()
      if (data.code === 'human_check') stopped = data.error // says nothing about the email
    } catch {
      // intentionally swallowed
    } finally {
      setLoading(false)
      if (stopped) setError(stopped)
      else setSent(true)
    }
  }

  return (
    <AuthLayout
      title={sent ? 'Check your email' : 'Reset your password'}
      intro={sent ? `If an account exists for ${email}, a reset link is on its way.` : 'Enter your email and we will send you a link.'}
      below={<Link to="/login" className="fy-link">Back to log in</Link>}
    >
      {!sent && (
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18 }}>
          <div className="fy-field">
            <label htmlFor="reset-email">Email</label>
            <input id="reset-email" className="fy-input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {humanCheck}
          {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
          <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={loading || !email.trim()}>{loading ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
    </AuthLayout>
  )
}
