import { Link } from 'react-router-dom'
import FyproLogo from './FyproLogo'

export default function AuthLayout({ title, intro, wide = false, children, below }) {
  return (
    <div className="fy-page fy-auth">
      <Link to="/" className="fy-auth__logo" aria-label="FYPro home"><FyproLogo /></Link>
      <main className={`fy-sheet fy-auth__sheet${wide ? ' fy-auth__sheet--wide' : ''}`}>
        {title && <h1 className="fy-h2">{title}</h1>}
        {intro && <p style={{ marginTop: 8, color: 'var(--ink-2)' }}>{intro}</p>}
        <div style={{ marginTop: title ? 24 : 0 }}>{children}</div>
      </main>
      {below && <p className="fy-small fy-muted" style={{ marginTop: 22, textAlign: 'center' }}>{below}</p>}
    </div>
  )
}
