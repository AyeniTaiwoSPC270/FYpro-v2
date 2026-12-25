import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { setAnalyticsConsent } from '../lib/analytics'

export default function CookieBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!localStorage.getItem('cookie_consent')) setVisible(true)
  }, [])

  function answer(allowed) {
    setAnalyticsConsent(allowed)
    setVisible(false)
  }

  if (!visible) return null

  return (
    <div className="fy-cookies" role="region" aria-label="Cookies">
      <p>We use cookies to see which parts of FYPro people use. <Link to="/cookie-policy" className="fy-link">About our cookies</Link></p>
      <div>
        <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => answer(false)}>No thanks</button>
        <button type="button" className="fy-btn fy-btn--blue fy-btn--small" onClick={() => answer(true)}>Allow</button>
      </div>
    </div>
  )
}
