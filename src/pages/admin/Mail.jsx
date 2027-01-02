import { useState } from 'react'
import { Section } from './parts'

const SIGN = '\n\nTaiwo, FYPro'
const STARTS = {
  blank: { label: 'Blank', subject: '', message: '' },
  payment: {
    label: 'Payment did not go through',
    subject: 'Your FYPro payment',
    message: `Hi,\n\nI saw that your payment did not go through. If money left your account, reply with the receipt and I will sort it out. If not, you can try again any time. Your work is saved.${SIGN}`,
  },
  hello: {
    label: 'Ask how it is going',
    subject: 'How is your project going?',
    message: `Hi,\n\nThank you for trying FYPro. Was anything confusing or not working? Reply and tell me, I read every message.${SIGN}`,
  },
  fixed: {
    label: 'A problem is fixed',
    subject: 'We fixed the problem you had',
    message: `Hi,\n\nThe problem you had on FYPro is fixed. Please reload the page and try again, and reply if it still happens.${SIGN}`,
  },
}
const EMPTY = { to: '', subject: '', message: '' }

// One email to one person, from hello@fypro.com.ng. Replies arrive wherever hello@ is forwarded.
export default function Mail({ token }) {
  const [form, setForm] = useState(EMPTY)
  const [start, setStart] = useState('blank')
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const field = name => ({ id: `mail-${name}`, className: 'fy-input', value: form[name], required: true, disabled: busy, onChange: e => { setForm(f => ({ ...f, [name]: e.target.value })); setChecking(false); setNote(null) } })

  function choose(e) {
    const { subject, message } = STARTS[e.target.value]
    setStart(e.target.value)
    setForm(f => ({ ...f, subject, message }))
    setChecking(false)
    setNote(null)
  }

  async function submit(e) {
    e.preventDefault()
    if (!checking) { setChecking(true); return }
    setBusy(true)
    setNote(null)
    try {
      const res = await fetch('/api/admin?action=send-email', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const got = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(got.error || 'Please try again.')
      setNote({ good: true, text: `Sent to ${form.to}.` })
      setForm(EMPTY)
      setStart('blank')
    } catch (err) {
      setNote({ good: false, text: err.message })
    }
    setChecking(false)
    setBusy(false)
  }

  return (
    <Section title="Write to one person" note="It goes from hello@fypro.com.ng in the FYPro email design. To email everyone, use /broadcast in your Telegram bot.">
      <form className="adm-actions" onSubmit={submit}>
        <div className="fy-field"><label htmlFor="mail-to">To</label><input {...field('to')} type="email" maxLength={200} autoComplete="off" /></div>
        <div className="fy-field">
          <label htmlFor="mail-start">Start from</label>
          <select id="mail-start" className="fy-input" value={start} onChange={choose} disabled={busy}>
            {Object.entries(STARTS).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
          </select>
        </div>
        <div className="fy-field"><label htmlFor="mail-subject">Subject</label><input {...field('subject')} maxLength={150} /></div>
        <div className="fy-field"><label htmlFor="mail-message">Message</label><textarea {...field('message')} maxLength={5000} rows={10} /></div>
        {note && <p className={`fy-note${note.good ? '' : ' fy-note--bad'}`} role={note.good ? 'status' : 'alert'}>{note.text}</p>}
        {checking && !busy && <p className="fy-note" role="status">Read it once more. It goes to {form.to} and cannot be taken back.</p>}
        <button className="fy-btn fy-btn--blue" disabled={busy}>{busy ? 'Sending' : checking ? 'Yes, send it' : 'Send'}</button>
      </form>
    </Section>
  )
}
