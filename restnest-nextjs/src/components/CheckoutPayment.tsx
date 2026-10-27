'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Listbox, ListboxButton, ListboxLabel, ListboxOption, ListboxOptions } from '@headlessui/react'
import CheckoutCalendar from '@/components/CheckoutCalendar'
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
export default function CheckoutPayment({ propertyId, propertyTitle, maxGuests }: { propertyId: string; propertyTitle: string; maxGuests: number }) {
  const guestLimit = Number.isFinite(maxGuests) ? Math.max(1, Math.min(40, Math.floor(maxGuests))) : 1
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')
  const [guests, setGuests] = useState(Math.min(2, guestLimit))
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [outcome, setOutcome] = useState<Outcome>('success')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [operation, setOperation] = useState('')
  const [quoteOperation, setQuoteOperation] = useState('')
  const [savedId, setSavedId] = useState<string | null>(null)
  const [pendingConfirmation, setPendingConfirmation] = useState<Confirmation | null>(null)
  const referenceKey = `checkout-preview:${propertyId}`
  const confirmationKey = `${referenceKey}:confirmation`
  const activeStep = !attempt ? 0 : attempt.state === 'quoted' ? 1 : 2

  useEffect(() => {
    let active = true
    let prefill: { checkIn?: string; checkOut?: string; guests?: number; name?: string; email?: string; phone?: string } = {}
    try { prefill = JSON.parse(sessionStorage.getItem(`restnest-staging-checkout-prefill:${propertyId}`) || '{}') } catch { /* Optional prefill. */ }
    const date = new Date()
    date.setUTCDate(date.getUTCDate() + 30)
    setCheckIn(prefill.checkIn || date.toISOString().slice(0, 10))
    date.setUTCDate(date.getUTCDate() + 3)
    setCheckOut(prefill.checkOut || date.toISOString().slice(0, 10))
    if (Number.isInteger(prefill.guests)) setGuests(Math.max(1, Math.min(guestLimit, Number(prefill.guests))))
    setGuestName(prefill.name || '')
    setGuestEmail(prefill.email || '')
    setGuestPhone(prefill.phone || '')
    setQuoteOperation(crypto.randomUUID())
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
    } else setBusy(false)
    return () => { active = false }
  }, [referenceKey, confirmationKey])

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

  function reset() {
    setAttempt(null)
    setError('')
    setSavedId(null)
    setPendingConfirmation(null)
    setOperation(crypto.randomUUID())
    setQuoteOperation(crypto.randomUUID())
    storageRemove(referenceKey)
    storageRemove(confirmationKey)
  }

  return <div className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16">
    <Link href="/properties" className="text-sm text-dark/70 underline underline-offset-4 transition-colors hover:text-dark focus-visible:outline-dark focus-visible:outline-2 focus-visible:outline-offset-2">← Back to properties</Link>
    <div className="mt-8 border border-gold/20 bg-gold/5 p-4 text-sm leading-relaxed text-dark md:p-6" role="note">
      <strong>Staging checkout.</strong> This creates a test booking in the staging dashboard and updates its payment state. No live Hostaway reservation or Stripe charge is created.
    </div>
    <p className="mt-10 text-xs uppercase tracking-[0.25em] text-gold">RestNest · staging checkout</p>
    <h1 className="mt-3 text-3xl font-light text-dark md:text-5xl">Your next stay, all in one place.</h1>
    <p className="mt-4 text-dark/70">{propertyTitle}</p>
    <ol className="mt-8 flex flex-wrap gap-4 border-b border-gold/20 pb-6 text-sm md:gap-8" aria-label="Checkout steps">
      {['Your stay', 'Review', 'Payment'].map((label, index) => <li key={label} className="flex items-center gap-2" aria-current={index === activeStep ? 'step' : undefined}>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center border-2 text-xs font-semibold ${index <= activeStep ? 'border-gold bg-gold text-white' : 'border-dark/20 text-dark/50'}`}>{index + 1}</span>
        <span className={index === activeStep ? 'font-semibold text-dark' : 'text-dark/60'}>{label}</span>
      </li>)}
    </ol>
    <div className="mt-8 grid gap-8 md:grid-cols-[1.2fr_1fr]">
      <section className="border-2 border-dark/10 bg-white p-6 rounded-none md:p-8">
        {!attempt && savedId ? <div><h2 className="text-2xl font-light text-dark">Recover existing checkout</h2><p className="mt-4 text-sm text-dark/70">Your checkout reference is preserved. Check its status before starting another attempt.</p><button className="mt-5 text-sm underline underline-offset-4" disabled={busy} onClick={reset}>Discard reference and start again</button></div> : !attempt ? <form onSubmit={event => { event.preventDefault(); void run('quote', { propertyId, checkIn, checkOut, guests, name: guestName, email: guestEmail, phone: guestPhone, operationKey: quoteOperation }) }}>
          <h2 className="text-2xl font-light text-dark">Choose your stay</h2>
          <fieldset disabled={busy} className="mt-6 space-y-5">
            {quoteOperation && <CheckoutCalendar checkIn={checkIn} checkOut={checkOut} onChange={(start, end) => { setCheckIn(start); setCheckOut(end); setQuoteOperation(crypto.randomUUID()) }} />}
            <Listbox as="div" name="guests" value={guests} disabled={busy} onChange={(count: number) => { setGuests(count); setQuoteOperation(crypto.randomUUID()) }}>
              <ListboxLabel className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-dark">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="h-5 w-5 text-gold" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" /></svg>
                Number of Guests <span className="text-red-500">*</span>
              </ListboxLabel>
              <ListboxButton className="flex h-11 w-full items-center justify-between gap-3 rounded-none border-2 border-dark/20 bg-white px-4 py-2 text-left text-sm text-dark transition-colors hover:border-gold/50 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20 disabled:opacity-50 max-lg:h-14 max-lg:text-base">
                <span>{guests} {guests === 1 ? 'guest' : 'guests'}</span>
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m5 7 5 5 5-5" /></svg>
              </ListboxButton>
              <ListboxOptions anchor="bottom start" className="z-[100] max-h-60 w-[var(--button-width)] overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:rgba(172,149,118,0.3)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-gold/30 [&::-webkit-scrollbar-thumb:hover]:bg-gold/40 rounded-none border border-gold/40 bg-white py-1 shadow-lg outline-none [--anchor-gap:4px] [--anchor-padding:12px] [--anchor-max-height:15rem]">
                {Array.from({ length: guestLimit }, (_, index) => index + 1).map(count => <ListboxOption key={count} value={count} className={({ selected, focus }) => `flex min-h-11 cursor-pointer select-none items-center justify-between gap-3 px-4 py-2.5 text-sm max-lg:text-base ${selected ? 'bg-gold font-semibold text-white' : focus ? 'bg-gold/15 text-dark' : 'text-dark'}`}>
                  {({ selected }) => <><span>{count} {count === 1 ? 'guest' : 'guests'}</span>{selected && <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m4 10 4 4 8-8" /></svg>}</>}
                </ListboxOption>)}
              </ListboxOptions>
            </Listbox>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-dark sm:col-span-2">Full name<input className={field} required value={guestName} onChange={event => { setGuestName(event.target.value); setQuoteOperation(crypto.randomUUID()) }} autoComplete="name" /></label>
              <label className="block text-sm font-medium text-dark">Email address<input className={field} required type="email" value={guestEmail} onChange={event => { setGuestEmail(event.target.value); setQuoteOperation(crypto.randomUUID()) }} autoComplete="email" /></label>
              <label className="block text-sm font-medium text-dark">Phone number<input className={field} required type="tel" value={guestPhone} onChange={event => { setGuestPhone(event.target.value); setQuoteOperation(crypto.randomUUID()) }} autoComplete="tel" /></label>
            </div>
            <button className={button} disabled={busy || !quoteOperation || !checkIn || !checkOut || !guestName || !guestEmail || !guestPhone}>{busy ? 'Getting quote…' : 'Review booking'}</button>
          </fieldset>
        </form> : <div aria-live="polite">
          <h2 className="text-2xl font-light text-dark">{labels[attempt.state]}</h2>
          <p className="mt-4 text-sm text-dark/70">{attempt.quote.checkIn} → {attempt.quote.checkOut} · {attempt.quote.nights} nights · {attempt.quote.guests} guests</p>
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
            <dl className="grid gap-px bg-gold/15 sm:grid-cols-2">
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Property</dt><dd className="mt-2 text-sm font-medium">{attempt.quote.title}</dd></div>
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Guests</dt><dd className="mt-2 text-sm font-medium">{attempt.quote.guests} {attempt.quote.guests === 1 ? 'guest' : 'guests'}</dd></div>
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Check-in</dt><dd className="mt-2 text-sm font-medium">{displayDate(attempt.quote.checkIn)}</dd></div>
              <div className="bg-white/90 px-5 py-5 md:px-7"><dt className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-dark/45">Check-out</dt><dd className="mt-2 text-sm font-medium">{displayDate(attempt.quote.checkOut)}</dd></div>
            </dl>
            <div className="grid gap-4 border-t border-gold/20 px-5 py-6 sm:grid-cols-2 md:px-7">
              <div><p className="text-xs text-dark/55">Amount paid</p><p className="mt-1 text-xl font-semibold">{money(attempt.paidCents)}</p></div>
              <div className="sm:text-right"><p className="text-xs text-dark/55">Balance remaining</p><p className="mt-1 text-xl font-semibold">{money(attempt.remainingCents)}</p></div>
            </div>
            <div className="border-t border-gold/20 bg-gold/5 px-5 py-4 text-xs leading-relaxed text-dark/65 md:px-7"><strong className="text-dark">Staging flow completed successfully.</strong> The booking is confirmed and paid in the staging dashboard. No live Hostaway reservation or Stripe charge was created.</div>
            <div className="border-t border-gold/20 px-5 py-5 md:px-7"><Link className={`${button} inline-flex items-center justify-center`} href={`/guest?email=${encodeURIComponent(attempt.guest.email)}&reservation=${encodeURIComponent(testReference(attempt.reservationId))}`}>Open guest portal</Link></div>
          </div> : null}
          {attempt.state !== 'paid' ? <p className="mt-5 text-xs text-dark/50">Quote expires: {new Date(attempt.expiresAt).toLocaleTimeString()}</p> : null}
          <button className="mt-6 text-sm text-dark underline underline-offset-4" disabled={busy} onClick={reset}>{attempt.state === 'paid' ? 'Create another test booking' : 'Start a new checkout'}</button>
        </div>}
        {error ? <p role="alert" className="mt-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
        {savedId && (error || !attempt) ? <button disabled={busy} className={`${button} mt-5`} onClick={() => void run(`status?id=${encodeURIComponent(savedId)}`)}>Retry status of existing attempt</button> : null}
        {busy ? <p role="status" className="mt-4 text-sm text-dark/60">Please wait…</p> : null}
      </section>
      <aside className="h-fit border border-gold/30 bg-gold/5 p-6 text-dark rounded-none md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-dark/70">Your stay</p><h2 className="mt-3 text-2xl font-light">{attempt?.quote.title ?? propertyTitle}</h2>
        {attempt ? <><dl className="mt-8 space-y-4 text-sm">{attempt.quote.components.map(component => <div key={component.title} className="flex justify-between gap-4"><dt className="text-dark/70">{component.title}</dt><dd>{money(component.cents)}</dd></div>)}</dl><div className="mt-6 flex justify-between gap-4 border-t border-gold/30 pt-6"><span>Total CAD</span><strong className="text-xl text-dark">{money(attempt.quote.totalCents)}</strong></div></> : <p className="mt-6 text-sm leading-relaxed text-dark/70">Your selected dates and guest details will appear here before payment.</p>}
        <p className="mt-8 border-t border-gold/20 pt-6 text-xs leading-relaxed text-dark/70">Staging only. Availability and pricing are calculated for the test flow; Hostaway and Stripe are not mutated.</p>
      </aside>
    </div>
  </div>
}
