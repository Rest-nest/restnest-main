'use client'

import { FormEvent, useEffect, useState } from 'react'
import styles from './guest.module.css'

interface Stay {
  number: string
  guestName: string
  listingName: string
  checkIn: string | null
  checkOut: string | null
  status: string | null
}

interface Guide {
  propertyName: string
  guestName: string
  checkIn: string | null
  checkOut: string | null
  areaName: string | null
  address: string
  checkInInstructions: string
  checkOutInstructions: string
  houseRules: string
  wifiName: string
  wifiPassword: string
  emergencyContact: string
  recommendations: Array<{ category: string; title: string; description: string; url: string | null }>
}

type ArrivalAccess =
  | { status: 'locked'; availableAt: string }
  | { status: 'available'; code: string; instruction: string | null }
  | { status: 'unavailable' }

const DEMO_STAY: Stay = {
  number: 'DEMO-2604',
  guestName: 'Alexandra Chen',
  listingName: 'Lakeside Residence (demo)',
  checkIn: '2026-11-12',
  checkOut: '2026-11-17',
  status: 'demo',
}

const DEMO_GUIDE: Guide = {
  propertyName: 'Lakeside Residence (demo)', guestName: 'Alexandra Chen',
  checkIn: '2026-11-12', checkOut: '2026-11-17', areaName: 'Kelowna',
  address: 'Sample location · Kelowna, British Columbia',
  checkInInstructions: 'Your host will send arrival details before check-in. Door codes are never shown in this demo.',
  checkOutInstructions: 'Please leave the home as you found it and close all doors and windows before departure.',
  houseRules: 'Please respect quiet hours, keep the home smoke-free, and contact your host before inviting additional visitors.',
  wifiName: 'RestNest-Demo', wifiPassword: 'sample-only', emergencyContact: 'For a real stay, use the contact details provided with your booking.',
  recommendations: [
    { category: 'restaurants', title: 'Lakeside dining (sample)', description: 'A preview of the local dining recommendations your host can curate.', url: null },
    { category: 'activities', title: 'Explore the waterfront (sample)', description: 'Shared area activities appear here for every property assigned to Kelowna.', url: null },
  ],
}

