import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { downloadCertificate } from '../../lib/certificate'
import { supabase } from '../../lib/supabase'
import { captureException, withScope } from '../../lib/sentry'
import { SUPPORT_URL } from '../../data/support'
import Dialog from '../Dialog'

const STYLES = [
  {
    id:    'modern',
    label: 'Modern',
    preview: (
      <div style={{ background: '#fff', borderRadius: 4, overflow: 'hidden', height: 52, display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: '#1556FF', height: 5 }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, padding: '4px 6px' }}>
          <div style={{ background: '#E3F7EE', borderLeft: '2px solid #0A7A4F', width: '100%', padding: '2px 4px' }}>
            <div style={{ fontSize: 5, color: '#0A7A4F', fontWeight: 700, letterSpacing: 1 }}>CERTIFIED</div>
          </div>
          <div style={{ width: 28, height: 2, background: '#1556FF', borderRadius: 2 }} />
          <div style={{ width: 22, height: 1.5, background: '#E5E7EB', borderRadius: 1 }} />
        </div>
        <div style={{ background: '#1556FF', height: 5 }} />
      </div>
    ),
  },
  {
    id:    'prestige',
    label: 'Classic',
    preview: (
      <div style={{ background: '#FFF2DD', border: '1.5px solid #C9A84C', borderRadius: 4, height: 52, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, position: 'relative', padding: 6 }}>
        <div style={{ position: 'absolute', top: 3, left: 3, width: 8, height: 8, borderTop: '1.5px solid #C9A84C', borderLeft: '1.5px solid #C9A84C' }} />
        <div style={{ position: 'absolute', top: 3, right: 3, width: 8, height: 8, borderTop: '1.5px solid #C9A84C', borderRight: '1.5px solid #C9A84C' }} />
        <div style={{ position: 'absolute', bottom: 3, left: 3, width: 8, height: 8, borderBottom: '1.5px solid #C9A84C', borderLeft: '1.5px solid #C9A84C' }} />
        <div style={{ position: 'absolute', bottom: 3, right: 3, width: 8, height: 8, borderBottom: '1.5px solid #C9A84C', borderRight: '1.5px solid #C9A84C' }} />
        <div style={{ width: 14, height: 14, borderRadius: '50%', background: '#C9A84C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 6, color: '#fff', fontWeight: 700 }}>FY</span>
        </div>
        <div style={{ width: 28, height: 1.5, background: '#C9A84C', borderRadius: 1 }} />
        <div style={{ width: 22, height: 1, background: 'rgba(201, 168, 76,0.4)', borderRadius: 1 }} />
      </div>
    ),
  },
  {
    id:    'dark',
    label: 'Dark',
    preview: (
      <div style={{ background: 'linear-gradient(145deg,#0A1433,#060E18)', border: '1px solid rgba(21, 86, 255,0.3)', borderRadius: 4, height: 52, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, padding: 6, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2.5, background: '#1556FF' }} />
        <div style={{ fontSize: 7, color: '#fff', letterSpacing: 2, fontFamily: 'Georgia,serif' }}>FYPro</div>
        <div style={{ width: 22, height: 1.5, background: 'rgba(21, 86, 255,0.8)' }} />
        <div style={{ width: 28, height: 1, background: 'rgba(255, 255, 255,0.3)', borderRadius: 1 }} />
        <div style={{ width: 22, height: 1, background: 'rgba(255, 255, 255,0.15)', borderRadius: 1 }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 2.5, background: '#1556FF' }} />
      </div>
    ),
  },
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
              <span aria-hidden="true">{s.preview}</span>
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
