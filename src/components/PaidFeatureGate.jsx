import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { usePaidFeatures } from '../hooks/usePaidFeatures'
import { usePaystackCheckout } from '../hooks/usePaystackCheckout'
import { trackEvent } from '../lib/analytics'
import PaymentFailedBanner from './PaymentFailedBanner'
import Spinner from './Spinner'
import HelperCode from './HelperCode'

const OFFERS = {
  student_pack: {
    title: 'Get your draft reviewed',
    price: '₦2,000',
    button: 'Get the Student Plan',
    points: ['A likely grade and what to fix first', 'Five questions your panel could ask, from your own work', '10 full reviews, 40 AI Supervisor checks and 10 sets of defence slides', 'The Literature Map, with real papers on your topic'],
  },
  defense_pack: {
    title: 'Practise your defence out loud',
    price: '₦3,500',
    button: 'Get the Defence Plan',
    points: ['Three examiners who question your own project', 'Follow-up questions based on what you answer', 'A score and the weak answers to work on', 'Everything in the Student Plan'],
  },
}

function hasAccess(requiredPack, hasPaidFeature) {
  // express_defense is no longer sold, but its buyers paid for the reviewer and the simulator.
  if (hasPaidFeature('defense_pack') || hasPaidFeature('express_defense')) return true
  return hasPaidFeature(requiredPack)
}

function UpgradeCard({ requiredPack, isUpgrader, checkout }) {
  const { handlePay, paying, verifying, payError, waiting, blockInfo, failedPayment, retryFailedPayment, setFailedPayment } = checkout
  const { pathname } = useLocation()

  useEffect(() => {
    trackEvent('paywall_shown', { pack: requiredPack, location: pathname })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- count each time the gate appears, once
  }, [])

  if (failedPayment) {
    return (
      <PaymentFailedBanner
        tier={failedPayment.tier} reference={failedPayment.reference} reason={failedPayment.reason}
        onRetry={retryFailedPayment} onDismiss={() => setFailedPayment(null)}
      />
    )
  }

  const offer = OFFERS[requiredPack]
  return (
    <div className="st-gate">
      <h1>{offer.title}</h1>
      <ul>{offer.points.map(point => <li key={point}>{point}</li>)}</ul>
      <div className="st-gate__pay">
        <p className="st-gate__price">
          <b>{isUpgrader ? '₦1,500' : offer.price}</b>
          <span>{isUpgrader ? 'You already have the Student Plan, so you only pay the difference.' : 'You pay once. It is not a subscription.'}</span>
        </p>
        <HelperCode />
        {payError && <p className="fy-note fy-note--bad" role="alert">{payError}</p>}
        {waiting && <p className="fy-note" role="status">{waiting}</p>}
        {blockInfo
          ? <p className="fy-note">{blockInfo.message}</p>
          : (
            <button type="button" className="fy-btn fy-btn--blue fy-btn--large fy-btn--wide" onClick={() => handlePay(requiredPack)} disabled={!!paying || verifying}>
              {verifying ? 'Checking your payment…' : paying ? 'Opening Paystack…' : offer.button}
            </button>
          )}
        <p className="fy-small">Card, bank transfer or USSD, through Paystack.</p>
      </div>
    </div>
  )
}

export default function PaidFeatureGate({ requiredPack, children, fallback }) {
  const { hasPaidFeature, loading } = usePaidFeatures()
  const { pathname, search } = useLocation()
  const checkout = usePaystackCheckout({ loginReturnUrl: pathname + search })

  if (loading) return <div className="st-working" style={{ color: 'var(--blue)' }}><Spinner size={34} /></div>
  if (hasAccess(requiredPack, hasPaidFeature)) return children
  return fallback ?? (
    <UpgradeCard requiredPack={requiredPack} isUpgrader={requiredPack === 'defense_pack' && hasPaidFeature('student_pack')} checkout={checkout} />
  )
}
