import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'

const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

function Lookup() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  return (
    <AuthLayout title="Check a certificate" intro="Type the number printed on it.">
      <form onSubmit={e => { e.preventDefault(); navigate(`/verify/${encodeURIComponent(value.trim())}`) }} style={{ display: 'grid', gap: 16 }}>
        <div className="fy-field">
          <label htmlFor="cert-number">Certificate number</label>
          <input id="cert-number" className="fy-input" type="text" placeholder="FYP-2026-000123" autoCapitalize="characters" value={value} onChange={e => setValue(e.target.value)} />
        </div>
        <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={!value.trim()}>Check it</button>
      </form>
    </AuthLayout>
  )
}

function Result({ number }) {
  const [state, setState] = useState('loading')   // loading | valid | missing | error
  const [cert, setCert] = useState(null)

  useEffect(() => {
    let gone = false
    fetch(`/api/certificate?action=verify&cert=${encodeURIComponent(number)}`)
      .then(async res => {
        const data = await res.json()
        if (gone) return
        if (res.status === 404 || (res.ok && !data.valid)) setState('missing')
        else if (!res.ok) setState('error')
        else { setCert(data.certificate); setState('valid') }
      })
      .catch(() => { if (!gone) setState('error') })
    return () => { gone = true }
  }, [number])

  const another = <Link to="/verify" className="fy-link">Check another number</Link>
  if (state === 'loading') return <AuthLayout title="Checking…" intro={number} />
  if (state === 'error') return <AuthLayout title="We could not check it" intro="FYPro did not answer. Reload the page in a moment." below={another} />
  if (state === 'missing') {
    return (
      <AuthLayout title="No certificate with that number" intro={`We have not issued ${number}. Check the number on the certificate again.`} below={<>Think this is a mistake? <a href="mailto:hello@fypro.com.ng" className="fy-link">hello@fypro.com.ng</a></>}>
        <Link to="/verify" className="fy-btn fy-btn--blue fy-btn--wide">Check another number</Link>
      </AuthLayout>
    )
  }
  const rows = [
    ['Name', cert.recipient_name],
    ['Topic', cert.topic_title],
    ['Department', [cert.department, cert.faculty].filter(Boolean).join(', ')],
    ['Score', `${cert.score}/10`],
    ['Date', day(cert.issued_at)],
    ['Number', cert.certificate_number],
  ].filter(([, value]) => value)
  return (
    <AuthLayout wide title="This certificate is real" intro="FYPro issued it for a practice defence. It does not replace the school’s own defence." below={another}>
      <dl className="ac-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </AuthLayout>
  )
}

export default function VerifyCertificate() {
  const { certNumber } = useParams()
  return certNumber ? <Result key={certNumber} number={certNumber} /> : <Lookup />
}
