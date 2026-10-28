'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import type { publicAttempt, Outcome } from '@/lib/checkout/domain'
import { checkoutRequest, initializeCheckout, forgetMissingAttempt, storageGet, storageSet, storageRemove } from '@/lib/checkout/client'

type Attempt = ReturnType<typeof publicAttempt>
const money = (cents: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(cents / 100)
const field = 'mt-2 min-h-12 w-full border-2 border-dark/20 bg-white px-4 py-3 text-sm text-dark transition-colors hover:border-gold/50 focus:border-gold focus:outline-none focus:ring-2 focus:ring-dark rounded-none'
const button = 'min-h-12 border border-gold bg-gold px-6 py-4 text-sm font-semibold uppercase tracking-wide text-white transition-colors hover:bg-gold/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50 rounded-none'
const labels = { quoted: 'Review your quote', ready: 'Ready for test payment', requires_action: 'Bank verification', pending: 'Confirming payment', paid: 'Booking confirmed', failed: 'Payment not completed' }

const displayDate = (value: string) => new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
const testReference = (value?: string) => value ?? 'RN-STG-PENDING'

type Confirmation = { id: string; operationKey: string; outcome: Outcome; acceptedCents: number }
const api = (action: string, body?: Record<string, unknown>) => checkoutRequest<Attempt>(action, body)

function savedConfirmation(key: string): Confirmation | null {
  try {
    const value = JSON.parse(storageGet(key) ?? 'null')
    return value && typeof value.id === 'string' && typeof value.operationKey === 'string' && typeof value.outcome === 'string' && Number.isInteger(value.acceptedCents) ? value : null
  } catch { return null }
}

/** Fictional outcomes exercise checkout without collecting cards or calling a payment provider. */
export default function CheckoutPayment({ propertyId, propertyTitle, propertyImageUrl }: { propertyId: string; propertyTitle: string; propertyImageUrl: string | null }) {
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [outcome, setOutcome] = useState<Outcome>('success')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [operation, setOperation] = useState('')
  const [savedId, setSavedId] = useState<string | null>(null)
  const [pendingConfirmation, setPendingConfirmation] = useState<Confirmation | null>(null)
  const [returnUrl, setReturnUrl] = useState('/properties')
  const referenceKey = `checkout-preview:${propertyId}`
  const confirmationKey = `${referenceKey}:confirmation`
  const quoteOperationKey = `${referenceKey}:quote-operation`
  const prefillKey = `restnest-staging-checkout-prefill:${propertyId}`
  const activeStep = !attempt || attempt.state === 'quoted' ? 0 : 1

  useEffect(() => {
    let active = true
    let prefill: { checkIn?: string; checkOut?: string; guests?: number; name?: string; email?: string; phone?: string; returnUrl?: string } = {}
    try { prefill = JSON.parse(sessionStorage.getItem(prefillKey) || '{}') } catch { /* Missing prefill is handled below. */ }
    if (prefill.returnUrl?.startsWith('/properties/')) setReturnUrl(prefill.returnUrl)
    setOperation(crypto.randomUUID())
    const saved = storageGet(referenceKey)
    const storedConfirmation = savedConfirmation(confirmationKey)
    const pending = storedConfirmation?.id === saved ? storedConfirmation : null
    setPendingConfirmation(pending)
    if (pending) { setOperation(pending.operationKey); setOutcome(pending.outcome) }
    if (saved) {
      setSavedId(saved)
      setBusy(true)
      api(`status?id=${encodeURIComponent(saved)}`).then(value => { if (active) setAttempt(value) }).catch(reason => {
        if (!active) return
        setError(reason instanceof Error ? reason.message : 'Could not restore checkout.')
        if (forgetMissingAttempt(reason)) { storageRemove(referenceKey); storageRemove(confirmationKey); setSavedId(null); setPendingConfirmation(null) }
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
  }, [propertyId, prefillKey, referenceKey, confirmationKey, quoteOperationKey])

  async function run(action: string, body?: Record<string, unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (action === 'quote') await initializeCheckout()
      if (action === 'confirm' && body?.operationKey) {
        const pending = body as Confirmation
        setPendingConfirmation(pending)
        storageSet(confirmationKey, JSON.stringify(pending))
      }
      const next = await api(action, body)
      setAttempt(next)
      setSavedId(next.id)
      storageSet(referenceKey, next.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong. Check the existing attempt before retrying.')
      if (forgetMissingAttempt(reason)) { storageRemove(referenceKey); storageRemove(confirmationKey); setSavedId(null); setAttempt(null); setPendingConfirmation(null) }
    }
    finally { setBusy(false) }
  }

  function startOver() {
    storageRemove(referenceKey)
    storageRemove(confirmationKey)
    storageRemove(quoteOperationKey)
    window.location.assign(returnUrl)
  }

  return <div className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16">
    <Link href="/properties" className="text-sm text-dark/70 underline underline-offset-4 transition-colors hover:text-dark focus-visible:outline-dark focus-visible:outline-2 focus-visible:outline-offset-2">← Back to properties</Link>
    <p className="mt-10 text-xs uppercase tracking-[0.25em] text-gold">RestNest · staging checkout</p>
    <h1 className="mt-3 text-3xl font-light text-dark md:text-5xl">Your next stay, all in one place.</h1>
    <p className="mt-4 text-dark/70">{propertyTitle}</p>
    <ol className="mt-8 flex flex-wrap gap-4 border-b border-gold/20 pb-6 text-sm md:gap-8" aria-label="Checkout steps">
      {['Review', 'Payment'].map((label, index) => <li key={label} className="flex items-center gap-2" aria-current={index === activeStep ? 'step' : undefined}>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center border-2 text-xs font-semibold ${index <= activeStep ? 'border-gold bg-gold text-white' : 'border-dark/20 text-dark/50'}`}>{index + 1}</span>
        <span className={index === activeStep ? 'font-semibold text-dark' : 'text-dark/60'}>{label}</span>
      </li>)}
    </ol>
    <div className="mt-8 grid gap-8 md:grid-cols-[1.2fr_1fr]">
      <section className="border-2 border-dark/10 bg-white p-6 rounded-none md:p-8">
        {!attempt && savedId ? <div><h2 className="text-2xl font-light text-dark">Recover existing checkout</h2><p className="mt-4 text-sm text-dark/70">Your checkout reference is preserved. Check its status before starting another attempt.</p><button className="mt-5 text-sm underline underline-offset-4" disabled={busy} onClick={startOver}>Return to the property</button></div> : !attempt ? <div aria-live="polite"><h2 className="text-2xl font-light text-dark">Preparing your review</h2><p className="mt-4 text-sm leading-relaxed text-dark/70">We’re carrying over the dates, guests, and contact details you entered on the property page.</p>{!busy && <button className="mt-6 text-sm text-dark underline underline-offset-4" onClick={startOver}>Return to the property</button>}</div> : <div aria-live="polite">
          <h2 className="text-2xl font-light text-dark">{labels[attempt.state]}</h2>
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
          {attempt.state === 'quoted' ? <div className="mt-6 space-y-5"><p className="text-sm leading-relaxed">A pending booking is now visible in the staging dashboard. Review the total before continuing to the test payment.</p><button className={button} disabled={busy} onClick={() => void run('setup', { id: attempt.id })}>Continue to payment</button></div> : null}
          {attempt.state === 'ready' ? <div className="mt-6 space-y-5">
            <label className="block text-sm">Staging payment scenario<select className={field} disabled={busy || Boolean(pendingConfirmation)} value={outcome} onChange={event => setOutcome(event.target.value as Outcome)}>
              <option value="success">Payment succeeds</option><option value="decline">Card declined</option><option value="authentication">Bank verification required</option><option value="timeout">Response timeout, then reconcile</option><option value="unavailable">Dates became unavailable</option><option value="price-change">Price changed before confirmation</option>
            </select></label>
            <p className="text-sm leading-relaxed text-dark/70">This staging step reproduces the final states without collecting card details. The live adapter will later use Hostaway and its connected Stripe account.</p>
            <button className={button} disabled={busy} onClick={() => void run('confirm', pendingConfirmation ?? { id: attempt.id, operationKey: operation, outcome, acceptedCents: attempt.quote.totalCents })}>{pendingConfirmation ? 'Retry same payment' : 'Complete test payment'} · {money(attempt.quote.totalCents)}</button>
          </div> : null}
          {attempt.state === 'requires_action' ? <div className="mt-6 space-y-4"><p className="text-sm">This is a fictional bank verification step. No bank or Stripe request is made.</p><div className="flex flex-wrap gap-3"><button disabled={busy} className={button} onClick={() => void run('confirm', { id: attempt.id, authentication: 'complete' })}>Complete test verification</button><button disabled={busy} className="min-h-12 border border-gold px-6 py-4 text-sm font-medium text-dark transition-colors hover:bg-gold/10 focus-visible:outline-dark focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 rounded-none" onClick={() => void run('confirm', { id: attempt.id, authentication: 'cancel' })}>Cancel verification</button></div></div> : null}
          {attempt.message ? <p className="mt-6 border border-gold/20 bg-gold/5 p-4 text-sm leading-relaxed">{attempt.message}</p> : null}
          {attempt.state === 'pending' ? <button disabled={busy} className={`${button} mt-5`} onClick={() => void run(`status?id=${attempt.id}`)}>Check existing attempt</button> : null}
          {attempt.state === 'paid' ? <div className="mt-7 overflow-hidden border border-gold/30 bg-[#fbfaf7] text-dark">
            <div className="flex flex-col gap-5 border-b border-gold/20 px-5 py-6 sm:flex-row sm:items-center sm:justify-between md:px-7">
              <div className="flex items-center gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gold text-white shadow-[0_8px_24px_rgba(172,149,118,0.28)]" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6"><path strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.25 4.25L19 7" /></svg>
                </span>
                <div><p className="font-semibold">Your stay is confirmed</p><p className="mt-1 text-xs text-dark/55">Confirmation {testReference(attempt.reservationId)}</p></div>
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
              <div className="sm:text-right"><p className="text-xs text-dark/55">Balance remaining</p><p className="mt-1 text-xl font-semibold">{money(attempt.remainingCents)}</p></div>
            </div>
            <div className="border-t border-gold/20 bg-gold/5 px-5 py-4 text-xs leading-relaxed text-dark/65 md:px-7"><strong className="text-dark">Staging flow completed successfully.</strong> The booking is confirmed and paid in the staging dashboard. No live Hostaway reservation or Stripe charge was created.</div>
            <div className="border-t border-gold/20 px-5 py-5 md:px-7"><Link className={`${button} inline-flex items-center justify-center`} href={`/guest?email=${encodeURIComponent(attempt.guest.email)}&reservation=${encodeURIComponent(testReference(attempt.reservationId))}`}>View booking</Link></div>
          </div> : null}
          {attempt.state !== 'paid' ? <p className="mt-5 text-xs text-dark/50">Quote expires: {new Date(attempt.expiresAt).toLocaleTimeString()}</p> : null}
          <button className="mt-6 text-sm text-dark underline underline-offset-4" disabled={busy} onClick={startOver}>{attempt.state === 'paid' ? 'Create another test booking' : 'Edit stay details'}</button>
        </div>}
        {error ? <p role="alert" className="mt-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
        {savedId && (error || !attempt) ? <button disabled={busy} className={`${button} mt-5`} onClick={() => void run(`status?id=${encodeURIComponent(savedId)}`)}>Retry status of existing attempt</button> : null}
        {busy ? <p role="status" className="mt-4 text-sm text-dark/60">Please wait…</p> : null}
      </section>
      <aside className="h-fit self-start border border-gold/30 bg-gold/5 p-6 text-dark rounded-none md:sticky md:top-6 md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-dark/70">Your stay</p><h2 className="mt-3 text-2xl font-light">{attempt?.quote.title ?? propertyTitle}</h2>
        {attempt ? <><dl className="mt-8 space-y-4 text-sm">{attempt.quote.components.map(component => <div key={component.title} className="flex justify-between gap-4"><dt className="text-dark/70">{component.title}</dt><dd>{money(component.cents)}</dd></div>)}</dl><div className="mt-6 flex justify-between gap-4 border-t border-gold/30 pt-6"><span>Total CAD</span><strong className="text-xl text-dark">{money(attempt.quote.totalCents)}</strong></div></> : <p className="mt-6 text-sm leading-relaxed text-dark/70">Your selected dates and guest details will appear here before payment.</p>}
        <p className="mt-8 border-t border-gold/20 pt-6 text-xs leading-relaxed text-dark/70">Staging only. Availability and pricing are calculated for the test flow; Hostaway and Stripe are not mutated.</p>
      </aside>
    </div>
  </div>
}
