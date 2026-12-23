import { useState } from 'react'
import Spinner from './Spinner'

export function PasswordField({ label, id, value, onChange, autoComplete, disabled, hint, action }) {
  const [show, setShow] = useState(false)
  return (
    <div className="fy-field">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
        <label htmlFor={id} className="fy-label">{label}</label>
        {action}
      </div>
      <div style={{ position: 'relative' }}>
        <input
          id={id} className="fy-input" style={{ paddingRight: 68 }}
          type={show ? 'text' : 'password'} autoComplete={autoComplete} disabled={disabled} required
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value} onChange={onChange}
        />
        <button
          type="button" className="fy-link fy-small" onClick={() => setShow(s => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          style={{ position: 'absolute', right: 4, top: 1, bottom: 1, padding: '0 12px', textDecoration: 'none', fontWeight: 600 }}
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && <span id={`${id}-hint`} className="fy-small fy-muted">{hint}</span>}
    </div>
  )
}

export function GoogleButton({ loading, onClick }) {
  return (
    <button type="button" className="fy-btn fy-btn--line fy-btn--wide" onClick={onClick} disabled={loading}>
      {loading ? <Spinner /> : (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
        </svg>
      )}
      {loading ? 'Opening Google…' : 'Continue with Google'}
    </button>
  )
}

export function OrLine() {
  return (
    <div className="fy-small fy-muted" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0' }}>
      <span style={{ flex: 1, height: 1, background: 'var(--rule)' }} />or<span style={{ flex: 1, height: 1, background: 'var(--rule)' }} />
    </div>
  )
}
