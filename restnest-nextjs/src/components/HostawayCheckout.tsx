'use client'

import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { hostawayDraftKey, hostawayRecoveryKey, requestHostawayCheckout, type HostawayCheckoutAccess, type Stay } from '@/lib/checkout/hostaway-browser'
import type { Quote } from '@/lib/checkout/domain'
import { dueNowCents } from '@/lib/checkout/payment-schedule'
import { validLiveCredit } from '@/lib/checkout/hostaway-credit'

export type Review = {
  quote: Quote
  methods?: { card: boolean; etransfer: boolean }
  paymentSchedule: { expectedDueNowCents: number; expectedBalanceCents: number; balanceDueDate: string | null }
}
type CardSetup = HostawayCheckoutAccess & { clientSecret: string; publishableKey: string; customerSessionClientSecret?: string }
type Status = { state: string; reservationId?: number; transfer?: { email: string; reference: string; dueCents: number; totalCents: number; balanceDate: string | null } }
type Rewards = { status: 'sign_in' | 'different_email' } | { status: 'available'; balance: number; maxPoints: number }
const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' })
const date = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const displayDate = (day: string) => date.format(new Date(`${day}T00:00:00Z`))
const button = 'min-h-12 bg-gold px-5 py-3 text-sm font-semibold text-white hover:bg-gold/90 disabled:opacity-50'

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
        elements, redirect: 'if_required', confirmParams: { return_url: window.location.origin + window.location.pathname + window.location.search },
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