function formatDate(value: string | null): string {
  if (!value) return 'To be confirmed'
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? 'To be confirmed'
    : new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export default function GuestPortal() {
  const [step, setStep] = useState<'loading' | 'identify' | 'verify' | 'stay' | 'demo'>('loading')
  const [email, setEmail] = useState('')
  const [reservationNumber, setReservationNumber] = useState('')
  const [code, setCode] = useState('')
  const [challengeId, setChallengeId] = useState('')
  const [stay, setStay] = useState<Stay | null>(null)
  const [activeView, setActiveView] = useState<'stay' | 'guide'>('stay')
  const [guide, setGuide] = useState<Guide | null>(null)
  const [guideLoading, setGuideLoading] = useState(false)
  const [guideError, setGuideError] = useState('')
  const [arrivalAccess, setArrivalAccess] = useState<ArrivalAccess | null>(null)
  const [accessError, setAccessError] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch('/api/guest/stay', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null
        const result = await response.json() as { reservation: Stay }
        return result.reservation
      })
      .then((reservation) => {
        if (cancelled) return
        if (reservation) { setStay(reservation); setStep('stay') }
        else setStep('identify')
      })
      .catch(() => { if (!cancelled) setStep('identify') })
    return () => { cancelled = true }
  }, [])

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/guest/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, reservationNumber }),
      })
      const result = await response.json() as { error?: string; message?: string; challengeId?: string }
      if (!response.ok || !result.challengeId) throw new Error(result.error || 'Could not request a code.')
      setChallengeId(result.challengeId)
      setMessage(result.message || 'Check your email for a verification code.')
      setStep('verify')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not request a code.')
    } finally { setBusy(false) }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/guest/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId, code }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Verification failed.')
      const stayResponse = await fetch('/api/guest/stay', { cache: 'no-store' })
      if (!stayResponse.ok) throw new Error('Your stay is temporarily unavailable.')
      const data = await stayResponse.json() as { reservation: Stay }
      setStay(data.reservation)
      setCode('')
      setStep('stay')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Verification failed.')
    } finally { setBusy(false) }
  }

  async function signOut() {
    if (step === 'demo') {
      setStay(null); setGuide(null); setArrivalAccess(null); setActiveView('stay'); setError(''); setStep('identify')
      return
    }
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/guest/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Could not sign out. Please try again.')
      setStay(null); setGuide(null); setArrivalAccess(null); setActiveView('stay'); setChallengeId(''); setEmail(''); setReservationNumber(''); setCode(''); setMessage('')
      setStep('identify')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out.')
    } finally { setBusy(false) }
  }

  async function openGuide() {
    setActiveView('guide')
    if (step === 'demo') { setGuide(DEMO_GUIDE); setArrivalAccess({ status: 'locked', availableAt: '2026-11-11T23:00:00.000Z' }); return }
    if (guide && process.env.NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED !== 'true') return
    setGuideLoading(true); setGuideError('')
    try {
      if (!guide) {
        const response = await fetch('/api/guest/guide', { cache: 'no-store' })
        const result = await response.json() as { guide?: Guide; error?: string }
        if (!response.ok || !result.guide) throw new Error(result.error || 'Guide unavailable.')
        setGuide(result.guide)
      }
      if (process.env.NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED === 'true') {
        const response = await fetch('/api/guest/access', { cache: 'no-store' })
        const result = await response.json() as ArrivalAccess & { error?: string }
        if (response.ok) setArrivalAccess(result)
        else setAccessError(result.error || 'Arrival access is unavailable.')
      }
    } catch (cause) {
      setGuideError(cause instanceof Error ? cause.message : 'Guide unavailable.')
    } finally { setGuideLoading(false) }
  }

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        {(step === 'stay' || step === 'demo') && stay ? (
          <>
            <div className={styles.stayHeader}>
              <div><p className={styles.eyebrow}>{step === 'demo' ? 'RestNest demo guest' : 'Your RestNest stay'}</p><h1>Welcome, {stay.guestName.split(' ')[0]}.</h1></div>
              <button type="button" disabled={busy} onClick={signOut} className={styles.signOut}>{step === 'demo' ? 'Exit demo' : 'Sign out'}</button>
            </div>
            <div className={styles.rule} />
            {(step === 'demo' || process.env.NEXT_PUBLIC_GUEST_GUIDES_ENABLED === 'true') ? <nav className={styles.stayNav} aria-label="Guest portal sections">
              <button type="button" className={activeView === 'stay' ? styles.activeNav : ''} onClick={() => setActiveView('stay')} aria-current={activeView === 'stay' ? 'page' : undefined}>My stay</button>
              <button type="button" className={activeView === 'guide' ? styles.activeNav : ''} onClick={openGuide} aria-current={activeView === 'guide' ? 'page' : undefined}>Property guide</button>
            </nav> : null}
            {activeView === 'stay' ? <section className={styles.stayCard} aria-label="Your reservation">
              <div className={styles.stayTop}>
                <p className={`${styles.eyebrow} ${styles.eyebrowLight}`}>{step === 'demo' ? 'Sample reservation · No real booking' : 'Confirmed reservation'}</p>
                <h2>{stay.listingName}</h2><p>Reservation #{stay.number}</p>
              </div>
              <div className={styles.stayDates}>
                <div><p className={styles.eyebrow}>Check-in</p><p>{formatDate(stay.checkIn)}</p></div>
                <div><p className={styles.eyebrow}>Check-out</p><p>{formatDate(stay.checkOut)}</p></div>
              </div>
            </section> : null}
            {activeView === 'guide' ? <section className={styles.guide} aria-label="Property guide">
              {step === 'demo' ? <p className={styles.demoBadge}>Demo content · No real property details</p> : null}
              {guideLoading ? <p role="status">Loading your property guide…</p> : null}
              {guideError ? <p role="alert" className={styles.error}>{guideError}</p> : null}
              {guide ? <>
                <div className={styles.guideIntro}><p className={styles.eyebrow}>Your place</p><h2>{guide.propertyName}</h2><p>{guide.address || 'Address details will be shared by your host.'}</p></div>
                <div className={styles.guideGrid}>
                  <div><h3>Arrival</h3><p>{guide.checkInInstructions || 'Arrival details will be shared by your host.'}</p></div>
                  <div><h3>Departure</h3><p>{guide.checkOutInstructions || 'Checkout details will be shared by your host.'}</p></div>
                  <div><h3>Wi-Fi</h3><p>{guide.wifiName || 'Ask your host for network details.'}{guide.wifiPassword ? <><br />Password: {guide.wifiPassword}</> : null}</p></div>
                  <div><h3>House rules</h3><p>{guide.houseRules || 'Please follow the house rules shared with your reservation.'}</p></div>
                </div>
                {(step === 'demo' || process.env.NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED === 'true') ? <div className={styles.arrivalAccess}>
                  <h3>Door access</h3>
                  {arrivalAccess?.status === 'locked' ? <p>Your door code appears here 24 hours before check-in.</p> : null}
                  {arrivalAccess?.status === 'available' ? <><p>Your door code</p><strong>{arrivalAccess.code}</strong>{arrivalAccess.instruction ? <p>{arrivalAccess.instruction}</p> : null}</> : null}
                  {arrivalAccess?.status === 'unavailable' ? <p>Your host has not provided a door code for this reservation yet.</p> : null}
                  {accessError ? <p role="alert">{accessError}</p> : null}
                </div> : null}
                {guide.emergencyContact ? <div className={styles.guideContact}><h3>Need help?</h3><p>{guide.emergencyContact}</p></div> : null}
                {guide.recommendations.length > 0 ? <div className={styles.recommendations}><p className={styles.eyebrow}>Explore {guide.areaName || 'the area'}</p><h3>Local recommendations</h3><div className={styles.recommendationGrid}>{guide.recommendations.map((item, index) => <article key={`${item.category}-${item.title}-${index}`}><span>{item.category}</span><h4>{item.title}</h4><p>{item.description}</p>{item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer">Visit website ↗</a> : null}</article>)}</div></div> : null}
              </> : null}
            </section> : null}
            {error ? <p role="alert" className={styles.error}>{error}</p> : null}
            {activeView === 'stay' ? <p className={styles.stayNote}>{step === 'demo' ? 'This preview uses fictional details. No email, reservation lookup or payment is connected to this demo.' : 'Your rewards and payment details will appear here as each feature is released.'}</p> : null}
          </>
        ) : (
          <>
            {step === 'loading' ? <p role="status" className={styles.loading}>Loading your stay…</p> : null}
            {step === 'identify' || step === 'verify' ? (
              <section className={styles.accessLayout} aria-label="Guest sign in">
                <div className={styles.visual} role="img" aria-label="Illustrative lakeside living room at sunset">
                  <div className={styles.visualCaption}>Arrive with ease. Stay beautifully.</div>
                </div>
                <div className={styles.formPanel}>
                  <p className={styles.eyebrow}>RestNest guest access</p>
                  {step === 'identify' ? (
                    <>
                      <h1>Welcome to your stay.</h1>
                      <p className={styles.description}>Enter your booking email and reservation number. We’ll send a secure sign-in code to your email.</p>
                      <form onSubmit={requestCode} className={styles.form} aria-busy={busy}>
                        <div className={styles.field}><label htmlFor="guest-email">Email address</label><input id="guest-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
                        <div className={styles.field}><label htmlFor="reservation-number">Reservation number</label><input id="reservation-number" autoComplete="off" required maxLength={80} value={reservationNumber} onChange={(event) => setReservationNumber(event.target.value)} placeholder="Your booking number" /></div>
                        <button type="submit" disabled={busy} className={styles.submit}>{busy ? 'Checking…' : 'Continue with email'}<span aria-hidden="true">→</span></button>
                      </form>
                      <div className={styles.demoOption}>
                        <span>Just exploring?</span>
                        <button type="button" onClick={() => { setStay(DEMO_STAY); setError(''); setStep('demo') }}>Try a demo guest <span aria-hidden="true">→</span></button>
                      </div>
                    </>
                  ) : (
                    <>
                      <h1>Check your email.</h1>
                      <p className={styles.description}>Enter the six-digit code sent to {email}. The code expires in ten minutes.</p>
                      {message ? <p role="status" className={styles.notice}>{message}</p> : null}
                      <form onSubmit={verify} className={styles.form} aria-busy={busy}>
                        <div className={styles.field}><label htmlFor="verification-code">Verification code</label><input id="verification-code" className={styles.codeInput} type="text" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></div>
                        <button type="submit" disabled={busy} className={styles.submit}>{busy ? 'Verifying…' : 'Open my stay'}<span aria-hidden="true">→</span></button>
                      </form>
                      <button type="button" onClick={() => { setStep('identify'); setCode(''); setError(''); setMessage('') }} className={styles.textButton}>Use different booking details</button>
                    </>
                  )}
                  {error ? <p role="alert" className={styles.error}>{error}</p> : null}
                  <div className={styles.assurance}><span aria-hidden="true">✦</span> Private access to your reservation</div>
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>
    </main>
  )
}
