import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { downloadCertificate } from '../../lib/certificate'
import { supabase } from '../../lib/supabase'
import { trackEvent } from '../../lib/analytics'
import { captureException, withScope } from '../../lib/sentry'
import { SUPPORT_URL } from '../../data/support'
import Dialog from '../Dialog'

// Small drawings of what api/_lib/certificate-pdf.js makes.
const SHIELD = 'M0 0 9 3v7.5c0 5.4-3.7 9.3-9 11-5.300-1.700-9-5.600-9-11V3z'
const Lines = ({ x, fill, centre }) => [[34, 34, 4], [42, 50, 2], [47, 42, 2]].map(([y, w, h]) => (
  <rect key={y} x={centre ? x - w / 2 : x} y={y} width={w} height={h} rx="1" fill={fill} />
))
const STYLES = [
  { id: 'modern', label: 'Modern', page: '#FFFFFF', art: (
    <>
      <rect width="100" height="27" fill="#1556FF" />
      <path d={SHIELD} transform="translate(82 6) scale(1.6)" fill="#0E41CC" />
      <rect y="27" width="100" height="40" fill="#FFFFFF" />
      <rect x="9" y="14" width="42" height="5" rx="1" fill="#FFFFFF" />
      <Lines x={9} fill="#0A1433" />
    </>
  ) },
  { id: 'prestige', label: 'Classic', page: '#FFFFFF', art: (
    <>
      <rect x="4" y="4" width="92" height="56" fill="none" stroke="#0A1433" strokeWidth="2" />
      <rect x="7" y="7" width="86" height="50" fill="none" stroke="#1556FF" strokeWidth="0.6" />
      <path d={SHIELD} transform="translate(50 12) scale(0.75)" fill="#1556FF" />
      <Lines x={50} fill="#0A1433" centre />
    </>
  ) },
  { id: 'dark', label: 'Dark', page: '#0A1433', art: (
    <>
      <path d={SHIELD} transform="translate(86 6) scale(1.9)" fill="#1B2959" />
      <rect x="9" y="14" width="42" height="5" rx="1" fill="#FFFFFF" />
      <Lines x={9} fill="#B5C0E4" />
    </>
  ) },
]

const SHAPES = [['portrait', 'Upright'], ['landscape', 'Sideways']]

export default function CertificateDownloadModal({ isOpen, onClose, defenseSessionId }) {
  const [style,       setStyle]       = useState(() => localStorage.getItem('cert_style')       || 'modern')
  const [orientation, setOrientation] = useState(() => localStorage.getItem('cert_orientation') || 'portrait')
  const [loading,     setLoading]     = useState(false)
  const [error,       setError]       = useState(null)

  if (!isOpen) return null

  async function handleDownload() {
    setError(null)
    setLoading(true)
    // NOTE: CodeQL flags these two lines as "clear-text storage of sensitive
    // information" — this is a false positive. `style` and `orientation` are
    // cosmetic certificate render choices (modern/prestige/dark, portrait/
    // landscape), never PII, credentials, or tokens. They are persisted so the
    // modal remembers the user's last pick. Do not "fix" by removing them.
    localStorage.setItem('cert_style',       style)
    localStorage.setItem('cert_orientation', orientation)
    try {
      await downloadCertificate(defenseSessionId, style, orientation)
      trackEvent('certificate_downloaded', { style })
      onClose()
    } catch (err) {
      if (err.message === 'NAME_REQUIRED') {
        setError('NAME_REQUIRED')
      } else {
        const sentryErr = err instanceof Error ? err : new Error(String(err))
        supabase.auth.getUser()
          .then(({ data }) => {
            withScope(scope => {
              scope.setTag('feature', 'certificate_generation')
              scope.setExtra('defense_session_id', defenseSessionId)
              scope.setExtra('style', style)
              scope.setExtra('orientation', orientation)
              if (data?.user?.id) scope.setUser({ id: data.user.id })
              captureException(sentryErr)
            })
          })
          .catch(() => captureException(sentryErr))
        setError(err.message || 'certificate_failed')
      }
    } finally {
      setLoading(false)
    }
  }

  return createPortal(
    <Dialog title="Download your certificate" onClose={onClose}>
      <fieldset className="fy-field" style={{ marginTop: 20 }}>
        <legend className="fy-label">Design</legend>
        <div className="ac-certs">
          {STYLES.map(s => (
            <label key={s.id} className="ac-certs__one">
              <input type="radio" name="cert-style" checked={style === s.id} onChange={() => setStyle(s.id)} />
              <svg viewBox="0 0 100 64" aria-hidden="true" style={{ display: 'block', width: '100%', borderRadius: 6, border: '1px solid var(--rule)', background: s.page }}>{s.art}</svg>
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="fy-field" style={{ marginTop: 18 }}>
        <legend className="fy-label">Page</legend>
        <div className="fy-choices">
          {SHAPES.map(([id, label]) => (
            <label key={id} className="fy-choice">
              <input type="radio" name="cert-shape" checked={orientation === id} onChange={() => setOrientation(id)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p className="fy-note fy-note--bad" role="alert">
          {error === 'NAME_REQUIRED'
            ? <>Add your full name in your <Link to="/profile" className="fy-link">profile</Link> first, so it can go on the certificate.</>
            : <>That did not download. Try again, or <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className="fy-link">message us on WhatsApp</a>.</>}
        </p>
      )}
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={handleDownload} disabled={loading}>{loading ? 'Making it…' : 'Download PDF'}</button>
      </div>
    </Dialog>,
    document.body
  )
}
