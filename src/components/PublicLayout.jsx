import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import FyproLogo from './FyproLogo'

const LINKS = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Guides',        href: '/guides' },
  { label: 'Prices',        href: '/pricing' },
  { label: 'About',         href: '/about' },
  { label: 'Contact',       href: '/contact' },
]

function PublicHeader() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    if (!open) return
    const close = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])

  return (
    <header className="fy-head">
      <div className="fy-wrap fy-head__row">
        <a href="/" className="fy-head__logo" aria-label="FYPro home"><FyproLogo /></a>
        <button
          type="button" className="fy-btn fy-btn--line fy-btn--small fy-head__toggle"
          aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(o => !o)}
        >
          {open ? 'Close' : 'Menu'}
        </button>
        <nav id="site-menu" className={`fy-head__links${open ? ' is-open' : ''}`} aria-label="Main">
          {LINKS.map(({ label, href }) => (
            <a key={href} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={() => setOpen(false)}>{label}</a>
          ))}
          <a href="/login">Log in</a>
          <a href="/signup" className="fy-btn fy-btn--blue fy-btn--small">Start free</a>
        </nav>
      </div>
    </header>
  )
}

function PublicFooter() {
  return (
    <footer className="fy-foot">
      <div className="fy-wrap fy-foot__row">
        <span>© 2026 FYPro, Lagos, Nigeria</span>
        <nav aria-label="Footer">
          <a href="/guides">Guides</a>
          <a href="/pricing">Prices</a>
          <a href="/about">About</a>
          <a href="/contact">Contact</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/cookie-policy">Cookies</a>
          <a href="https://www.instagram.com/fyproapp" target="_blank" rel="me noopener">Instagram</a>
          <a href="https://x.com/fypro_app" target="_blank" rel="me noopener">X</a>
          <a href="https://www.tiktok.com/@fyproapp" target="_blank" rel="me noopener">TikTok</a>
          <a href="https://whatsapp.com/channel/0029VbCzsDVISTkPF0JrxO14" target="_blank" rel="me noopener">WhatsApp channel</a>
        </nav>
      </div>
    </footer>
  )
}

export default function PublicLayout({ children }) {
  return (
    <div className="fy-page">
      <a href="#main" className="skip-to-content">Skip to main content</a>
      <PublicHeader />
      <main id="main">{children}</main>
      <PublicFooter />
    </div>
  )
}
