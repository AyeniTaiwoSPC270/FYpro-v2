import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { trackEvent } from '../lib/analytics'
import { helperCode } from '../lib/helperCode'

export function resolveFailurePayload(data, { tier, reference }) {
  if (!data) return null
  if (data.status === 'success' || data.status === 'already_processed') return null
  if (data.status === 'failed') return { tier, reference, reason: data.reason || null }
  if (data.status === 'pending' || data.status === 'not_found') return null
  // Must match the literal string api/payments.js's handleVerify returns for a
  // KNOWN_REJECTION (see api/payments.js:347) — if that message ever changes,
  // update this check too, or genuine declines will silently stop being detected.
  if (data.error === 'Payment could not be verified') return { tier, reference, reason: data.reason || null }
  return null
}

export const WAITING_MESSAGE = 'We have not received your payment yet. If you paid, your plan will switch on by itself once Paystack confirms it. If you did not pay, you can try again.'

export function usePaystackCheckout({ loginReturnUrl = '/pricing' } = {}) {
  const navigate = useNavigate()
  const [paying, setPaying] = useState(null)
  const [verifying, setVerifying] = useState(false)
  const [payError, setPayError] = useState(null)
  const [waiting, setWaiting] = useState(null)
  const [blockInfo, setBlockInfo] = useState(null)
  const [failedPayment, setFailedPayment] = useState(null)
  const pollingIntervalRef = useRef(null)
  const isInitiatingRef   = useRef(false)

  const stopPolling = useCallback(() => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current)
      pollingIntervalRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => stopPolling()
  }, [stopPolling])

  const loadScript = useCallback(() => {
    if (document.getElementById('paystack-inline-js')) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.id = 'paystack-inline-js'
      script.src = 'https://js.paystack.co/v1/inline.js'
      script.onload = resolve
      script.onerror = () => reject(new Error('Failed to load Paystack script'))
      document.head.appendChild(script)
    })
  }, [])

  // The check every 3 seconds and closing the window can both report the same decline.
  const declinedRef = useRef(null)
  const declined = useCallback((failure) => {
    if (declinedRef.current !== failure.reference) trackEvent('payment_failed', { tier: failure.tier })
    declinedRef.current = failure.reference
    setFailedPayment(failure)
  }, [])

  const handlePay = useCallback(async (tier) => {
    if (isInitiatingRef.current) return
    isInitiatingRef.current = true
    setPayError(null)
    setBlockInfo(null)
    setWaiting(null)

    const [{ data: authData, error: authError }, { data: sessionData }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.auth.getSession(),
    ])
    if (authError || !authData?.user) {
      isInitiatingRef.current = false
      navigate(`/login?returnUrl=${loginReturnUrl}`)
      return
    }
    const user        = authData.user
    const accessToken = sessionData?.session?.access_token || ''

    const { data: entitlements } = await supabase
      .from('user_entitlements')
      .select('paid_features')
      .eq('user_id', user.id)
      .single()

    const currentFeatures = Array.isArray(entitlements?.paid_features) ? entitlements.paid_features : []
    const hasDefense = currentFeatures.includes('defense_pack')
    const hasStudent = currentFeatures.includes('student_pack')

    if (hasDefense) {
      isInitiatingRef.current = false
      setBlockInfo({
        tier,
        message: "You're already on the Defence Plan. Everything is unlocked.",
      })
      return
    }

    if (hasStudent && tier === 'student_pack') {
      isInitiatingRef.current = false
      setBlockInfo({
        tier: 'student_pack',
        message: "You already have the Student Plan. Upgrade to Defence Plan to unlock the Defence Simulator.",
      })
      return
    }

    let pendingReference = null
    setPaying(tier)
    try {
      await loadScript()

      const res = await fetch('/api/payments?action=initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ tier, helper_code: helperCode() || undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to initiate payment')
      pendingReference = data.reference

      const handler = window.PaystackPop.setup({
        key: data.publicKey,
        email: data.email || user.email,
        amount: data.amount_kobo,
        ref: data.reference,
        currency: 'NGN',
        onSuccess: async (transaction) => {
          stopPolling()
          isInitiatingRef.current = false
          setPaying(null)
          setVerifying(true)
          try {
            const { data: { session: vSession } } = await supabase.auth.getSession()
            const vRes = await fetch('/api/payments?action=verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(vSession?.access_token ? { Authorization: `Bearer ${vSession.access_token}` } : {}),
              },
              body: JSON.stringify({ reference: transaction.reference }),
            })
            const vData = await vRes.json()
            if (vRes.ok && ['success', 'already_processed', 'pending'].includes(vData.status)) {
              navigate(`/payment-success?reference=${transaction.reference}`)
            } else {
              setPayError('Payment received but verification failed. Please contact support.')
            }
          } catch {
            setPayError('Payment received but verification failed. Please contact support.')
          } finally {
            setVerifying(false)
          }
        },
        onCancel: () => {
          isInitiatingRef.current = false
          setPaying(null)
        },
        onClose: () => {
          stopPolling()
          isInitiatingRef.current = false
          setPaying(null)
          if (pendingReference) {
            supabase.auth.getSession().then(({ data: { session: cSession } }) => {
              fetch('/api/payments?action=verify', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(cSession?.access_token ? { Authorization: `Bearer ${cSession.access_token}` } : {}),
                },
                body: JSON.stringify({ reference: pendingReference }),
              })
              .then(res => res.json())
              .then(data => {
                if (data.status === 'success' || data.status === 'already_processed') {
                  navigate(`/payment-success?reference=${pendingReference}`)
                  return
                }
                const failure = resolveFailurePayload(data, { tier, reference: pendingReference })
                if (failure) declined(failure)
                else {
                  if (data.status === 'pending') setWaiting(WAITING_MESSAGE)
                  trackEvent('payment_closed', { tier })
                }
              })
              .catch(() => {})
            })
          }
        },
      })
      trackEvent('payment_initiated', { tier })
      handler.openIframe()

      pollingIntervalRef.current = setInterval(async () => {
        try {
          const pollRes = await fetch(`/api/payments?action=check-status&reference=${pendingReference}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          })
          const pollData = await pollRes.json()
          if (pollData.status === 'success') {
            stopPolling()
            navigate(`/payment-success?reference=${pendingReference}`)
          } else if (pollData.status === 'failed') {
            stopPolling()
            const failure = resolveFailurePayload(pollData, { tier, reference: pendingReference })
            if (failure) declined(failure)
          }
        } catch {
          // keep polling
        }
      }, 3000)

    } catch (err) {
      isInitiatingRef.current = false
      setPaying(null)
      setPayError(err.message)
    }
  }, [navigate, loginReturnUrl, loadScript, stopPolling, declined])

  const retryFailedPayment = useCallback(() => {
    if (!failedPayment?.tier) return
    const tier = failedPayment.tier
    setFailedPayment(null)
    handlePay(tier)
  }, [failedPayment, handlePay])

  return {
    handlePay, paying, verifying, payError, waiting, blockInfo, setBlockInfo,
    failedPayment, setFailedPayment, retryFailedPayment,
  }
}
