'use client'

import { Elements } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CheckoutCardForm from '@/components/CheckoutCardForm'
import type { InquiryPaymentTerms } from '@/lib/guest-portal/inquiry-payment-terms'
import styles from './guest.module.css'

type CardSetup = { state: 'card'; terms: InquiryPaymentTerms; clientSecret: string; publishableKey: string }
type Result = CardSetup | { state: 'ready' | 'pending' | 'confirmed' | 'unavailable' }
const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', currencyDisplay: 'code' })
const formatDate = new Intl.DateTimeFormat('en-CA', { dateStyle: 'long', timeZone: 'UTC' })

export default function GuestInquiryFinalize({ reservationId, pending, returnedIntent, onConfirmed, onClose, onHelp }: {
  reservationId: string
  pending: boolean
  returnedIntent: string | null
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
  }, [reservationId, onConfirmed])

  useEffect(() => {
    if (started.current) return
    started.current = true
    heading.current?.focus()
    if (returnedIntent) void request('submit', returnedIntent)
    else if (!pending) void request('prepare')
  }, [pending, request, returnedIntent])

  const terms = setup?.terms
  const due = cad.format((terms?.dueTodayCents ?? 0) / 100)
  function stripeReturnUrl() {
    const url = new URL('/api/guest/inquiry/finalize', window.location.origin)
    url.searchParams.set('reservation', reservationId)
    return url.toString()
  }

  return <section className={styles.inquiryFinalize} aria-labelledby="inquiry-finalize-title" aria-busy={busy}>
    <h3 id="inquiry-finalize-title" ref={heading} tabIndex={-1}>{submitted ? 'Booking confirmation pending' : 'Finalize your booking'}</h3>
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    {unavailable ? <p role="status">This offer has changed. Contact RestNest for the latest details.</p>
      : submitted || verifiedIntent ? <>
        <p role="status" className={styles.paymentHint}>{submitted
          ? 'We’re checking your booking with the host. You can return here later to see whether it’s confirmed.'
          : 'Your card was verified. We’re checking whether the booking can be confirmed.'}</p>
        <button type="button" className={styles.primaryAction} disabled={busy}
          onClick={() => void request(verifiedIntent ? 'submit' : 'status', verifiedIntent ?? undefined)}>
          {busy ? 'Checking…' : 'Check booking status'}
        </button>
      </> : terms && stripe && setup ? <div className={styles.inquiryFinalizeGrid}>
        <div>
          <dl className={styles.inquirySchedule}>
            <div><dt>Booking total</dt><dd>{cad.format(terms.totalCents / 100)}</dd></div>
            <div><dt>Scheduled for today</dt><dd><strong>{due}</strong></dd></div>
            <div><dt>Scheduled after today</dt><dd>{cad.format((terms.totalCents - terms.dueTodayCents) / 100)}</dd></div>
          </dl>
          <h4>Payment schedule</h4>
          <ul className={styles.inquiryInstallments}>{terms.installments.map(item => <li key={item.id}>
            <span>{item.title}<small>{formatDate.format(new Date(item.date))}</small></span>
            <strong>{cad.format(item.amountCents / 100)}</strong>
          </li>)}</ul>
        </div>
        <div>
          <h4>Secure card details</h4>
          <Elements stripe={stripe} options={{ clientSecret: setup.clientSecret }}>
            <CheckoutCardForm due={due} onBusy={setVerifying} returnUrl={typeof window === 'undefined' ? undefined : stripeReturnUrl()}
              submitLabel="Confirm booking" consent="By confirming, you authorize RestNest to charge this card according to the payment schedule shown."
              onVerified={async id => {
                setVerifiedIntent(id)
                await request('submit', id)
              }} />
          </Elements>
        </div>
      </div> : busy || !error ? <p role="status" className={styles.paymentHint}>Checking your payment schedule and loading secure card details…</p>
        : <button type="button" className={styles.primaryAction} onClick={() => void request('prepare')}>Try again</button>}
    <div className={styles.inquiryFinalizeActions}>
      {!verifiedIntent && !submitted ? <button type="button" className={styles.signOut} disabled={busy || verifying} onClick={onClose}>Back to offer</button> : null}
      <button type="button" className={styles.signOut} disabled={busy || verifying} onClick={onHelp}>Contact RestNest</button>
    </div>
  </section>
}
