import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchMyCertificates } from '../../lib/certificate'
import { useTheme } from '../../context/ThemeContext'
import CertificateDownloadModal from '../../components/defense/CertificateDownloadModal'

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric',
  })
}

function ScorePill({ score }) {
  const s   = Number(score)
  const col = s >= 8 ? '#2C6A4B' : s >= 7 ? '#1F3FA8' : '#8F5F0A'
  return (
    <span style={{
      fontFamily:    "'Public Sans', 'Courier New', monospace",
      fontSize:      '0.72rem',
      fontWeight:    700,
      background:    col,
      color:         '#FFFFFF',
      padding:       '3px 10px',
      borderRadius:  999,
      letterSpacing: '0.4px',
      whiteSpace:    'nowrap',
    }}>
      {Number.isInteger(s) ? s : s.toFixed(1)}/10
    </span>
  )
}

function CertRow({ cert, onDownload, isDark }) {
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: '1fr auto', gap: 16,
      padding: '18px 22px',
      background: isDark
        ? 'linear-gradient(145deg, rgba(255, 255, 255,0.06) 0%, rgba(255, 255, 255,0.025) 100%)'
        : 'linear-gradient(145deg, #ffffff 0%, #EEF1FA 100%)',
      borderRadius: 12,
      border: isDark ? '1px solid rgba(255, 255, 255,0.08)' : '1px solid rgba(27, 30, 36,0.08)',
      boxShadow: isDark ? '0 4px 20px rgba(0, 0, 0,0.35)' : '0 4px 16px rgba(0, 0, 0,0.06)',
      marginBottom: 12, animation: 'card-enter 0.4s ease forwards',
    }}>
      {/* Left: info */}
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
          <ScorePill score={cert.score} />
          <span style={{
            fontFamily: "'Public Sans', 'Courier New', monospace",
            fontSize: '0.68rem', fontWeight: 500,
            color: isDark ? 'rgba(255, 255, 255,0.3)' : 'rgba(27, 30, 36,0.35)',
            letterSpacing: '0.3px',
          }}>
            {cert.certificate_number}
          </span>
        </div>
        <p style={{
          fontFamily: "'Literata', Georgia, serif",
          fontSize: '0.95rem', color: isDark ? '#FFFFFF' : '#1B1E24',
          lineHeight: 1.4, marginBottom: 4,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {cert.topic_title}
        </p>
        <p style={{
          fontFamily: "'Public Sans', sans-serif", fontSize: '0.75rem',
          color: isDark ? 'rgba(255, 255, 255,0.45)' : 'rgba(27, 30, 36,0.5)', margin: 0,
        }}>
          Issued {formatDate(cert.issued_at)} · {cert.recipient_name}
        </p>
      </div>

      {/* Right: open modal */}
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <button
          onClick={onDownload}
          aria-label={`Download certificate ${cert.certificate_number}`}
          style={{
            padding: '9px 16px', borderRadius: 10,
            background: '#1F3FA8', color: '#FFFFFF', border: 'none',
            fontFamily: "'Public Sans', sans-serif", fontWeight: 600, fontSize: '0.8rem',
            cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.2s ease',
          }}
          onMouseOver={e => { e.currentTarget.style.background = '#17307F' }}
          onMouseOut={e => { e.currentTarget.style.background = '#1F3FA8' }}
        >
          ⬇ Download
        </button>
      </div>
    </div>
  )
}

