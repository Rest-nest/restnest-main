'use client'

import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { hostawayRecoveryKey, readHostawayCheckoutAccess, requestHostawayCheckout, type HostawayCheckoutAccess } from '@/lib/checkout/hostaway-browser'
import type { CheckoutAddOn, CheckoutAddOnSelection } from '@/lib/checkout/domain'
import { dueNowCents } from '@/lib/checkout/payment-schedule'
import { validLiveCredit } from '@/lib/checkout/hostaway-credit'

export type Stay = { checkIn: string; checkOut: string; guests: number; name: string; email: string; phone: string }
export type Review = {
  quote: { title: string; totalCents: number; addOns?: CheckoutAddOn[]; selectedAddOns?: CheckoutAddOnSelection[] }
  methods?: { card: boolean; etransfer: boolean }
  paymentSchedule: { expectedDueNowCents: number; expectedBalanceCents: number; balanceDueDate: string | null }
}
type CardSetup = HostawayCheckoutAccess & { clientSecret: string; publishableKey: string; customerSessionClientSecret?: string }
type Status = { state: string; reservationId?: number; transfer?: { email: string; reference: string; dueCents: number; totalCents: number; balanceDate: string | null } }
type Rewards = { status: 'sign_in' | 'different_email' } | { status: 'available'; balance: number; maxPoints: number }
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
  const [review, setReview] = useState(checkout?.review ?? null)
  const [posted, setPosted] = useState(() => recovery ?? readHostawayCheckoutAccess())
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
      setReview(await requestHostawayCheckout<Review>({ action: 'review', checkIn, checkOut, guests, addOns }))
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
      setRewards(await requestHostawayCheckout<Rewards>({ ...accepted, action: 'rewards' }))
      setPointsInput('')
    } catch (err) { setError(err instanceof Error ? err.message : 'Rewards are temporarily unavailable.') }
    finally { setBusy(false) }
  }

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

  async function startTransfer() {
    if (!accepted || busy || posted || !validPoints || discountedTotal === null || discountedDue === null) return
    setBusy(true)
    setError('')
    try {
      const transfer = { ...accepted, points, acceptedTotal: discountedTotal, acceptedDue: discountedDue }
      const access = await requestHostawayCheckout<HostawayCheckoutAccess>({ ...transfer, action: 'transfer_setup' })
      setPosted(access)
      try { window.sessionStorage.setItem(hostawayRecoveryKey(), JSON.stringify(access)) } catch { /* Current tab can still check status. */ }
      setStatus(await requestHostawayCheckout<Status>({ ...transfer, ...access, action: 'transfer_submit' }))
    } catch (err) { setError(err instanceof Error ? err.message : 'Check the booking status before trying again.') }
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
    {!posted && review?.quote.addOns?.length ? <fieldset disabled={busy || Boolean(setup)} className="space-y-3 border border-dark/10 p-4 text-sm">
      <legend className="px-1 font-medium">Optional add-ons</legend>
      {review.quote.addOns.map(addOn => <label key={addOn.id} className="flex items-center justify-between gap-3">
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
    {!posted && review && schedule && <dl aria-live="polite" className="space-y-2 border border-dark/10 p-4 text-sm">
      <div className="flex justify-between gap-3"><dt>Total</dt><dd>{money.format(review.quote.totalCents / 100)}</dd></div>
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
        try { window.sessionStorage.removeItem(hostawayRecoveryKey()) } catch { /* Storage can be disabled. */ }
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
}
