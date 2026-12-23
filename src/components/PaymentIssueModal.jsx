import { useState } from 'react'
import { useUser } from '../hooks/useUser'
import ApiErrorBox from './ApiErrorBox'
import Dialog from './Dialog'

// Paystack references: alphanumeric + hyphens/underscores, 8-100 chars, no spaces
const REF_PATTERN = /^[A-Za-z0-9_-]{8,100}$/

export default function PaymentIssueModal({ isOpen, onClose, initialRef = '' }) {
  const { session } = useUser()

  const [transactionRef, setTransactionRef] = useState(initialRef)
  const [description, setDescription]       = useState('')
  const [isSubmitting, setIsSubmitting]     = useState(false)
  const [error, setError]                   = useState(null)
  const [submitted, setSubmitted]           = useState(false)

  if (!isOpen) return null

  function handleClose() {
    if (isSubmitting) return
    setTransactionRef(initialRef)
    setDescription('')
    setError(null)
    setSubmitted(false)
    onClose()
  }

  async function handleSubmit() {
    const ref = transactionRef.trim()
    if (!ref) {
      setError('Enter your payment reference.')
      return
    }
    if (!REF_PATTERN.test(ref)) {
      setError('That reference does not look right. It has no spaces and at least 8 letters or numbers, like T680234567890.')
      return
    }
    setError(null)
    setIsSubmitting(true)
    try {
      const res = await fetch('/api/admin?action=report-payment-issue', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ transactionRef: ref, description }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'That did not send. Please try again.')
      setSubmitted(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <Dialog title="We have your report" onClose={handleClose}>
        <p>We check each one by hand against Paystack and open your plan if the payment is there.</p>
        <div className="fy-dialog__row"><button type="button" className="fy-btn fy-btn--blue" onClick={handleClose}>Done</button></div>
      </Dialog>
    )
  }

  return (
    <Dialog title="Paid but nothing opened?" onClose={handleClose}>
      <p>Send us your payment reference. It is in the email Paystack sent you.</p>
      <div className="st-form" style={{ marginTop: 20 }}>
        <div className="fy-field">
          <label htmlFor="issue-ref">Payment reference</label>
          <input id="issue-ref" className="fy-input" value={transactionRef} onChange={e => setTransactionRef(e.target.value)} placeholder="T680234567890" />
        </div>
        <div className="fy-field">
          <label htmlFor="issue-text">What happened (optional)</label>
          <textarea id="issue-text" className="fy-input" rows={3} value={description} onChange={e => setDescription(e.target.value.slice(0, 200))} />
        </div>
        <ApiErrorBox error={error} />
      </div>
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={handleClose} disabled={isSubmitting}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={handleSubmit} disabled={isSubmitting}>{isSubmitting ? 'Sending…' : 'Send'}</button>
      </div>
    </Dialog>
  )
}
