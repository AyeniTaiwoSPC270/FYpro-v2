import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { usePaidFeatures } from '../hooks/usePaidFeatures'
import { usePaystackCheckout } from '../hooks/usePaystackCheckout'
import { trackEvent } from '../lib/analytics'
import PaymentFailedBanner from './PaymentFailedBanner'

const FEATURE_META = {
  student_pack: {
    label: 'Student Pack',
    description:
      'Unlock the full FYPro workflow including Project Reviewer, ' +
      'the Literature Map, and more.',
    price: '₦2,000',
    buttonText: 'Unlock Student Pack',
  },
  defense_pack: {
    label: 'Defense Pack',
    description:
      'Project Reviewer and Defence Simulator are part of the Defense Pack. ' +
      'Get your project graded by AI and walk into your viva prepared.',
    price: '₦3,500',
    buttonText: 'Unlock Defense Pack',
  },
}

const UPGRADE_META = {
  defense_pack: {
    label: 'Defense Pack Upgrade',
    description:
      "You're on the Student Plan. Pay just ₦1,500 to unlock the Defense Simulator " +
      'and walk into your viva prepared.',
    price: '₦1,500',
    originalPrice: '₦3,500',
    buttonText: 'Upgrade to Defense Pack',
  },
}

function hasAccess(requiredPack, hasPaidFeature) {
  // express_defense is no longer sold, but its buyers paid for the reviewer and the simulator.
  if (hasPaidFeature('defense_pack') || hasPaidFeature('express_defense')) return true
  return hasPaidFeature(requiredPack)
}

const LOCK_PATH =
  'M208,80H168V56a40,40,0,0,0-80,0V80H48A16,16,0,0,0,32,96V208a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V96A16,16,0,0,0,208,80ZM104,56a24,24,0,0,1,48,0V80H104Zm104,152H48V96H208V208Zm-80-48a8,8,0,1,1-8-8A8,8,0,0,1,136,160Z'

