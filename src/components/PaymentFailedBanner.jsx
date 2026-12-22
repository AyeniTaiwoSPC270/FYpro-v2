import { useState } from 'react'
import PaymentIssueModal from './PaymentIssueModal'

const TIERS = {
  student_pack:         'Student Plan, ₦2,000',
  defense_pack:         'Defence Plan, ₦3,500',
  defense_pack_upgrade: 'Defence Plan upgrade, ₦1,500',
}

export default function PaymentFailedBanner({ tier, reference, reason, onRetry, onDismiss }) {
  const [issueOpen, setIssueOpen] = useState(false)
  return (
    <div className="fy-dialog" style={{ margin: '0 auto' }} role="alert">
      <h2 className="fy-h3">That payment did not go through</h2>
      <p>{reason ? `Your bank said: ${reason}.` : 'Your bank or Paystack stopped it.'} If your account shows a debit, report it below and we will check it.</p>
      <p className="fy-note">
        {TIERS[tier] && <>{TIERS[tier]}<br /></>}
        Reference: {reference}
      </p>
      <div className="fy-dialog__row">
        {onDismiss && <button type="button" className="fy-btn fy-btn--quiet" onClick={onDismiss}>Close</button>}
        <button type="button" className="fy-btn fy-btn--line" onClick={() => setIssueOpen(true)}>I was debited</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={onRetry}>Try again</button>
      </div>
      <PaymentIssueModal isOpen={issueOpen} onClose={() => setIssueOpen(false)} initialRef={reference} />
    </div>
  )
}
