'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { publicAttempt, Outcome } from '@/lib/checkout/domain'
import { checkoutRequest, initializeCheckout, forgetMissingAttempt, storageGet, storageSet, storageRemove } from '@/lib/checkout/client'

type Attempt = ReturnType<typeof publicAttempt>
const money = (cents: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(cents / 100)
const field = 'mt-2 w-full rounded-lg border border-dark/20 bg-white px-4 py-3 text-dark focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20'
const button = 'rounded-lg bg-dark px-6 py-3 font-semibold text-white transition hover:bg-dark/90 disabled:cursor-wait disabled:opacity-50'
const labels = { quoted: 'Review your quote', ready: 'Ready for simulation', requires_action: 'Bank verification simulation', pending: 'Checking simulated payment', paid: 'Simulated payment complete', failed: 'Simulation stopped' }

type Confirmation = { id: string; operationKey: string; outcome: Outcome; acceptedCents: number }
const api = (action: string, body?: Record<string, unknown>) => checkoutRequest<Attempt>(action, body)

function savedConfirmation(key: string): Confirmation | null {
  try {
    const value = JSON.parse(storageGet(key) ?? 'null')
    return value && typeof value.id === 'string' && typeof value.operationKey === 'string' && typeof value.outcome === 'string' && Number.isInteger(value.acceptedCents) ? value : null
  } catch { return null }
}

/** Fictional outcomes exercise checkout without collecting cards or calling a payment provider. */
export default function CheckoutPayment({ propertyId, propertyTitle }: { propertyId: string; propertyTitle: string }) {
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')
  const [guests, setGuests] = useState(2)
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

  useEffect(() => {
    let active = true
    const date = new Date()
    date.setUTCDate(date.getUTCDate() + 30)
    setCheckIn(date.toISOString().slice(0, 10))
    date.setUTCDate(date.getUTCDate() + 3)
    setCheckOut(date.toISOString().slice(0, 10))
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

  return <div className="mx-auto max-w-5xl px-5 py-12 md:py-20">
    <Link href="/properties" className="text-sm text-dark/70 underline underline-offset-4">← Back to properties</Link>
    <div className="mt-8 border-l-4 border-gold bg-gold/10 px-5 py-4 text-sm leading-relaxed text-dark" role="note">
      <strong>Local checkout simulation.</strong> No reservation is created and no money is charged. Prices, taxes and availability are fictional. Do not enter card details.
    </div>
    <p className="mt-10 text-xs uppercase tracking-[0.25em] text-gold">RestNest · checkout preview</p>
    <h1 className="mt-3 text-3xl font-light text-dark md:text-5xl">Your next stay, all in one place.</h1>
    <p className="mt-4 text-dark/70">{propertyTitle}</p>
    <ol className="mt-8 flex gap-5 border-b border-dark/10 pb-5 text-sm text-dark/60" aria-label="Checkout steps">
      <li className={!attempt ? 'font-semibold text-dark' : ''}>1. Your stay</li><li className={attempt?.state === 'quoted' ? 'font-semibold text-dark' : ''}>2. Review</li><li className={attempt && attempt.state !== 'quoted' ? 'font-semibold text-dark' : ''}>3. Test payment</li>
    </ol>
    <div className="mt-8 grid gap-8 md:grid-cols-[1.2fr_1fr]">
      <section className="rounded-xl border border-dark/10 bg-white p-6 md:p-8">
        {!attempt && savedId ? <div><h2 className="text-2xl font-light text-dark">Recover existing simulation</h2><p className="mt-4 text-sm text-dark/70">Your checkout reference is preserved. Check its status before starting another attempt.</p><button className="mt-5 text-sm underline underline-offset-4" disabled={busy} onClick={reset}>Discard reference and start a new simulation</button></div> : !attempt ? <form onSubmit={event => { event.preventDefault(); void run('quote', { propertyId, checkIn, checkOut, guests, operationKey: quoteOperation }) }}>
          <h2 className="text-2xl font-light text-dark">Choose your stay</h2>
          <fieldset disabled={busy} className="mt-6 space-y-5">
            <label className="block text-sm">Check-in<input type="date" required value={checkIn} onChange={event => { setCheckIn(event.target.value); setQuoteOperation(crypto.randomUUID()) }} className={field} /></label>
            <label className="block text-sm">Check-out<input type="date" required value={checkOut} onChange={event => { setCheckOut(event.target.value); setQuoteOperation(crypto.randomUUID()) }} className={field} /></label>
            <label className="block text-sm">Guests<input type="number" min="1" max="40" required value={guests} onChange={event => { setGuests(Number(event.target.value)); setQuoteOperation(crypto.randomUUID()) }} className={field} /></label>
            <button className={button} disabled={busy || !quoteOperation}>{busy ? 'Getting quote…' : 'Review simulated quote'}</button>
          </fieldset>
        </form> : <div aria-live="polite">
          <h2 className="text-2xl font-light text-dark">{labels[attempt.state]}</h2>
          <p className="mt-4 text-sm text-dark/70">{attempt.quote.checkIn} → {attempt.quote.checkOut} · {attempt.quote.nights} nights · {attempt.quote.guests} guests</p>
          {attempt.state === 'quoted' ? <div className="mt-6 space-y-5"><p className="text-sm leading-relaxed">Review the fictional total. Continuing only prepares this local simulation; it does not save or verify a payment card.</p><button className={button} disabled={busy} onClick={() => void run('setup', { id: attempt.id })}>Continue to test payment</button></div> : null}
          {attempt.state === 'ready' ? <div className="mt-6 space-y-5">
            <label className="block text-sm">Test scenario<select className={field} disabled={busy || Boolean(pendingConfirmation)} value={outcome} onChange={event => setOutcome(event.target.value as Outcome)}>
              <option value="success">Payment succeeds</option><option value="decline">Card declined</option><option value="authentication">Bank verification required</option><option value="timeout">Response timeout, then reconcile</option><option value="unavailable">Dates became unavailable</option><option value="price-change">Price changed before confirmation</option>
            </select></label>
            <p className="text-sm leading-relaxed text-dark/70">The eventual integration will use Hostaway’s connected Stripe account. This preview uses no Stripe account and collects no card details.</p>
            <button className={button} disabled={busy} onClick={() => void run('confirm', pendingConfirmation ?? { id: attempt.id, operationKey: operation, outcome, acceptedCents: attempt.quote.totalCents })}>{pendingConfirmation ? 'Retry same simulation' : 'Simulate payment'} · {money(attempt.quote.totalCents)}</button>
          </div> : null}
          {attempt.state === 'requires_action' ? <div className="mt-6 space-y-4"><p className="text-sm">This is a fictional bank verification step. No bank or Stripe request is made.</p><div className="flex flex-wrap gap-3"><button disabled={busy} className={button} onClick={() => void run('confirm', { id: attempt.id, authentication: 'complete' })}>Complete test verification</button><button disabled={busy} className="rounded-lg border px-5 py-3" onClick={() => void run('confirm', { id: attempt.id, authentication: 'cancel' })}>Cancel verification</button></div></div> : null}
          {attempt.message ? <p className="mt-5 rounded-lg bg-gold/10 p-4 text-sm">{attempt.message}</p> : null}
          {attempt.state === 'pending' ? <button disabled={busy} className={`${button} mt-5`} onClick={() => void run(`status?id=${attempt.id}`)}>Check existing attempt</button> : null}
          {attempt.state === 'paid' ? <div className="mt-6 rounded-lg bg-green-50 p-5 text-sm leading-relaxed text-green-900"><strong>Simulation only — no real booking or payment.</strong><p className="mt-2 break-all">Test reference: {attempt.reservationId}</p><p>Simulated paid: {money(attempt.paidCents)} · Remaining: {money(attempt.remainingCents)}</p></div> : null}
          <p className="mt-5 text-xs text-dark/50">Quote expires: {new Date(attempt.expiresAt).toLocaleTimeString()}</p>
          <button className="mt-6 text-sm text-dark underline underline-offset-4" disabled={busy} onClick={reset}>Start a new simulation</button>
        </div>}
        {error ? <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
        {savedId && (error || !attempt) ? <button disabled={busy} className={`${button} mt-5`} onClick={() => void run(`status?id=${encodeURIComponent(savedId)}`)}>Retry status of existing attempt</button> : null}
        {busy ? <p role="status" className="mt-4 text-sm text-dark/60">Please wait…</p> : null}
      </section>
      <aside className="h-fit rounded-xl bg-dark p-6 text-white md:p-8">
        <p className="text-xs uppercase tracking-[0.2em] text-gold">Your stay</p><h2 className="mt-3 text-2xl font-light">{attempt?.quote.title ?? propertyTitle}</h2>
        {attempt ? <><dl className="mt-8 space-y-4 text-sm">{attempt.quote.components.map(component => <div key={component.title} className="flex justify-between gap-4"><dt className="text-white/70">{component.title}</dt><dd>{money(component.cents)}</dd></div>)}</dl><div className="mt-6 flex justify-between border-t border-white/20 pt-5"><span>Total CAD</span><strong className="text-xl text-gold">{money(attempt.quote.totalCents)}</strong></div></> : <p className="mt-6 text-sm leading-relaxed text-white/65">Choose your dates to see the server-calculated simulation, including fictional cleaning and taxes.</p>}
        <p className="mt-8 text-xs leading-relaxed text-white/50">This local preview does not indicate availability or a price offered by Hostaway. Existing public booking inquiries continue through their current flow.</p>
      </aside>
    </div>
  </div>
}
