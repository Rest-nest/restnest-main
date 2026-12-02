'use client'

import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { hostawayRecoveryKey, readHostawayCheckoutAccess, requestHostawayCheckout, type HostawayCheckoutAccess } from '@/lib/checkout/hostaway-browser'

export type Stay = { checkIn: string; checkOut: string; guests: number; name: string; email: string; phone: string }
export type Review = {
  quote: { title: string; totalCents: number }
  paymentSchedule: { expectedDueNowCents: number; expectedBalanceCents: number; balanceDueDate: string | null }
}
type CardSetup = HostawayCheckoutAccess & { clientSecret: string; publishableKey: string }
type Status = { state: string; reservationId?: number }
const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' })
const button = 'min-h-11 w-full bg-gold px-4 py-3 text-sm font-semibold text-white disabled:opacity-50'

function CardForm({ due, onVerified }: { due: string; onVerified: (setupIntentId: string) => Promise<void> }) {
  const stripe = useStripe()
  const elements = useElements()
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!stripe || !elements || running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      const result = await stripe.confirmSetup({
        elements, redirect: 'if_required', confirmParams: { return_url: window.location.origin + window.location.pathname },
      })
      if (result.error || result.setupIntent?.status !== 'succeeded') {
        throw new Error(result.error?.message || 'The card could not be verified.')
      }
      await onVerified(result.setupIntent.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout is temporarily unavailable.')
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return <form onSubmit={submit} className="space-y-4">
    <PaymentElement />
    <p className="text-sm text-dark/70">By continuing, you authorize the payment of {due} and any remaining balance on the date shown.</p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button type="submit" disabled={!stripe || !elements || busy} className={button}>
      {busy ? 'Submitting booking…' : `Confirm booking · ${due}`}
    </button>
  </form>
}

export default function HostawayCheckout({ checkout, recovery, onBack }: {
  checkout: { stay: Stay; review: Review } | null; recovery: HostawayCheckoutAccess | null; onBack: () => void
}) {
  const [setup, setSetup] = useState<CardSetup | null>(null)
  const [posted, setPosted] = useState(() => recovery ?? readHostawayCheckoutAccess())
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stripePromise = useMemo(() => setup ? loadStripe(setup.publishableKey) : null, [setup])
  const schedule = checkout?.review.paymentSchedule
  const due = schedule ? money.format(schedule.expectedDueNowCents / 100) : ''
  const accepted = checkout && schedule ? {
    ...checkout.stay, acceptedTotal: checkout.review.quote.totalCents,
    acceptedDue: schedule.expectedDueNowCents, acceptedBalanceDate: schedule.balanceDueDate,
  } : null

  async function prepare() {
    if (busy || !accepted) return
    setBusy(true)
    setError('')
    try { setSetup(await requestHostawayCheckout<CardSetup>({ action: 'setup', ...accepted })) }
    catch (err) { setError(err instanceof Error ? err.message : 'Card setup is unavailable.') }
    finally { setBusy(false) }
  }

  async function submitBooking(setupIntentId: string) {
    if (!setup || !accepted) return
    const access = { attemptId: setup.attemptId, token: setup.token }
    setPosted(access)
    try { window.sessionStorage.setItem(hostawayRecoveryKey(), JSON.stringify(access)) } catch { /* Current tab can still check status. */ }
    setBusy(true)
    setError('')
    try { setStatus(await requestHostawayCheckout<Status>({ action: 'submit', ...accepted, ...access, setupIntentId })) }
    catch (err) { setError(err instanceof Error ? err.message : 'Check the booking status before trying again.') }
    finally { setBusy(false) }
  }

  async function refresh() {
    if (!posted || busy) return
    setBusy(true)
    setError('')
    try { setStatus(await requestHostawayCheckout<Status>({ action: 'status', ...posted })) }
    catch (err) { setError(err instanceof Error ? err.message : 'Booking status is unavailable.') }
    finally { setBusy(false) }
  }

  return <section aria-label="Booking payment" className="space-y-4 py-4">
    <h3 className="text-xl text-dark">Review &amp; payment</h3>
    {!posted && checkout && schedule && <dl className="space-y-2 border border-dark/10 p-4 text-sm">
      <div className="flex justify-between gap-3"><dt>Total</dt><dd>{money.format(checkout.review.quote.totalCents / 100)}</dd></div>
      <div className="flex justify-between gap-3"><dt>Due now</dt><dd>{due}</dd></div>
      {schedule.balanceDueDate && <div className="flex justify-between gap-3">
        <dt>Balance due {schedule.balanceDueDate}</dt><dd>{money.format(schedule.expectedBalanceCents / 100)}</dd>
      </div>}
    </dl>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {posted ? <>
      <p role="status" className="text-sm">
        {status?.state === 'paid' ? 'Payment confirmed.'
          : status?.state === 'deposit_paid' ? 'Deposit confirmed.'
          : status?.state === 'needs_review' ? 'This booking needs review. Contact our reservations team before trying again.'
          : status?.state === 'not_submitted' ? 'The booking has not been submitted.'
          : 'Check your booking status before making another attempt.'}
        {status?.reservationId ? ` Reservation #${status.reservationId}.` : ''}
      </p>
      <button type="button" className={button} disabled={busy} onClick={() => void refresh()}>Check booking status</button>
      {['not_submitted', 'paid', 'deposit_paid'].includes(status?.state ?? '') && <button type="button" className="text-sm underline" onClick={() => {
        try { window.sessionStorage.removeItem(hostawayRecoveryKey()) } catch { /* Storage can be disabled. */ }
        setPosted(null)
        setSetup(null)
        setStatus(null)
        onBack()
      }}>{status?.state === 'not_submitted' ? 'Back to booking details' : 'Close booking summary'}</button>}
    </> : <>
      {stripePromise && setup ? <Elements stripe={stripePromise} options={{ clientSecret: setup.clientSecret }}>
        <CardForm due={due} onVerified={submitBooking} />
      </Elements> : <button type="button" className={button} disabled={busy} onClick={() => void prepare()}>Continue to card details</button>}
      <button type="button" disabled={busy} onClick={onBack} className="text-sm underline">Back to booking details</button>
    </>}
  </section>
}
