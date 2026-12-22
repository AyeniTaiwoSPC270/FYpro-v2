import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import posthog from 'posthog-js'

export default function CookieBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!localStorage.getItem('cookie_consent')) setVisible(true)
  }, [])

  function handleAccept() {
    localStorage.setItem('cookie_consent', 'accepted')
    posthog.opt_in_capturing()
    setVisible(false)
  }

  function handleDecline() {
    localStorage.setItem('cookie_consent', 'declined')
    posthog.opt_out_capturing()
    setVisible(false)
  }

  if (!visible) return null

  return (
    <div className="fy-cookies" role="region" aria-label="Cookies">
      <p>We use cookies to see which parts of FYPro people use. <Link to="/cookie-policy" className="fy-link">Read more</Link></p>
      <div>
        <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={handleDecline}>No thanks</button>
        <button type="button" className="fy-btn fy-btn--blue fy-btn--small" onClick={handleAccept}>Allow</button>
      </div>
    </div>
  )
}