export default function HostawayCheckout({ propertyPath, checkout, recovery, onBack, onPaymentStep }: {
  propertyPath: string
  checkout: { stay: Stay; review: Review } | null
  recovery: HostawayCheckoutAccess | null
  onBack: () => void
  onPaymentStep: () => void
}) {
  const [setup, setSetup] = useState<CardSetup | null>(null)
  const [review, setReview] = useState(checkout?.review ?? null)
  const [posted, setPosted] = useState(recovery)
  const [status, setStatus] = useState<Status | null>(null)
  const [rewards, setRewards] = useState<Rewards | null>(null)
  const [pointsInput, setPointsInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stripePromise = useMemo(() => setup ? loadStripe(setup.publishableKey) : null, [setup])
  const schedule = review?.paymentSchedule
  const due = schedule ? money.format(schedule.expectedDueNowCents / 100) : ''
  const accepted = checkout && schedule && review ? {
    ...checkout.stay, addOns: review.quote.selectedAddOns ?? [], acceptedTotal: review.quote.totalCents,
    acceptedDue: schedule.expectedDueNowCents, acceptedBalanceDate: schedule.balanceDueDate,
  } : null
  const points = pointsInput === '' ? 0 : Number(pointsInput)
  const validPoints = validLiveCredit(points, rewards?.status === 'available' ? rewards.maxPoints : 0)
  const discountedTotal = accepted && validPoints ? accepted.acceptedTotal - points : null
  const discountedDue = discountedTotal === null ? null : dueNowCents({
    totalCents: discountedTotal, balanceDueDate: schedule?.balanceDueDate ?? undefined,
  })

  async function updateAddOn(id: number, quantity: number) {
    if (!checkout || !review || busy || setup || posted) return
    const addOns = (review.quote.selectedAddOns ?? []).filter(item => item.id !== id)
    if (quantity > 0) addOns.push({ id, quantity })
    setBusy(true)
    setError('')
    try {
      const { checkIn, checkOut, guests } = checkout.stay
      setReview(await requestHostawayCheckout<Review>(propertyPath, { action: 'review', checkIn, checkOut, guests, addOns }))
      setRewards(null)
      setPointsInput('')
    } catch (err) { setError(err instanceof Error ? err.message : 'The add-on could not be priced.') }
    finally { setBusy(false) }
  }

  async function loadRewards() {
    if (!accepted || busy) return
    setBusy(true)
    setError('')
    try {
      setRewards(await requestHostawayCheckout<Rewards>(propertyPath, { ...accepted, action: 'rewards' }))
      setPointsInput('')
    } catch (err) { setError(err instanceof Error ? err.message : 'Rewards are temporarily unavailable.') }
    finally { setBusy(false) }
  }

  async function prepare() {
    if (busy || !accepted) return
    setBusy(true)
    setError('')
    try {
      setSetup(await requestHostawayCheckout<CardSetup>(propertyPath, { action: 'setup', ...accepted }))
      onPaymentStep()
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Card setup is unavailable.') }
    finally { setBusy(false) }
  }

  async function submitBooking(setupIntentId: string) {
    if (!setup || !accepted) return
    const access = { attemptId: setup.attemptId, token: setup.token }
    setPosted(access)
    try { window.sessionStorage.setItem(hostawayRecoveryKey(propertyPath), JSON.stringify(access)) } catch { /* Current tab can still check status. */ }
    setBusy(true)
    setError('')
    try { setStatus(await requestHostawayCheckout<Status>(propertyPath, { action: 'submit', ...accepted, ...access, setupIntentId })) }
    catch (err) { setError(err instanceof Error ? err.message : 'Check the booking status before trying again.') }
    finally { setBusy(false) }
  }

  async function startTransfer() {
    if (!accepted || busy || posted || !validPoints || discountedTotal === null || discountedDue === null) return
    setBusy(true)
    setError('')
    try {
      const transfer = { ...accepted, points, acceptedTotal: discountedTotal, acceptedDue: discountedDue }
      const access = await requestHostawayCheckout<HostawayCheckoutAccess>(propertyPath, { ...transfer, action: 'transfer_setup' })
      setPosted(access)
      onPaymentStep()
      try { window.sessionStorage.setItem(hostawayRecoveryKey(propertyPath), JSON.stringify(access)) } catch { /* Current tab can still check status. */ }
      setStatus(await requestHostawayCheckout<Status>(propertyPath, { ...transfer, ...access, action: 'transfer_submit' }))
    } catch (err) { setError(err instanceof Error ? err.message : 'Check the booking status before trying again.') }
    finally { setBusy(false) }
  }

  async function refresh() {
    if (!posted || busy) return
    setBusy(true)
    setError('')
    try { setStatus(await requestHostawayCheckout<Status>(propertyPath, { action: 'status', ...posted })) }
    catch (err) { setError(err instanceof Error ? err.message : 'Booking status is unavailable.') }
    finally { setBusy(false) }
  }

  const quote = review?.quote
  const stayDetails = quote ? [
    ['Check-in', displayDate(quote.checkIn)],
    ['Check-out', displayDate(quote.checkOut)],
    ['Length of stay', `${quote.nights} ${quote.nights === 1 ? 'night' : 'nights'}`],
    ['Guests', `${quote.guests} ${quote.guests === 1 ? 'guest' : 'guests'}`],
  ] : []

  return <div className="mt-8 grid items-start gap-8 md:grid-cols-[1.2fr_1fr]">
    <section aria-label="Booking payment" className="space-y-5 border-2 border-dark/10 bg-white p-6 md:p-8">
      <h2 className="text-2xl font-light text-dark">{posted ? 'Booking status' : setup ? 'Secure card payment' : 'Review your quote'}</h2>
      {!posted && stayDetails.length > 0 && <dl className="grid grid-cols-2 gap-px border border-gold/25 bg-gold/20 text-sm" aria-label="Stay summary">
        {stayDetails.map(([label, value]) => <div key={label} className="bg-[#fbfaf7] p-4">
          <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-dark/55">{label}</dt>
          <dd className="mt-1.5 font-medium text-dark">{value}</dd>
        </div>)}
      </dl>}
      {!posted && !setup && <p className="text-sm leading-relaxed">Review your stay and total, then choose a payment method.</p>}
      {!posted && !setup && review?.quote.addOns?.length ? <fieldset disabled={busy} className="space-y-3 text-sm">
        <legend className="w-full text-2xl font-light text-dark">Enhance your stay</legend>
        <p className="text-dark/70">Add optional services to your stay. Taxes and fees may apply.</p>
        {review.quote.addOns.map(addOn => <label key={addOn.id} className="flex items-center justify-between gap-3 border border-dark/10 p-4">
          <span>
            {addOn.title}
            <span className="block text-dark/65">
              {addOn.amountType === 'percent' ? `${addOn.amount / 100}%` : money.format(addOn.amount / 100)}
              {addOn.unit ? ` ${addOn.unit}` : ''}
            </span>
            {addOn.description && <span className="block text-dark/65">{addOn.description}</span>}
          </span>
          <select aria-label={addOn.title} value={review.quote.selectedAddOns?.find(item => item.id === addOn.id)?.quantity ?? 0}
            onChange={event => void updateAddOn(addOn.id, Number(event.target.value))} className="border border-dark/20 p-2">
            <option value={0}>None</option>
            {Array.from({ length: addOn.maxQuantity }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>)}
      </fieldset> : null}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {posted ? <>
        <p role="status" className="text-sm">
          {status?.state === 'paid' ? 'Payment confirmed.'
            : status?.state === 'deposit_paid' ? 'Deposit confirmed.'
            : status?.state === 'transfer_pending' ? 'Awaiting e-transfer confirmation.'
            : status?.state === 'transfer_under_review' ? 'The reservations team is reviewing your transfer.'
            : status?.state === 'cancelled' ? 'This booking is no longer active.'
            : status?.state === 'needs_review' ? 'This booking needs review. Contact our reservations team before trying again.'
            : status?.state === 'not_submitted' ? 'The booking has not been submitted.'
            : 'Check your booking status before making another attempt.'}
          {status?.reservationId ? ` Reservation #${status.reservationId}.` : ''}
        </p>
        {status?.transfer && (status.state === 'transfer_pending' || status.state === 'deposit_paid') && <div className="space-y-2 border border-gold/25 p-4 text-sm">
          {status.state === 'transfer_pending' && <p>Wait for our reservations team to confirm availability before sending your transfer.</p>}
          <p><strong>Recipient</strong> {status.transfer.email}</p>
          <p><strong>Reference</strong> {status.transfer.reference}</p>
          {status.state === 'transfer_pending' && <p><strong>{status.transfer.balanceDate ? 'First transfer' : 'Amount to transfer'}</strong> {money.format(status.transfer.dueCents / 100)}</p>}
          {status.transfer.balanceDate && <p><strong>Remaining balance by {status.transfer.balanceDate}</strong> {money.format((status.transfer.totalCents - status.transfer.dueCents) / 100)}</p>}
        </div>}
        <button type="button" className={button} disabled={busy} onClick={() => void refresh()}>Check booking status</button>
        {['not_submitted', 'paid', 'deposit_paid', 'cancelled'].includes(status?.state ?? '') && <button type="button" className="text-sm underline" onClick={() => {
          try {
            window.sessionStorage.removeItem(hostawayRecoveryKey(propertyPath))
            if (status?.state !== 'not_submitted') window.sessionStorage.removeItem(hostawayDraftKey(propertyPath))
          } catch { /* Storage can be disabled. */ }
          setPosted(null)
          setSetup(null)
          setStatus(null)
          onBack()
        }}>{status?.state === 'not_submitted' ? 'Back to booking details' : 'Close booking summary'}</button>}
      </> : <>
        {stripePromise && setup ? <Elements stripe={stripePromise} options={{
          clientSecret: setup.clientSecret, customerSessionClientSecret: setup.customerSessionClientSecret,
        }}>
          <CardForm due={due} onVerified={submitBooking} />
        </Elements> : <>
          {review?.methods?.card && <>
            <button type="button" className={button} disabled={busy} onClick={() => void prepare()}>Continue to card details</button>
            <p className="text-sm text-dark/70">To use a saved card, <a href="/guest" target="_blank" rel="noopener noreferrer" className="underline">sign in</a> with your booking email before continuing.</p>
          </>}
          {review?.methods?.etransfer && <>
            <div className="space-y-2 border border-gold/25 p-3 text-sm">
              {rewards?.status === 'available' ? <>
                <p>{rewards.balance.toLocaleString('en-CA')} points available</p>
                {rewards.maxPoints > 0 && <label className="block">Points to use with e-transfer
                  <input className="mt-1 block w-full border border-dark/20 p-2" type="number" min="0" max={rewards.maxPoints} step="100"
                    aria-invalid={!validPoints} disabled={busy} value={pointsInput} onChange={event => setPointsInput(event.target.value)} />
                </label>}
                {!validPoints && <p role="alert">Choose up to {rewards.maxPoints} points in multiples of 100.</p>}
                {discountedTotal !== null && discountedDue !== null && points > 0 && <p>After rewards: {money.format(discountedTotal / 100)} total
                  {' · '}{money.format(discountedDue / 100)} first transfer.</p>}
              </> : <>
                {rewards?.status === 'different_email' && <p>The guest account email must match your booking email.</p>}
                {rewards?.status === 'sign_in' && <p><a href="/guest" target="_blank" rel="noopener noreferrer" className="underline">Sign in to your guest account</a>, then return here to check your points.</p>}
                <button type="button" disabled={busy} className="underline" onClick={() => void loadRewards()}>Check available rewards</button>
              </>}
            </div>
            <button type="button" disabled={busy || !validPoints} onClick={() => void startTransfer()}
              className="min-h-11 w-full border border-gold px-4 py-3 text-sm font-semibold text-dark disabled:opacity-50">
              Request booking with e-transfer
            </button>
          </>}
        </>}
        <button type="button" disabled={busy} onClick={onBack} className="text-sm underline">Back to booking details</button>
      </>}
    </section>
    {quote && schedule && <aside className="border border-gold/20 bg-[#fbfaf7] p-6 md:p-8" aria-label="Your stay">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-dark/55">Your stay</p>
      <h2 className="mt-2 text-2xl font-light text-dark">{quote.title}</h2>
      <dl aria-live="polite" className="mt-6 space-y-3 text-sm tabular-nums">
        {quote.components.map((component, index) => <div key={`${component.title}-${index}`} className="flex justify-between gap-4 text-dark/75">
          <dt>{component.title}</dt><dd>{money.format(component.cents / 100)}</dd>
        </div>)}
        <div className="flex items-center justify-between gap-4 border-t border-gold/20 pt-5">
          <dt>Total CAD</dt><dd className="text-lg font-semibold">{money.format(quote.totalCents / 100)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-gold/20 pt-4"><dt>Due now</dt><dd className="font-semibold">{due}</dd></div>
        {schedule.balanceDueDate && <div className="flex justify-between gap-4">
          <dt>Balance due {displayDate(schedule.balanceDueDate)}</dt><dd>{money.format(schedule.expectedBalanceCents / 100)}</dd>
        </div>}
      </dl>
    </aside>}
  </div>
}