function UpgradeCard({ requiredPack, isUpgrader, handlePay, paying, verifying, payError, blockInfo, setBlockInfo, failedPayment, retryFailedPayment, setFailedPayment }) {
  const { pathname } = useLocation()

  useEffect(() => {
    trackEvent('paywall_shown', { pack: requiredPack, location: pathname })
  }, [])

  const upgradeMeta = isUpgrader ? UPGRADE_META[requiredPack] : null
  const meta = upgradeMeta ?? FEATURE_META[requiredPack] ?? {
    label: requiredPack,
    description: 'This feature requires a paid upgrade.',
    price: '₦3,500',
    buttonText: 'Unlock Now',
  }

  const isLoading = paying === requiredPack || verifying

  if (failedPayment) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        padding: '32px 16px',
      }}>
        <PaymentFailedBanner
          tier={failedPayment.tier}
          reference={failedPayment.reference}
          reason={failedPayment.reason}
          onRetry={retryFailedPayment}
          onDismiss={() => setFailedPayment(null)}
        />
      </div>
    )
  }

  if (blockInfo) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        padding: '32px 16px',
      }}>
        <div style={{
          background: 'var(--bg-card)',
          borderRadius: '16px',
          border: '1px solid var(--border)',
          borderLeft: '4px solid #F59E0B',
          boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
          padding: '40px',
          maxWidth: '480px',
          width: '100%',
          textAlign: 'center',
          animation: 'pfg-enter 0.4s ease forwards',
        }}>
          <p style={{
            fontFamily: "'Inter', -apple-system, sans-serif",
            fontSize: '1.25rem',
            color: 'var(--text-primary)',
            marginBottom: '12px',
          }}>Already Unlocked</p>
          <p style={{
            fontFamily: "'Poppins', sans-serif",
            fontSize: '0.875rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.6,
            marginBottom: '24px',
          }}>{blockInfo.message}</p>
          <button
            onClick={() => setBlockInfo(null)}
            style={{
              padding: '10px 24px',
              background: 'transparent',
              color: 'var(--text-primary)',
              border: '1.5px solid var(--border-strong)',
              borderRadius: '12px',
              fontFamily: "'Poppins', sans-serif",
              fontWeight: 600,
              fontSize: '0.875rem',
              cursor: 'pointer',
            }}
          >
            Dismiss
          </button>
        </div>
        <style>{`@keyframes pfg-enter { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }`}</style>
      </div>
    )
  }

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '60vh',
      padding: '32px 16px',
    }}>
      <div style={{
        background: 'var(--bg-card)',
        borderRadius: '16px',
        border: '1px solid var(--border)',
        borderLeft: `4px solid ${isUpgrader ? '#16A34A' : '#0066FF'}`,
        boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
        padding: '40px',
        maxWidth: '480px',
        width: '100%',
        textAlign: 'center',
        animation: 'pfg-enter 0.4s ease forwards',
      }}>
        <div style={{
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          background: isUpgrader ? 'rgba(22, 163, 74, 0.08)' : 'rgba(0, 102, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px',
        }}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 256 256"
            fill={isUpgrader ? '#16A34A' : '#0066FF'}
            aria-hidden="true"
          >
            <path d={LOCK_PATH} />
          </svg>
        </div>

        {isUpgrader && (
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: 'rgba(22, 163, 74, 0.08)',
            border: '1px solid rgba(22, 163, 74, 0.25)',
            borderRadius: '999px',
            padding: '4px 12px',
            marginBottom: '16px',
          }}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#4ADE80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '0.7rem', color: '#4ADE80', letterSpacing: '0.04em' }}>
              Student Plan credit applied
            </span>
          </div>
        )}

        <p style={{
          fontFamily: "'Inter', -apple-system, sans-serif",
          fontSize: '1.5rem',
          color: 'var(--text-primary)',
          marginBottom: '12px',
          lineHeight: 1.3,
        }}>
          {meta.label} Required
        </p>

        <p style={{
          fontFamily: "'Poppins', sans-serif",
          fontSize: '0.875rem',
          color: 'var(--text-secondary)',
          lineHeight: 1.6,
          marginBottom: '24px',
        }}>
          {meta.description}
        </p>

        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          background: isUpgrader ? 'rgba(22, 163, 74, 0.06)' : 'rgba(0, 102, 255, 0.06)',
          border: `1px solid ${isUpgrader ? 'rgba(22, 163, 74, 0.2)' : 'rgba(0, 102, 255, 0.2)'}`,
          borderRadius: '999px',
          padding: '6px 16px',
          marginBottom: '24px',
        }}>
          <span style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '0.75rem',
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}>
            One-time
          </span>
          {isUpgrader && meta.originalPrice && (
            <span style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '0.875rem',
              color: 'var(--text-muted)',
              textDecoration: 'line-through',
            }}>
              {meta.originalPrice}
            </span>
          )}
          <span style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '1rem',
            fontWeight: 600,
            color: isUpgrader ? '#4ADE80' : 'var(--text-primary)',
          }}>
            {meta.price}
          </span>
        </div>

        {payError && (
          <p style={{
            fontFamily: "'Poppins', sans-serif",
            fontSize: '0.8125rem',
            color: 'var(--color-red)',
            marginBottom: '16px',
            padding: '10px 14px',
            background: 'var(--color-red-light)',
            border: '1px solid rgba(220, 38, 38, 0.2)',
            borderRadius: '8px',
          }}>
            {payError}
          </p>
        )}

        <button
          onClick={() => handlePay(requiredPack)}
          disabled={isLoading}
          style={{
            width: '100%',
            padding: '14px 24px',
            background: 'var(--color-green)',
            color: '#ffffff',
            border: 'none',
            borderRadius: '12px',
            fontFamily: "'Poppins', sans-serif",
            fontWeight: 600,
            fontSize: '0.9375rem',
            cursor: isLoading ? 'not-allowed' : 'pointer',
            opacity: isLoading ? 0.8 : 1,
            transition: 'all 0.2s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
          }}
          onMouseOver={e => {
            if (!isLoading) {
              e.currentTarget.style.background = '#15803d'
              e.currentTarget.style.boxShadow = '0 0 20px rgba(22, 163, 74, 0.35)'
            }
          }}
          onMouseOut={e => {
            if (!isLoading) {
              e.currentTarget.style.background = '#16A34A'
              e.currentTarget.style.boxShadow = 'none'
            }
          }}
        >
          {isLoading && (
            <span style={{
              width: '16px',
              height: '16px',
              border: '2px solid rgba(255,255,255,0.4)',
              borderTopColor: '#ffffff',
              borderRadius: '50%',
              display: 'inline-block',
              animation: 'pfg-spin 0.7s linear infinite',
              flexShrink: 0,
            }} />
          )}
          {verifying ? 'Verifying payment...' : paying ? 'Opening payment...' : meta.buttonText}
        </button>
      </div>

      <style>{`
        @keyframes pfg-enter {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes pfg-spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}

function Spinner() {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '60vh',
    }}>
      <div style={{
        width: 32,
        height: 32,
        border: '3px solid rgba(0, 102, 255, 0.2)',
        borderTopColor: '#0066FF',
        borderRadius: '50%',
        animation: 'pfg-spin 0.7s linear infinite',
      }} />
      <style>{`@keyframes pfg-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

export default function PaidFeatureGate({ requiredPack, children, fallback }) {
  const { hasPaidFeature, loading } = usePaidFeatures()
  const { pathname, search } = useLocation()
  const { handlePay, paying, verifying, payError, blockInfo, setBlockInfo, failedPayment, retryFailedPayment, setFailedPayment } = usePaystackCheckout({
    loginReturnUrl: pathname + search,
  })

  if (loading) return <Spinner />

  if (!hasAccess(requiredPack, hasPaidFeature)) {
    const isUpgrader = requiredPack === 'defense_pack' && hasPaidFeature('student_pack')
    return fallback ?? (
      <UpgradeCard
        requiredPack={requiredPack}
        isUpgrader={isUpgrader}
        handlePay={handlePay}
        paying={paying}
        verifying={verifying}
        payError={payError}
        blockInfo={blockInfo}
        setBlockInfo={setBlockInfo}
        failedPayment={failedPayment}
        retryFailedPayment={retryFailedPayment}
        setFailedPayment={setFailedPayment}
      />
    )
  }

  return children
}
