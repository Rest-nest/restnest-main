'use client'

import { Elements } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CheckoutCardForm from '@/components/CheckoutCardForm'
import styles from './guest.module.css'

type CardSetup = { state: 'card'; clientSecret: string; publishableKey: string }
type Result = CardSetup | { state: 'ready' | 'pending' | 'saved' | 'confirmed' | 'unavailable' }

export default function GuestInquiryFinalize({ reservationId, pending, returnedIntent, onSaved, onConfirmed, onClose, onHelp }: {
  reservationId: string
  pending: boolean
  returnedIntent: string | null
  onSaved: () => void
  onConfirmed: () => void
  onClose: () => void
  onHelp: () => void
}) {
  const [setup, setSetup] = useState<CardSetup | null>(null)
  const [verifiedIntent, setVerifiedIntent] = useState(returnedIntent)
  const [submitted, setSubmitted] = useState(pending)
  const [busy, setBusy] = useState(Boolean(returnedIntent))
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const running = useRef(false)
  const started = useRef(false)
  const stripe = useMemo(() => setup ? loadStripe(setup.publishableKey) : null, [setup])
  const showStatus = unavailable || submitted || Boolean(verifiedIntent)

  const request = useCallback(async (action: 'prepare' | 'submit' | 'status', setupIntentId?: string) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/guest/inquiry/finalize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reservationId, setupIntentId }),
      })
      const result = await response.json() as Result & { error?: string }
      if (!response.ok) {
        if (response.status === 409) {
          setVerifiedIntent(null)
          setSetup(null)
        }
        throw new Error(result.error || 'We could not check the booking. Please try again.')
      }
      if (result.state === 'card') setSetup(result)
      if (result.state === 'saved') onSaved()
      if (result.state === 'confirmed') onConfirmed()
      if (result.state === 'pending') {
        setVerifiedIntent(null)
        setSubmitted(true)
      }
      if (result.state === 'unavailable') setUnavailable(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not check the booking. Please try again.')
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [reservationId, onConfirmed, onSaved])

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (returnedIntent) void request('submit', returnedIntent)
    else if (!pending) void request('prepare')
  }, [pending, request, returnedIntent])

  useEffect(() => {
    heading.current?.focus()
  }, [showStatus])

  function stripeReturnUrl() {
    const url = new URL('/api/guest/inquiry/finalize', window.location.origin)
    url.searchParams.set('reservation', reservationId)
    return url.toString()
  }

  if (showStatus) {
    const title = unavailable ? 'Booking offer updated'
      : busy ? (verifiedIntent ? 'Saving your card' : 'Checking card status') : 'Card status pending'
    const description = unavailable ? 'Contact RestNest for the latest details.'
      : busy ? 'Please keep this page open while we check that your card was saved.'
        : 'Check whether your card was saved, or contact RestNest for help.'

    return <section className={`${styles.inquiryFinalize} ${styles.inquiryFinalizeStatus}`} aria-labelledby="inquiry-finalize-title">
      {busy ? <span className={styles.inquiryProgress} aria-hidden="true" /> : null}
      <h3 id="inquiry-finalize-title" ref={heading} tabIndex={-1}>{title}</h3>
      <p role="status" className={styles.paymentHint}>{description}</p>
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      {!busy ? <div className={styles.inquiryFinalizeActions}>
        {!unavailable ? <button type="button" className={styles.primaryAction} onClick={() => {
          heading.current?.focus()
          void request(verifiedIntent ? 'submit' : 'status', verifiedIntent ?? undefined)
        }}>Check card status</button> : null}
        <button type="button" className={styles.signOut} disabled={verifying} onClick={onHelp}>Contact RestNest</button>
      </div> : null}
    </section>
  }

  return <section className={styles.inquiryFinalize} aria-labelledby="inquiry-finalize-title" aria-busy={busy || verifying}>
    <h3 id="inquiry-finalize-title" ref={heading} tabIndex={-1}>Add a card</h3>
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    {stripe && setup ? <div className={styles.inquiryCardForm}>
        <p className={styles.paymentHint}><strong>CA$0.00 at card setup.</strong> RestNest will confirm your booking and arrange payment separately.</p>
        <Elements stripe={stripe} options={{ clientSecret: setup.clientSecret }}>
          <CheckoutCardForm billingAddress onBusy={setVerifying} returnUrl={typeof window === 'undefined' ? undefined : stripeReturnUrl()}
            submitLabel="Save card" consent="By saving this card, you authorize RestNest to use it for future payments for this booking under the booking terms."
            onVerified={async id => {
              setVerifiedIntent(id)
              await request('submit', id)
            }} />
        </Elements>
      </div> : busy || !error ? <p role="status" className={styles.paymentHint}>Loading secure card details…</p>
        : <button type="button" className={styles.primaryAction} onClick={() => void request('prepare')}>Try again</button>}
    <div className={styles.inquiryFinalizeActions}>
      <button type="button" className={styles.signOut} disabled={busy || verifying} onClick={onClose}>Back to offer</button>
      <button type="button" className={styles.signOut} disabled={busy || verifying} onClick={onHelp}>Contact RestNest</button>
    </div>
  </section>
}
