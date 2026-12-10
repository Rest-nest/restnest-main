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
  const [busy, setBusy] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const running = useRef(false)
  const started = useRef(false)
  const stripe = useMemo(() => setup ? loadStripe(setup.publishableKey) : null, [setup])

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
    heading.current?.focus()
    if (returnedIntent) void request('submit', returnedIntent)
    else if (!pending) void request('prepare')
  }, [pending, request, returnedIntent])

  function stripeReturnUrl() {
    const url = new URL('/api/guest/inquiry/finalize', window.location.origin)
    url.searchParams.set('reservation', reservationId)
    return url.toString()
  }

  return <section className={styles.inquiryFinalize} aria-labelledby="inquiry-finalize-title" aria-busy={busy}>
    <h3 id="inquiry-finalize-title" ref={heading} tabIndex={-1}>{submitted ? 'Card status pending' : 'Add a card'}</h3>
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    {unavailable ? <p role="status">This offer has changed. Contact RestNest for the latest details.</p>
      : submitted || verifiedIntent ? <>
        <p role="status" className={styles.paymentHint}>{submitted
          ? 'We haven’t confirmed that your card was saved. Check its status here or contact RestNest for help.'
          : 'Your card was verified. We’re adding it to your booking offer.'}</p>
        <button type="button" className={styles.primaryAction} disabled={busy}
          onClick={() => void request(verifiedIntent ? 'submit' : 'status', verifiedIntent ?? undefined)}>
          {busy ? 'Checking…' : 'Check card status'}
        </button>
      </> : stripe && setup ? <div className={styles.inquiryCardForm}>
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
      {!verifiedIntent && !submitted ? <button type="button" className={styles.signOut} disabled={busy || verifying} onClick={onClose}>Back to offer</button> : null}
      <button type="button" className={styles.signOut} disabled={busy || verifying} onClick={onHelp}>Contact RestNest</button>
    </div>
  </section>
}
