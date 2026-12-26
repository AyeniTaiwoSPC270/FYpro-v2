import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchMyCertificates } from '../../lib/certificate'
import CertificateDownloadModal from '../../components/defense/CertificateDownloadModal'
import AccountLayout from '../../features/account/AccountLayout'

const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export default function MyCertificates() {
  const [certs, setCerts] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [downloading, setDownloading] = useState(null)

  useEffect(() => {
    fetchMyCertificates()
      .then(data => { setFailed(false); setCerts(data) })
      .catch(() => setFailed(true))
  }, [attempt])

  return (
    <AccountLayout title="My certificates" intro="You get one each time you score 7 or more out of 10 in the Defence Simulator.">
      {failed ? (
        <div className="fy-note fy-note--bad fy-error" style={{ marginTop: 24 }}>
          <p>Your certificates did not load.</p>
          <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setAttempt(a => a + 1)}>Try again</button>
        </div>
      ) : !certs ? (
        <div className="skeleton-shimmer" style={{ height: 180, marginTop: 24, borderRadius: 24 }} aria-hidden="true" />
      ) : certs.length === 0 ? (
        <section className="ac-card">
          <h2 className="fy-h3">None yet</h2>
          <p className="ac-intro">Finish a defence with a score of 7 or more and it will be here.</p>
          <Link to="/dashboard" className="fy-btn fy-btn--blue" style={{ marginTop: 18 }}>Go to my projects</Link>
        </section>
      ) : (
        <section className="ac-card">
          {certs.map(c => (
            <div key={c.defense_session_id} className="ac-row">
              <p><b>{c.topic_title}</b>{Number(c.score)}/10 on {day(c.issued_at)}<br />{c.certificate_number ? <Link to={`/verify/${c.certificate_number}`} className="fy-link">{c.certificate_number}</Link> : 'Download it to get its number'}</p>
              <button type="button" className="fy-btn fy-btn--line" onClick={() => setDownloading(c.defense_session_id)}>Download</button>
            </div>
          ))}
        </section>
      )}
      <CertificateDownloadModal isOpen={downloading !== null} onClose={() => { setDownloading(null); setAttempt(a => a + 1) }} defenseSessionId={downloading ?? ''} />
    </AccountLayout>
  )
}
