import { useState } from 'react'
import PublicLayout from '../components/PublicLayout'
import { useHumanCheck } from '../components/useHumanCheck'

const SUBJECTS = ['General Question', 'Bug Report', 'Feature Request', 'Billing Issue', 'Partnership', 'Other']

export default function Contact() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: 'General Question',
    message: '',
  })
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { humanCheck, getHuman } = useHumanCheck()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSent(false)
    setLoading(true)
    try {
      const res = await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'contact', ...formData, human: await getHuman() }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Something went wrong. Please try again.')
        return
      }
      setSent(true)
      setFormData({ name: '', email: '', subject: 'General Question', message: '' })
    } catch {
      setError('Network error. Please check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  const set = (field) => (e) => setFormData(f => ({ ...f, [field]: e.target.value }))

  return (
    <PublicLayout>
      <section className="fy-wrap" style={{ paddingBlock: '64px 88px' }}>
        <h1 className="fy-h1">Contact</h1>
        <p className="fy-lead" style={{ margin: '14px 0 40px' }}>
          Stuck, charged wrongly, or found a bug? Send a message and we reply within 24 hours on weekdays.
        </p>

        <div className="ac-contact">
          <form onSubmit={handleSubmit} className="fy-card" style={{ padding: 28, display: 'grid', gap: 18 }}>
            <div className="fy-field">
              <label htmlFor="contact-name">Full name</label>
              <input id="contact-name" className="fy-input" type="text" autoComplete="name" required value={formData.name} onChange={set('name')} />
            </div>
            <div className="fy-field">
              <label htmlFor="contact-email">Email</label>
              <input id="contact-email" className="fy-input" type="email" autoComplete="email" required value={formData.email} onChange={set('email')} />
            </div>
            <div className="fy-field">
              <label htmlFor="contact-subject">What is it about?</label>
              <select id="contact-subject" className="fy-input" value={formData.subject} onChange={set('subject')}>
                {SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="fy-field">
              <label htmlFor="contact-message">Message</label>
              <textarea id="contact-message" className="fy-input" rows={6} required value={formData.message} onChange={set('message')} />
            </div>
            {humanCheck}
            {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
            {sent && <p className="fy-note fy-note--good" role="status">Message sent. We will reply to your email.</p>}
            <button type="submit" className="fy-btn fy-btn--blue" disabled={loading}>{loading ? 'Sending…' : 'Send message'}</button>
          </form>

          <dl>
            <div><dt>Email</dt><dd><a className="fy-link" href="mailto:hello@fypro.com.ng">hello@fypro.com.ng</a></dd></div>
            <div><dt>WhatsApp channel</dt><dd><a className="fy-link" href="https://whatsapp.com/channel/0029VbCzsDVISTkPF0JrxO14" target="_blank" rel="noopener noreferrer">FYPro Student Community</a></dd></div>
            <div><dt>X</dt><dd><a className="fy-link" href="https://x.com/fypro_app" target="_blank" rel="noopener noreferrer">@fypro_app</a></dd></div>
            <div><dt>TikTok</dt><dd><a className="fy-link" href="https://www.tiktok.com/@fyproapp" target="_blank" rel="noopener noreferrer">@fyproapp</a></dd></div>
          </dl>
        </div>
      </section>
    </PublicLayout>
  )
}
