'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { dueNowCents } from '@/lib/checkout/payment-schedule'
import type { CheckoutAddOnSelection, publicAttempt } from '@/lib/checkout/domain'
import { checkoutRequest, initializeCheckout, forgetMissingAttempt, storageGet, storageSet, storageRemove } from '@/lib/checkout/client'
import StripeTestPayment from '@/components/StripeTestPayment'

type Attempt = ReturnType<typeof publicAttempt>
type CheckoutRewards = { status: 'sign_in' | 'different_email' } | { status: 'available'; balance: number; maxPoints: number }
const money = (cents: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(cents / 100)
const button = 'min-h-12 border border-gold bg-gold px-6 py-4 text-sm font-semibold uppercase tracking-wide text-white transition-colors hover:bg-gold/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50 rounded-none'
const quantityButton = 'grid size-11 place-items-center text-xl leading-none text-dark transition-colors enabled:hover:bg-gold/10 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-dark disabled:opacity-40'
const labels = { quoted: 'Review your quote', ready: 'Secure test payment', requires_action: 'Verify test payment', pending: 'Confirming test payment', paid: 'Booking confirmed', failed: 'Payment not completed' }

const displayDate = (value: string) => new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
const testReference = (value?: string) => value ?? 'RN-STG-PENDING'

const api = (action: string, body?: Record<string, unknown>) => checkoutRequest<Attempt>(action, body)
const noAddOns: CheckoutAddOnSelection[] = []
const repriceDelayMs = 200

function sameAddOns(left: CheckoutAddOnSelection[], right: CheckoutAddOnSelection[]) {
  return left.length === right.length && left.every(({ id, quantity }) =>
    right.some(item => item.id === id && item.quantity === quantity))
}

export default function CheckoutPayment({ propertyId, propertyTitle, propertyImageUrl }: { propertyId: string; propertyTitle: string; propertyImageUrl: string | null }) {
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [addOnError, setAddOnError] = useState('')
  const [draftAddOns, setDraftAddOns] = useState<CheckoutAddOnSelection[] | null>(null)
  const [repricing, setRepricing] = useState(false)
  const [rewards, setRewards] = useState<CheckoutRewards | null>(null)
  const [points, setPoints] = useState('')
  const [savedId, setSavedId] = useState<string | null>(null)
  const [returnUrl, setReturnUrl] = useState('/properties')
  const referenceKey = `checkout-preview:${propertyId}`
  const quoteOperationKey = `${referenceKey}:quote-operation`
  const prefillKey = `restnest-staging-checkout-prefill:${propertyId}`
  const guestSignIn = '/guest?returnTo=' + encodeURIComponent('/booking/checkout?property=' + propertyId)
  const activeStep = !attempt || attempt.state === 'quoted' ? 0 : 1

  useEffect(() => {
    let active = true
    let prefill: { checkIn?: string; checkOut?: string; guests?: number; name?: string; email?: string; phone?: string; returnUrl?: string } = {}
    try { prefill = JSON.parse(sessionStorage.getItem(prefillKey) || '{}') } catch { /* Missing prefill is handled below. */ }
    if (prefill.returnUrl?.startsWith('/properties/')) setReturnUrl(prefill.returnUrl)
    const saved = storageGet(referenceKey)
    if (saved) {
      setSavedId(saved)
      setBusy(true)
      api(`status?id=${encodeURIComponent(saved)}`).then(value => { if (active) setAttempt(value) }).catch(reason => {
        if (!active) return
        setError(reason instanceof Error ? reason.message : 'Could not restore checkout.')
        if (forgetMissingAttempt(reason)) { storageRemove(referenceKey); setSavedId(null) }
      }).finally(() => { if (active) setBusy(false) })
    } else {
      const validPrefill = Boolean(prefill.checkIn && prefill.checkOut && Number.isInteger(prefill.guests) && prefill.name && prefill.email && prefill.phone)
      if (!validPrefill) {
        setError('Your stay details are missing. Return to the property page to select dates and enter your contact details.')
        setBusy(false)
      } else {
        const operationKey = storageGet(quoteOperationKey) || crypto.randomUUID()
        storageSet(quoteOperationKey, operationKey)
        setBusy(true)
        initializeCheckout()
          .then(() => api('quote', {
            propertyId,
            checkIn: prefill.checkIn,
            checkOut: prefill.checkOut,
            guests: prefill.guests,
            name: prefill.name,
            email: prefill.email,
            phone: prefill.phone,
            operationKey,
          }))
          .then(value => {
            if (!active) return
            setAttempt(value)
            setSavedId(value.id)
            storageSet(referenceKey, value.id)
          })
          .catch(reason => {
            if (!active) return
            setError(reason instanceof Error ? reason.message : 'Could not prepare your booking review.')
          })
          .finally(() => { if (active) setBusy(false) })
      }
    }
    return () => { active = false }
  }, [propertyId, prefillKey, referenceKey, quoteOperationKey])

  const rewardQuoteId = attempt?.state === 'quoted' ? attempt.id : null
  const quoteRevision = attempt?.quote.revision
  const confirmedAddOns = attempt?.quote.selectedAddOns ?? noAddOns
  const selectedAddOns = draftAddOns ?? confirmedAddOns
  const addOnsChanged = !sameAddOns(selectedAddOns, confirmedAddOns)
  const updatingAddOns = addOnsChanged || repricing

  useEffect(() => {
    if (busy || repricing || !addOnsChanged || attempt?.state !== 'quoted') return

    const timer = window.setTimeout(async () => {
      setRepricing(true)
      try {
        const next = await api('reprice', { id: attempt.id, quoteRevision, addOns: selectedAddOns })
        setAttempt(next)
        setDraftAddOns(current => current && sameAddOns(current, next.quote.selectedAddOns ?? noAddOns) ? null : current)
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : 'Could not update your extras. Please try again.'
        // The server may have saved the new quote even if its response never arrived.
        try {
          const current = await api(`status?id=${encodeURIComponent(attempt.id)}`)
          setAttempt(current)
          setAddOnError(message)
        } catch (statusError) {
          setAttempt(null)
          setError('Could not verify your updated quote. Check its status to continue.')
          if (forgetMissingAttempt(statusError)) {
            storageRemove(referenceKey)
            setSavedId(null)
          }
        }
        setDraftAddOns(null)
      } finally {
        setRepricing(false)
      }
    }, repriceDelayMs)

    return () => window.clearTimeout(timer)
  }, [addOnsChanged, attempt, busy, quoteRevision, referenceKey, repricing, selectedAddOns])

  useEffect(() => {
    if (!rewardQuoteId) return
    let active = true
    checkoutRequest<CheckoutRewards>('rewards?id=' + encodeURIComponent(rewardQuoteId))
      .then(data => { if (active) setRewards(data) })
      .catch(() => { if (active) setRewards(null) })
    return () => { active = false }
  }, [rewardQuoteId, quoteRevision])
  const pointsValue = Number(points)
  const invalidPoints = points !== '' && (!Number.isSafeInteger(pointsValue) || pointsValue < 100
    || pointsValue % 100 !== 0 || rewards?.status !== 'available' || pointsValue > rewards.maxPoints)

  async function run(action: string, body?: Record<string, unknown>) {
    if (busy || updatingAddOns) return
    setBusy(true)
    setError('')
    setAddOnError('')
    try {
      if (action === 'quote') await initializeCheckout()
      const next = await api(action, body)
      setAttempt(next)
      setDraftAddOns(null)
      setSavedId(next.id)
      storageSet(referenceKey, next.id)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Please try again.'
      setError(message)
      if (forgetMissingAttempt(reason)) { storageRemove(referenceKey); setSavedId(null); setAttempt(null) }
    }
    finally { setBusy(false) }
  }

  function changeAddOn(id: number, quantity: number) {
    if (attempt?.state !== 'quoted' || busy) return
    setAddOnError('')
    setDraftAddOns(current => {
      const addOns = (current ?? confirmedAddOns).filter(selected => selected.id !== id)
      if (quantity > 0) addOns.push({ id, quantity })
      return addOns
    })
  }

  function startOver() {
    storageRemove(referenceKey)
    storageRemove(quoteOperationKey)
    window.location.assign(returnUrl)
  }

  return <div className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16">
    <Link href="/properties" className="text-sm text-dark/70 underline underline-offset-4 transition-colors hover:text-dark focus-visible:outline-dark focus-visible:outline-2 focus-visible:outline-offset-2">← Back to properties</Link>
    <p className="mt-10 text-xs uppercase tracking-[0.25em] text-gold">RestNest · checkout</p>
    <h1 className="mt-3 text-3xl font-light text-dark md:text-5xl">Your next stay, all in one place.</h1>
    <ol className="mt-8 flex flex-wrap gap-4 border-b border-gold/20 pb-6 text-sm md:gap-8" aria-label="Checkout steps">
      {['Review', 'Payment'].map((label, index) => <li key={label} className="flex items-center gap-2" aria-current={index === activeStep ? 'step' : undefined}>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center border-2 text-xs font-semibold ${index <= activeStep ? 'border-gold bg-gold text-white' : 'border-dark/20 text-dark/50'}`}>{index + 1}</span>
        <span className={index === activeStep ? 'font-semibold text-dark' : 'text-dark/60'}>{label}</span>
      </li>)}
    </ol>
    <div className="mt-8 grid gap-8 md:grid-cols-[1.2fr_1fr]">
      <section className="border-2 border-dark/10 bg-white p-6 rounded-none md:p-8">
        {!attempt && savedId ? <div><h2 className="text-2xl font-light text-dark">Recover existing checkout</h2><p className="mt-4 text-sm text-dark/70">Your checkout reference is preserved. Check its status before starting another attempt.</p><button className="mt-5 text-sm underline underline-offset-4" disabled={busy} onClick={startOver}>Return to the property</button></div> : !attempt ? <div aria-live="polite"><h2 className="text-2xl font-light text-dark">Preparing your review</h2><p className="mt-4 text-sm leading-relaxed text-dark/70">We’re carrying over the dates, guests, and contact details you entered on the property page.</p>{!busy && <button className="mt-6 text-sm text-dark underline underline-offset-4" onClick={startOver}>Return to the property</button>}</div> : <div aria-live="polite">
          <h2 className="text-2xl font-light text-dark">{attempt.paymentProvider === 'etransfer' && attempt.state === 'pending' ? 'Awaiting e-transfer confirmation' : labels[attempt.state]}</h2>
          {attempt.state !== 'paid' ? <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden border border-gold/25 bg-gold/20 text-sm" aria-label="Stay summary">
            <div className="bg-[#fbfaf7] px-4 py-4">
              <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-dark/45">Check-in</dt>
              <dd className="mt-1.5 font-medium text-dark">{displayDate(attempt.quote.checkIn)}</dd>
            </div>
            <div className="bg-[#fbfaf7] px-4 py-4">
              <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-dark/45">Check-out</dt>
              <dd className="mt-1.5 font-medium text-dark">{displayDate(attempt.quote.checkOut)}</dd>
            </div>
            <div className="bg-white px-4 py-4">
              <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-dark/45">Length of stay</dt>
              <dd className="mt-1.5 font-medium text-dark">{attempt.quote.nights} {attempt.quote.nights === 1 ? 'night' : 'nights'}</dd>
            </div>
            <div className="bg-white px-4 py-4">
              <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-dark/45">Guests</dt>
              <dd className="mt-1.5 font-medium text-dark">{attempt.quote.guests} {attempt.quote.guests === 1 ? 'guest' : 'guests'}</dd>
            </div>
          </dl> : null}
          {attempt.state === 'quoted' ? <div className="mt-6 space-y-5"><p className="text-sm leading-relaxed">Review your stay and total, then choose a payment method.</p>
            {attempt.quote.addOns?.length ? <fieldset disabled={busy} aria-describedby="checkout-add-ons-help" aria-busy={updatingAddOns}
              className="min-w-0">
              <legend className="w-full text-2xl font-light text-dark">Enhance your stay</legend>
              <p id="checkout-add-ons-help" className="mt-2 text-sm leading-relaxed text-dark/75">You can add additional services for your stay. Taxes and fees may apply.</p>
              <div className="mt-4 grid gap-3">
                {attempt.quote.addOns.map(addOn => {
                  const quantity = selectedAddOns.find(item => item.id === addOn.id)?.quantity ?? 0
                  const selected = quantity > 0
                  const price = addOn.amountType === 'percent' ? `${addOn.amount / 100}%` : money(addOn.amount)
                  const priceId = `checkout-add-on-price-${addOn.id}`
                  const descriptionId = `checkout-add-on-description-${addOn.id}`
                  return <div key={addOn.id} className={`border transition-colors ${selected ? 'border-gold/75 bg-gold/10' : 'border-gold/30 bg-white hover:border-gold/60'}`}>
                    <label className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 px-4 py-4 text-sm has-[:enabled]:cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-dark">
                      <span className="relative mt-px grid size-5 place-items-center">
                        <input type="checkbox" aria-labelledby={`checkout-add-on-title-${addOn.id}`} aria-describedby={addOn.description ? `${priceId} ${descriptionId}` : priceId}
                          checked={selected} onChange={event => changeAddOn(addOn.id, event.target.checked ? 1 : 0)}
                          className="peer size-5 appearance-none border border-dark/40 bg-white outline-none checked:border-gold checked:bg-gold forced-colors:appearance-auto" />
                        <span aria-hidden="true" className="pointer-events-none absolute hidden h-2.5 w-1.5 -translate-y-px rotate-45 border-r-2 border-b-2 border-dark peer-checked:block forced-colors:peer-checked:hidden" />
                      </span>
                      <span className="grid min-w-0 gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto]">
                        <span id={`checkout-add-on-title-${addOn.id}`} className="break-words font-medium leading-5 text-dark">{addOn.title}</span>
                        <span id={priceId} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-5 sm:justify-end">
                          <span className="font-semibold tabular-nums text-dark">{price}</span>
                          {addOn.unit ? <span className="text-xs text-dark/70">{addOn.unit}</span> : null}
                        </span>
                        {addOn.description ? <span id={descriptionId} className="break-words text-xs leading-relaxed text-dark/70 sm:col-span-2">{addOn.description}</span> : null}
                      </span>
                    </label>
                    {selected && addOn.maxQuantity > 1 ? <div role="group" aria-label={`Quantity for ${addOn.title}`}
                      className="mx-4 flex items-center justify-between gap-3 border-t border-gold/25 py-2.5">
                      <span className="text-xs font-medium text-dark/75">Quantity</span>
                      <div className="flex shrink-0 items-center divide-x divide-gold/25 border border-gold/40 bg-white">
                        <button type="button" className={quantityButton} aria-label={`Decrease quantity for ${addOn.title}`}
                          disabled={quantity <= 1} onClick={() => changeAddOn(addOn.id, quantity - 1)}>−</button>
                        <output aria-label={`Selected quantity for ${addOn.title}`} className="grid size-11 place-items-center text-sm font-medium tabular-nums text-dark">{quantity}</output>
                        <button type="button" className={quantityButton} aria-label={`Increase quantity for ${addOn.title}`}
                          disabled={quantity >= addOn.maxQuantity} onClick={() => changeAddOn(addOn.id, quantity + 1)}>+</button>
                      </div>
                    </div> : null}
                  </div>
                })}
              </div>
            </fieldset> : null}
            {updatingAddOns ? <p role="status" className="text-xs text-dark/70">Updating your total...</p> : null}
            {addOnError ? <p role="alert" className="text-sm text-red-700">{addOnError}</p> : null}
            {rewards?.status === 'available' ? <div className="space-y-2 border border-gold/25 bg-gold/5 p-4 text-sm">
              <p className="font-semibold">RestNest Rewards</p>
              <p>{rewards.balance.toLocaleString('en-CA')} points available</p>
              {rewards.maxPoints > 0 ? <>
                <label htmlFor="checkout-reward-points" className="block font-medium">Points to use with e-transfer</label>
                <input id="checkout-reward-points" type="number" min="100" max={rewards.maxPoints} step="100" value={points}
                  onChange={event => setPoints(event.target.value)} className="w-full max-w-52 border border-gold/40 bg-white px-3 py-2"
                  aria-describedby="checkout-reward-limit" aria-invalid={invalidPoints} />
                <p id="checkout-reward-limit" className="text-xs text-dark/70">Up to {rewards.maxPoints.toLocaleString('en-CA')} points. Use multiples of 100.</p>
                {points && !invalidPoints ? <p>Credit {money(pointsValue)} CAD. E-transfer due now {money(dueNowCents({ totalCents: attempt.quote.totalCents - pointsValue, balanceDueDate: attempt.quote.balanceDueDate }))} CAD.</p> : null}
              </> : null}
            </div> : rewards?.status === 'different_email' ? <p className="text-sm">Use the same email for your account and this booking to redeem points.</p> : null}
            <div className="flex flex-wrap gap-3">
              <button className={button} disabled={busy || updatingAddOns || points !== ''} onClick={() => void run('setup', { id: attempt.id, quoteRevision })}>Continue to card payment</button>
              <button className="min-h-12 border border-gold px-5 text-sm font-semibold text-dark hover:bg-gold/10 disabled:opacity-50" disabled={busy || updatingAddOns || invalidPoints} onClick={() => void run('etransfer', { id: attempt.id, quoteRevision, points: pointsValue })}>Choose e-transfer</button>
            </div>
            {!rewards || rewards.status === 'sign_in' ? <Link href={guestSignIn} className="inline-block text-sm underline underline-offset-4">Returning guest? Sign in</Link> : null}</div> : null}
          {attempt.paymentProvider === 'etransfer' && attempt.state === 'pending' ? <div className="mt-6 space-y-4 border border-gold/25 bg-gold/5 p-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Interac e-Transfer</h3>
              <span className="border border-gold/30 px-2 py-1 text-xs font-medium text-dark/70">Staging</span>
            </div>
            <p className="border border-gold/25 bg-white p-3 leading-relaxed">
              <strong>Do not send money for this booking.</strong> The details below show how a guest would pay on a live booking.
            </p>
            <ol className="list-decimal space-y-1.5 pl-5 leading-relaxed text-dark/75">
              <li>Open your banking app and choose Interac e-Transfer.</li>
              <li>Enter the recipient and exact amount shown below.</li>
              <li>Include the booking reference in the transfer message so RestNest can match it to your stay.</li>
            </ol>
            <dl className="space-y-2">
              <div className="flex flex-wrap justify-between gap-2"><dt>Recipient</dt><dd className="break-all font-medium">Reservations@restnest.ca</dd></div>
              <div className="flex justify-between gap-2"><dt>Amount</dt><dd className="font-medium">{money(attempt.dueNowCents)} CAD</dd></div>
              <div className="flex flex-wrap justify-between gap-2"><dt>Reference</dt><dd className="font-medium">{testReference(attempt.reservationId)}</dd></div>
            </dl>
            <p className="leading-relaxed text-dark/70">Your booking stays pending until RestNest confirms the transfer.</p>
            <button type="button" className="underline underline-offset-4" disabled={busy} onClick={() => void run('status?id=' + encodeURIComponent(attempt.id))}>Check payment status</button>
          </div> : null}
          {attempt.paymentProvider !== 'etransfer' && ['ready', 'requires_action', 'pending'].includes(attempt.state) ? <div className="mt-6 space-y-5">
            <StripeTestPayment attempt={attempt} onAttempt={setAttempt} />
          </div> : null}
          {attempt.message ? <p className="mt-6 border border-gold/20 bg-gold/5 p-4 text-sm leading-relaxed">{attempt.message}</p> : null}
          {attempt.state === 'paid' ? <div className="mt-7 overflow-hidden border border-gold/30 bg-[#fbfaf7] text-dark">
            <div className="flex flex-col gap-5 border-b border-gold/20 px-5 py-6 sm:flex-row sm:items-center sm:justify-between md:px-7">
              <div className="flex items-center gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gold text-white shadow-[0_8px_24px_rgba(172,149,118,0.28)]" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6"><path strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.25 4.25L19 7" /></svg>
                </span>
                <div><p className="font-semibold">{attempt.remainingCents > 0 ? 'Your deposit is confirmed' : 'Your stay is confirmed'}</p><p className="mt-1 text-xs text-dark/55">Confirmation {testReference(attempt.reservationId)}</p></div>
              </div>
              <span className="w-fit border border-gold/40 bg-gold/10 px-3 py-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-gold">Test mode</span>
            </div>
            {propertyImageUrl ? <div className="relative aspect-[16/7] w-full overflow-hidden border-b border-gold/20 bg-gold/10">
              <Image src={propertyImageUrl} alt={`${attempt.quote.title} property`} fill sizes="(min-width: 768px) 55vw, 100vw" className="object-cover" />
            </div> : null}
            <dl className="grid gap-px bg-gold/15 sm:grid-cols-2">
              <div className="bg-white/90 px-5 py-5 sm:col-span-2 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Property</dt><dd className="mt-2 text-sm font-medium">{attempt.quote.title}</dd></div>
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Check-in</dt><dd className="mt-2 text-sm font-medium">{displayDate(attempt.quote.checkIn)}</dd></div>
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Check-out</dt><dd className="mt-2 text-sm font-medium">{displayDate(attempt.quote.checkOut)}</dd></div>
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Length of stay</dt><dd className="mt-2 text-sm font-medium">{attempt.quote.nights} {attempt.quote.nights === 1 ? 'night' : 'nights'}</dd></div>
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Guests</dt><dd className="mt-2 text-sm font-medium">{attempt.quote.guests} {attempt.quote.guests === 1 ? 'guest' : 'guests'}</dd></div>
            </dl>
            <div className="grid gap-4 border-t border-gold/20 px-5 py-6 sm:grid-cols-2 md:px-7">
              <div><p className="text-xs text-dark/55">Amount paid</p><p className="mt-1 text-xl font-semibold">{money(attempt.paidCents)}</p></div>
              <div className="sm:text-right"><p className="text-xs text-dark/55">Balance remaining</p><p className="mt-1 text-xl font-semibold">{money(attempt.remainingCents)}</p>{attempt.quote.balanceDueDate && attempt.remainingCents > 0 ? <p className="mt-1 text-xs text-dark/70">Due {displayDate(attempt.quote.balanceDueDate)}</p> : null}</div>
            </div>
            <div className="border-t border-gold/20 px-5 py-5 md:px-7"><Link className={`${button} inline-flex items-center justify-center`} href={`/guest?email=${encodeURIComponent(attempt.guest.email)}&reservation=${encodeURIComponent(testReference(attempt.reservationId))}`}>View booking</Link></div>
          </div> : null}
          {attempt.state !== 'paid' && attempt.paymentProvider !== 'etransfer' ? <p className="mt-5 text-xs text-dark/50">Quote expires: {new Date(attempt.expiresAt).toLocaleTimeString()}</p> : null}
          {!(attempt.paymentProvider === 'etransfer' && attempt.state === 'pending') ? <button className="mt-6 text-sm text-dark underline underline-offset-4" disabled={busy} onClick={startOver}>{attempt.state === 'paid' ? 'Start another booking' : 'Edit stay details'}</button> : null}
        </div>}
        {error ? <p role="alert" className="mt-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
        {savedId && (error || !attempt) ? <button disabled={busy} className={`${button} mt-5`} onClick={() => void run(`status?id=${encodeURIComponent(savedId)}`)}>Retry status of existing attempt</button> : null}
        {busy ? <p role="status" className="mt-4 text-sm text-dark/60">Please wait…</p> : null}
      </section>
      <aside className="h-fit self-start border border-gold/30 bg-gold/5 p-6 text-dark rounded-none md:sticky md:top-6 md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-dark/70">Your stay</p><h2 className="mt-3 text-2xl font-light">{attempt?.quote.title ?? propertyTitle}</h2>
        {attempt ? <><dl className="mt-8 space-y-4 text-sm">{attempt.quote.components.map((component, index) => <div key={`${component.title}-${index}`} className="flex justify-between gap-4"><dt className="text-dark/70">{component.title}</dt><dd>{money(component.cents)}</dd></div>)}</dl><div className="mt-6 flex justify-between gap-4 border-t border-gold/30 pt-6"><span>Total CAD</span><strong aria-live="polite" className="text-xl text-dark">{money(attempt.quote.totalCents)}</strong></div>
          {attempt.state !== 'paid' ? <dl className="mt-5 space-y-3 border-t border-gold/30 pt-5 text-sm">
            <div className="flex justify-between gap-4"><dt>{attempt.quote.balanceDueDate ? 'Deposit due now (50%)' : 'Due now'}</dt><dd className="font-semibold tabular-nums">{money(attempt.dueNowCents)}</dd></div>
            {attempt.quote.balanceDueDate ? <div className="flex justify-between gap-4"><dt>Balance due {displayDate(attempt.quote.balanceDueDate)}</dt><dd className="font-semibold tabular-nums">{money(attempt.quote.totalCents - attempt.dueNowCents)}</dd></div> : null}
          </dl> : null}</> : <p className="mt-6 text-sm leading-relaxed text-dark/70">Your selected dates and guest details will appear here before payment.</p>}
      </aside>
    </div>
  </div>
}
