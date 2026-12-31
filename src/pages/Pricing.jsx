import { useState, useEffect } from 'react'
import { usePaystackCheckout } from '../hooks/usePaystackCheckout'
import { supabase } from '../lib/supabase'
import PublicLayout from '../components/PublicLayout'
import PaymentFailedBanner from '../components/PaymentFailedBanner'
import Faq from '../components/Faq'
import HelperCode from '../components/HelperCode'
import { PLANS } from '../data/plans'

const QUESTIONS = [
  { q: 'What counts as one project?',        a: 'One final year topic, from start to finish. You can start a new project at any time and your plan still applies.' },
  { q: 'Can I upgrade later?',               a: 'Yes. If you have the Student Plan, the Defence Plan costs ₦1,500 more. Paystack shows that amount before you confirm.' },
  { q: 'How can I pay?',                     a: 'With a Nigerian debit card, bank transfer or USSD, through Paystack.' },
  { q: 'I paid but nothing unlocked',        a: 'Open your dashboard and choose “Paid but access not unlocked?” near your plan, or email hello@fypro.com.ng with your payment reference.' },
  { q: 'Can I get a refund?',                a: 'If a technical fault on our side kept you from something you paid for, email hello@fypro.com.ng within 48 hours. The Terms of Service list the full conditions.' },
]

export default function Pricing() {
  const { handlePay, paying, payError, waiting, blockInfo, failedPayment, retryFailedPayment, setFailedPayment } = usePaystackCheckout()
  const [isUpgrader, setIsUpgrader] = useState(false)
  const mainPlan = isUpgrader ? 'defense_pack' : 'student_pack'

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      supabase
        .from('user_entitlements')
        .select('paid_features')
        .eq('user_id', user.id)
        .maybeSingle()
        .then(({ data }) => {
          const features = Array.isArray(data?.paid_features) ? data.paid_features : []
          setIsUpgrader(features.includes('student_pack') && !features.includes('defense_pack'))
        })
    })
  }, [])

  function buyLabel(plan) {
    if (paying === plan.id) return 'Opening Paystack…'
    if (plan.id === 'defense_pack' && isUpgrader) return `Upgrade for ${plan.upgradePrice}`
    return `Get the ${plan.name}`
  }

  return (
    <PublicLayout>
      <section className="lp-section lp-section--tint">
        <div className="fy-wrap">
          <h1 className="fy-h1">Pay once. Finish the project.</h1>
          <p className="fy-lead" style={{ margin: '14px 0 40px' }}>No subscription. Start free and upgrade when you need more.</p>

          {failedPayment && (
            <div style={{ marginBottom: 28 }}>
              <PaymentFailedBanner
                tier={failedPayment.tier}
                reference={failedPayment.reference}
                reason={failedPayment.reason}
                onRetry={retryFailedPayment}
                onDismiss={() => setFailedPayment(null)}
              />
            </div>
          )}

          {waiting && <p className="fy-note" role="status" style={{ marginBottom: 28 }}>{waiting}</p>}

          <HelperCode />
          <div className="lp-plans">
            {PLANS.map(plan => {
              const upgrading = plan.id === 'defense_pack' && isUpgrader
              return (
                <div key={plan.id} className={`lp-plan${plan.id === mainPlan ? ' lp-plan--main' : ''}`}>
                  <h2 className="fy-h3">{plan.name}</h2>
                  <p className="lp-plan__price">
                    {upgrading ? <>{plan.upgradePrice}<s>{plan.price}</s></> : plan.price}
                  </p>
                  <p className="lp-plan__note">{upgrading ? 'Upgrade from your Student Plan' : plan.note}</p>
                  <ul>{plan.includes.map(line => <li key={line}>{line}</li>)}</ul>
                  {plan.id === 'free' ? (
                    <a href="/signup" className="fy-btn fy-btn--line">Start free</a>
                  ) : (
                    <button type="button" className={`fy-btn ${plan.id === mainPlan ? 'fy-btn--white' : 'fy-btn--line'}`} disabled={paying === plan.id} onClick={() => handlePay(plan.id)}>
                      {buyLabel(plan)}
                    </button>
                  )}
                  {blockInfo?.tier === plan.id && (
                    <p className="fy-note" role="status" style={{ marginTop: 14 }}>{blockInfo.message}</p>
                  )}
                </div>
              )
            })}
          </div>
          {payError && <p className="fy-note fy-note--bad" role="alert" style={{ marginTop: 20 }}>{payError}</p>}
        </div>
      </section>

      <section className="lp-section">
        <div className="fy-wrap lp-faq">
          <h2 className="fy-h2">Paying and refunds</h2>
          <Faq items={QUESTIONS} />
        </div>
      </section>
    </PublicLayout>
  )
}