export default function MyCertificates() {
  const [certs,      setCerts]      = useState([])
  const [loading,    setLoading]    = useState(true)
  const [fetchError, setFetchError] = useState(null)
  const [activeCert, setActiveCert] = useState(null) // { defenseSessionId, topic }
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  useEffect(() => {
    fetchMyCertificates()
      .then(data => setCerts(data))
      .catch(err => setFetchError(err.message || 'Failed to load certificates'))
      .finally(() => setLoading(false))
  }, [])

  const pageBg        = isDark ? '#060E18' : '#F1F2EF'
  const dotColor      = isDark ? 'rgba(31, 63, 168,0.08)' : 'rgba(31, 63, 168,0.10)'
  const textPrimary   = isDark ? '#FFFFFF' : '#1B1E24'
  const textSecondary = isDark ? 'rgba(255, 255, 255,0.5)' : 'rgba(27, 30, 36,0.6)'
  const textMuted     = isDark ? 'rgba(255, 255, 255,0.4)' : 'rgba(27, 30, 36,0.45)'
  const emptyBg       = isDark
    ? 'linear-gradient(145deg, rgba(255, 255, 255,0.05) 0%, rgba(255, 255, 255,0.02) 100%)'
    : 'linear-gradient(145deg, #ffffff 0%, #EEF1FA 100%)'
  const emptyBorder   = isDark ? '1px solid rgba(255, 255, 255,0.08)' : '1px solid rgba(27, 30, 36,0.08)'
  const emptyMuted    = isDark ? 'rgba(255, 255, 255,0.45)' : 'rgba(27, 30, 36,0.5)'
  const countText     = isDark ? 'rgba(255, 255, 255,0.35)' : 'rgba(27, 30, 36,0.4)'

  return (
    <div style={{
      minHeight:      '100vh',
      background:     pageBg,
      backgroundImage: `radial-gradient(circle, ${dotColor} 1.2px, transparent 1px)`,
      backgroundSize: '28px 28px',
      padding:        '40px 24px',
    }}>
      <div style={{ maxWidth: 660, margin: '0 auto' }}>

        {/* Back link */}
        <Link
          to="/dashboard"
          style={{
            display:        'inline-flex',
            alignItems:     'center',
            gap:            6,
            fontFamily:     "'Public Sans', sans-serif",
            fontSize:       '0.82rem',
            color:          textMuted,
            textDecoration: 'none',
            marginBottom:   28,
          }}
        >
          ← Back to Dashboard
        </Link>

        {/* Page header */}
        <div style={{ marginBottom: 32, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          <h1 style={{
            fontFamily:   "'Literata', Georgia, serif",
            fontSize:     '2rem',
            fontWeight:   600,
            color:        textPrimary,
            lineHeight:   1.2,
            marginBottom: 8,
          }}>
            My Certificates
          </h1>
          <p style={{
            fontFamily: "'Public Sans', sans-serif",
            fontSize:   '0.875rem',
            color:      textSecondary,
            lineHeight: 1.6,
            margin:     0,
          }}>
            Download your earned Defence Readiness certificates. Each certificate is generated from your verified session score — scores are never self-reported.
          </p>
        </div>

        {/* Loading state */}
        {loading && (
          <div style={{
            display:       'flex',
            flexDirection: 'column',
            alignItems:    'center',
            gap:           12,
            padding:       48,
            color:         textMuted,
            fontFamily:    "'Public Sans', sans-serif",
            fontSize:      '0.875rem',
          }}>
            <div style={{
              width:       28,
              height:      28,
              border:      '2px solid rgba(31, 63, 168,0.3)',
              borderTop:   '2px solid #1F3FA8',
              borderRadius: '50%',
              animation:   'spin 1s linear infinite',
            }} />
            Loading certificates…
          </div>
        )}

        {/* Fetch error */}
        {!loading && fetchError && (
          <div style={{
            background:   '#FAEFEE',
            border:       '1px solid rgba(178, 51, 43,0.3)',
            borderLeft:   '4px solid #B2332B',
            borderRadius: 12,
            padding:      '16px 20px',
            fontFamily:   "'Public Sans', sans-serif",
            fontSize:     '0.875rem',
            color:        '#8C241E',
          }}>
            {fetchError}
          </div>
        )}

        {/* Empty state */}
        {!loading && !fetchError && certs.length === 0 && (
          <div style={{
            background:   emptyBg,
            borderRadius: 16,
            border:       emptyBorder,
            boxShadow:    isDark ? '0 4px 24px rgba(0, 0, 0,0.4)' : '0 4px 24px rgba(0, 0, 0,0.06)',
            padding:      '48px 40px',
            textAlign:    'center',
          }}>
            <p style={{ fontSize: '2.5rem', marginBottom: 16 }}>🎓</p>
            <p style={{
              fontFamily:   "'Literata', Georgia, serif",
              fontSize:     '1.25rem',
              color:        textPrimary,
              marginBottom: 8,
            }}>
              No certificates yet
            </p>
            <p style={{
              fontFamily: "'Public Sans', sans-serif",
              fontSize:   '0.875rem',
              color:      emptyMuted,
              lineHeight: 1.6,
              maxWidth:   380,
              margin:     '0 auto',
            }}>
              Complete a Defence Simulator session with a score of 7/10 or above to earn your first certificate.
            </p>
          </div>
        )}

        {/* Certificate list */}
        {!loading && !fetchError && certs.length > 0 && (
          <>
            <p style={{
              fontFamily:   "'Public Sans', 'Courier New', monospace",
              fontSize:     '0.7rem',
              color:        countText,
              letterSpacing: '0.6px',
              textTransform: 'uppercase',
              marginBottom: 16,
            }}>
              {certs.length} certificate{certs.length !== 1 ? 's' : ''} earned
            </p>
            {certs.map(cert => (
              <CertRow
                key={cert.id}
                cert={cert}
                onDownload={() => setActiveCert({ defenseSessionId: cert.defense_session_id, topic: cert.topic_title })}
                isDark={isDark}
              />
            ))}
          </>
        )}

        <CertificateDownloadModal
          isOpen={activeCert !== null}
          onClose={() => setActiveCert(null)}
          defenseSessionId={activeCert?.defenseSessionId ?? ''}
        />

        <style>{`
          @keyframes card-enter {
            from { opacity: 0; transform: translateY(12px); }
            to   { opacity: 1; transform: translateY(0); }
          }
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    </div>
  )
}
