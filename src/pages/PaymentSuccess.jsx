import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { trackPayment } from '../lib/analytics'
import { keepHelperCode } from '../lib/helperCode'
import AuthLayout from '../components/AuthLayout'
import PaymentFailedBanner from '../components/PaymentFailedBanner'

const TIERS = {
  student_pack:         { name: 'Student Plan', opens: 'The Literature Map is open, with more drafts, checks and Project Reviewer reviews.' },
  defense_pack:         { name: 'Defence Plan', opens: 'The Defence Simulator is open, along with everything in the Student Plan.' },
  defense_pack_upgrade: { name: 'Defence Plan', opens: 'The Defence Simulator is open, along with everything in the Student Plan.' },
  express_defense:      { name: 'Defence access', opens: 'The Defence Simulator and Project Reviewer are open.' },
  project_reset:        { name: 'New project', opens: 'You can start a new project from your dashboard.' },
}

export default function PaymentSuccess() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const reference = searchParams.get('reference') || 'Unknown'
  const [tier, setTier] = useState(null)
  const [verifying, setVerifying] = useState(true)
  const [failed, setFailed] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [failReason, setFailReason] = useState(null)

  useEffect(() => {
    let cancelled = false
    async function verifyPayment() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const res = await fetch('/api/payments?action=verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({ reference }),
        })
        const data = await res.json()
        if (!res.ok) {
          if (!cancelled) {
            setFailReason(data.reason || null)
            setFailed(true)
            setVerifying(false)
          }
          return
        }
        if (!cancelled) {
          if (data.status === 'pending') {
            setWaiting(true)
            setVerifying(false)
            return
          }
          if (['success', 'already_processed'].includes(data.status)) {
            trackPayment(reference, data.tier)
            keepHelperCode('') // used, so it doesn't count again by itself
          }
          setTier(data.tier)
          // Invalidate entitlement cache so usePaidFeatures re-fetches on next mount.
          window.dispatchEvent(new Event('fypro_entitlements_updated'))
        }
      } catch {
        if (!cancelled) {
          setFailed(true)
          setVerifying(false)
        }
        return
      }
      if (!cancelled) setVerifying(false)
    }
    verifyPayment()
    return () => { cancelled = true }
  }, [reference])

  if (verifying) return <AuthLayout title="Checking your payment…" intro="This usually takes a few seconds." />

  if (failed) {
    return (
      <div className="fy-page fy-auth">
        <PaymentFailedBanner tier={null} reference={reference} reason={failReason} onRetry={() => navigate('/pricing')} />
      </div>
    )
  }

  if (waiting) {
    return (
      <AuthLayout
        title="We are waiting for your payment" intro="Paystack has not confirmed it yet. If you paid, your plan will switch on by itself once it does."
        below={<>Money left your account and still no plan? <Link to="/contact" className="fy-link">Contact us</Link> with this reference: <span style={{ overflowWrap: 'anywhere' }}>{reference}</span></>}
      >
        <button type="button" className="fy-btn fy-btn--blue fy-btn--wide" onClick={() => window.location.reload()}>Check again</button>
      </AuthLayout>
    )
  }

  const bought = TIERS[tier] ?? { name: 'Your plan', opens: 'Everything you paid for is open.' }
  return (
    <AuthLayout
      title="Payment received" intro={bought.opens}
      below={<>Something not right? <Link to="/contact" className="fy-link">Contact us</Link> with the reference above.</>}
    >
      <dl className="fy-small" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 20px', marginBottom: 24 }}>
        <dt className="fy-muted">Plan</dt><dd style={{ margin: 0, fontWeight: 600 }}>{bought.name}</dd>
        <dt className="fy-muted">Reference</dt><dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{reference}</dd>
      </dl>
      <Link to="/dashboard" className="fy-btn fy-btn--blue fy-btn--wide">Go to my projects</Link>
    </AuthLayout>
  )
}
