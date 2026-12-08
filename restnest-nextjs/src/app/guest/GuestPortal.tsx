'use client'

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import styles from './guest.module.css'
import GuestImage from './GuestImage'
import GuestSkeleton from './GuestSkeleton'
import { demoBookings } from '@/lib/guest-portal/catalog'
import GuestAccountMenu from './GuestAccountMenu'
import GuestStayPaymentSummary from './GuestStayPaymentSummary'
import GuestInquiryOffer from './GuestInquiryOffer'
import type { GuestGuideData } from './GuestGuideExperience'

const GuestRewards = dynamic(() => import('./GuestRewards'), { loading: () => <GuestSkeleton label="Loading your rewards" /> })
const GuestPaymentsOverview = dynamic(() => import('./GuestPaymentsOverview'), { loading: () => <GuestSkeleton variant="payments" label="Loading payment details" /> })
const PortalExtras = dynamic(() => import('./PortalExtras').then(module => module.PortalExtras), { loading: () => <GuestSkeleton label="Loading your guest services" /> })
const GuestGuideExperience = dynamic(() => import('./GuestGuideExperience'), { loading: () => <GuestSkeleton variant="guide" label="Loading your property guide" /> })

interface Stay {
  number: string
  confirmationCode?: string | null
  guestName: string
  listingName: string
  listingImageUrl?: string | null
  checkIn: string | null
  checkOut: string | null
  guests?: number | null
  status: string | null
  accessExpiresAt?: string
}

interface Guide {
  heroImageUrl?: string | null
  city?: string | null
  area?: string | null
  sleeps?: number | null
  checkInTime?: string | null
  checkOutTime?: string | null
  parking?: string
  sections?: Array<{ id: string; title: string; instructions: string }>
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
  recommendations: GuestGuideData['recommendations']
}

type ArrivalAccess =
  | { status: 'locked'; availableAt: string }
  | { status: 'available'; code: string; instruction: string | null }
  | { status: 'unavailable' }

export interface PaymentSummary {
  priceBreakdown?: Array<{ title: string; amount: number; currency: string }>
  currency: string
  total: number | null
  balance: number | null
  paid?: number | null
  paymentUrl?: string | null
  directBalanceAvailable?: boolean
  directBalancePending?: boolean
  balanceDueDate?: string
  inquiryDueToday?: number
  inquiryCardAvailable?: boolean
  inquiryFinalizationPending?: boolean
  inquiryExpired?: boolean
  charges?: Array<{ id: number; type: string; title: string; amount: number; currency: string; paymentMethod: string; status: string; date: string | null }>
  chargesAvailable?: boolean
  bookingFees?: Array<{ id: number; title: string; amount: number; currency: string }>
  addOns?: Array<{ id: number; title: string; description: string | null; amount: number; amountType: string | null; appliedPer: string | null; quantitySelectable: boolean; currency: string }>
  addOnsAvailable?: boolean
  rentalAgreementStatus?: 'not_required' | 'signed' | 'not_signed' | null
  rentalAgreementUrl?: string | null
}
interface BookingSummary { number: string; listingName: string; checkIn: string | null; checkOut: string | null; current: boolean; status?: string | null; canAccess?: boolean }

const DEMO_STAY: Stay = {
  number: 'DEMO-2604',
  guestName: 'Alexandra Chen',
  listingImageUrl: '/guest-access-lakeside.webp',
  listingName: 'Château Okanagan',
  checkIn: '2026-11-12',
  checkOut: '2026-11-17',
  status: 'demo',
}

const DEMO_GUIDE: Guide = {
  heroImageUrl: '/assets/Kelowna-1280.avif',
  propertyName: 'Château Okanagan', guestName: 'Alexandra Chen',
  checkIn: '2026-11-12', checkOut: '2026-11-17', areaName: 'Kelowna',
  address: 'Kelowna, British Columbia',
  checkInInstructions: 'Your host will send arrival details before check-in. Door codes are never shown in this demo.',
  checkOutInstructions: 'Please leave the home as you found it and close all doors and windows before departure.',
  houseRules: 'Please respect quiet hours, keep the home smoke-free, and contact your host before inviting additional visitors.',
  wifiName: 'RestNest-Demo', wifiPassword: 'sample-only', emergencyContact: 'For a real stay, use the contact details provided with your booking.',
  recommendations: [
    { category: 'Dining', title: 'Lakeside Dining at Hotel Eldorado', description: 'A relaxed waterfront setting for a long dinner. Ask our concierge for a current restaurant recommendation and reservation help.', url: 'https://www.hoteleldoradokelowna.com/', imageUrl: 'https://image-tc.galaxy.tf/wijpeg-62wknaut17qe5va3ztj5b8mg2/breakfast-at-eldorado-jan-2021-2_standard.jpg?crop=108%2C0%2C1785%2C1339', imageAlt: 'Dining at Hotel Eldorado', travelTime: 'Approx. 12 min drive', mapQuery: 'Hotel Eldorado Kelowna', photoCaption: 'Photo: Hotel Eldorado' },
    { category: 'Wine & outdoors', title: 'Mission Hill Family Estate', description: 'A wine-country afternoon with estate tastings and views over the Okanagan.', url: 'https://www.missionhillwinery.com/', imageUrl: '/assets/Kelowna-1280.avif', imageAlt: 'Kelowna region — destination image, not a venue photo', travelTime: 'Approx. 30 min drive', mapQuery: 'Mission Hill Family Estate West Kelowna', photoCaption: 'Regional photo: RestNest · venue photo to be supplied' },
    { category: 'Family', title: 'Waterfront Park', description: 'An easy outing along Kelowna’s waterfront, with room for a relaxed lakeside walk.', url: 'https://www.tourismkelowna.com/', imageUrl: '/assets/waterfront-park-generated.png', imageAlt: 'Generated scene of an Okanagan lakeside park with a waterfront walking path', travelTime: 'Approx. 18 min drive', mapQuery: 'Waterfront Park Kelowna' },
  ],
}

function formatDate(value: string | null): string {
  if (!value) return 'To be confirmed'
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? 'To be confirmed'
    : new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date)
}

function bookingStatusLabel(status?: string | null) {
  switch (status) {
    case 'inquiry': return 'Awaiting confirmation'
    case 'cancelled': return 'Cancelled'
    case 'new':
    case 'modified': return 'Confirmed'
    case 'upcoming': return 'Upcoming'
    case 'past': return 'Past stay'
    default: return 'Status to be confirmed'
  }
}

function BookingHistoryRow({ booking, busy, onOpen }: {
  booking: BookingSummary
  busy: boolean
  onOpen: (number: string) => void
}) {
  return (
    <article className={styles.bookingRow}>
      <div className={styles.bookingSummary}>
        <span className={styles.bookingBadge}>{bookingStatusLabel(booking.status)}</span>
        <h3>{booking.listingName}</h3>
        <p>{formatDate(booking.checkIn)} – {formatDate(booking.checkOut)}</p>
      </div>
      <div className={styles.bookingReference}>
        <span>Reservation number</span>
        <strong>#{booking.number}</strong>
      </div>
      {booking.canAccess !== false && booking.status !== 'cancelled' ? (
        <button type="button" className={`${styles.signOut} ${styles.bookingAction}`} disabled={busy}
          onClick={() => onOpen(booking.number)} aria-label={`${booking.status === 'inquiry' ? 'Review offer for' : 'Open stay at'} ${booking.listingName}, reservation ${booking.number}`}>
          {booking.status === 'inquiry' ? 'Review offer' : 'Open stay'} <span aria-hidden="true">→</span>
        </button>
      ) : null}
    </article>
  )
}

const BOOKINGS_PER_PAGE = 6

function BookingHistory({ bookings, busy, loading, error, onOpen }: {
  bookings: BookingSummary[] | null
  busy: boolean
  loading: boolean
  error: string
  onOpen: (number: string) => void
}) {
  const [requestedPage, setRequestedPage] = useState(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const totalPages = Math.ceil((bookings?.length ?? 0) / BOOKINGS_PER_PAGE)
  const page = Math.min(requestedPage, Math.max(1, totalPages))
  const start = (page - 1) * BOOKINGS_PER_PAGE

  function changePage(nextPage: number) {
    setRequestedPage(nextPage)
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <section className={styles.detailSection} aria-label="Booking history" aria-busy={loading}>
      <p className={styles.eyebrow}>Your RestNest stays</p>
      <h2 ref={heading} tabIndex={-1} className={styles.bookingHistoryHeading}>My bookings</h2>
      {loading && !bookings ? <GuestSkeleton variant="history" label="Loading booking history" /> : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      {bookings?.length === 0 && !loading ? <p>No bookings found for this email.</p> : null}
      {bookings?.slice(start, start + BOOKINGS_PER_PAGE).map(booking => (
        <BookingHistoryRow key={booking.number} booking={booking} busy={busy} onOpen={onOpen} />
      ))}
      {totalPages > 1 ? (
        <nav className={styles.bookingPagination} aria-label="Booking history pages">
          <button type="button" className={styles.signOut} disabled={loading || page === 1} onClick={() => changePage(page - 1)}>Previous</button>
          <span aria-live="polite">Page {page} of {totalPages}</span>
          <button type="button" className={styles.signOut} disabled={loading || page === totalPages} onClick={() => changePage(page + 1)}>Next</button>
        </nav>
      ) : null}
    </section>
  )
}

export default function GuestPortal({ initialEmail = '', initialReservation = '', returnTo, openOffer, openPayments }: { initialEmail?: string; initialReservation?: string; returnTo?: string; openOffer?: boolean; openPayments?: boolean }) {
  const sessionVersion = useRef(0)
  const guideRequest = useRef<{ version: number; promise: Promise<void> } | null>(null)
  const paymentRequest = useRef<{ version: number; promise: Promise<void> } | null>(null)
  const pageStart = useRef<HTMLElement>(null)
  const paymentHeading = useRef<HTMLHeadingElement>(null)
  const [step, setStep] = useState<'loading' | 'identify' | 'verify' | 'stay' | 'account' | 'demo'>('loading')
  const [email, setEmail] = useState(initialEmail)
  const [reservationNumber, setReservationNumber] = useState(initialReservation)
  const [returningGuest, setReturningGuest] = useState(Boolean(returnTo))
  const [code, setCode] = useState('')
  const [challengeId, setChallengeId] = useState('')
  const [stay, setStay] = useState<Stay | null>(null)
  const [accountName, setAccountName] = useState('Guest')
  const [activeView, setActiveView] = useState<'stay' | 'guide' | 'payments' | 'history' | 'rewards' | 'invoices' | 'experiences' | 'help'>('stay')
  const [payment, setPayment] = useState<PaymentSummary | null>(null)
  const [paymentLoading, setPaymentLoading] = useState(false)
  const [paymentError, setPaymentError] = useState('')
  const [openPaymentForm, setOpenPaymentForm] = useState(false)
  const [bookings, setBookings] = useState<BookingSummary[] | null>(null)
  const [sectionError, setSectionError] = useState('')
  const [sectionLoading, setSectionLoading] = useState(false)
  const [guide, setGuide] = useState<Guide | null>(null)
  const [guideLoading, setGuideLoading] = useState(false)
  const [guideError, setGuideError] = useState('')
  const [arrivalAccess, setArrivalAccess] = useState<ArrivalAccess | null>(null)
  const [accessError, setAccessError] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (step === 'loading') return
    const frame = requestAnimationFrame(() => {
      pageStart.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      if (activeView === 'payments') paymentHeading.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeView, step, stay?.number])

  const loadAccountHistory = useCallback(async (entryStay?: Stay, initialResponse?: Promise<Response | null>) => {
    const version = sessionVersion.current
    if (entryStay) setStep('loading')
    setSectionLoading(true); setSectionError('')
    try {
      const response = await initialResponse ?? await fetch('/api/guest/history', { cache: 'no-store' })
      const result = await response.json() as { bookings?: BookingSummary[]; error?: string }
      if (version !== sessionVersion.current) return
      if (!response.ok || !result.bookings) throw new Error(result.error || 'Booking history is unavailable.')
      setBookings(result.bookings)
      if (entryStay) {
        const available = new Set(result.bookings.filter(booking => booking.status !== 'cancelled').map(booking => booking.number))
        available.add(entryStay.number)
        setActiveView(openOffer || entryStay.status === 'inquiry' || available.size === 1 ? 'stay' : 'history')
      }
    } catch (cause) {
      if (version === sessionVersion.current) {
        setSectionError(cause instanceof Error ? cause.message : 'Booking history is unavailable.')
        if (entryStay) setActiveView(openOffer || entryStay.status === 'inquiry' ? 'stay' : 'history')
      }
    } finally {
      if (version === sessionVersion.current) {
        setSectionLoading(false)
        if (entryStay) setStep('stay')
      }
    }
  }, [openOffer])

  useEffect(() => {
    let cancelled = false
    // Both endpoints authenticate independently using the existing session cookie.
    // Start history alongside the stay lookup while preserving the landing-page choice.
    const historyResponse = openOffer ? undefined : fetch('/api/guest/history', { cache: 'no-store' }).catch(() => null)
    const currentStay = () => fetch('/api/guest/stay', { cache: 'no-store' })
    const offeredStay = async () => {
      const response = await fetch('/api/guest/select-booking', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reservationId: initialReservation }),
      })
      return response.ok ? currentStay() : response
    }
    const stayResponse = openOffer ? offeredStay() : currentStay()
    stayResponse
      .then(async (response) => {
        if (response.ok) {
          const result = await response.json() as { reservation: Stay }
          return { stay: result.reservation, account: null }
        }
        if (openOffer || response.status !== 403) return null
        const accountResponse = await fetch('/api/guest/account', { cache: 'no-store' })
        if (!accountResponse.ok) return null
        const result = await accountResponse.json() as { account: { guestName: string } }
        return { stay: null, account: result.account }
      })
      .then((result) => {
        if (cancelled) return
        if (result && returnTo) { window.location.assign(returnTo); return }
        if (result?.stay) { setStay(result.stay); setAccountName(result.stay.guestName); setActiveView(openPayments ? 'payments' : 'stay'); setStep('stay'); void loadAccountHistory(result.stay, historyResponse) }
        else if (result?.account) { setAccountName(result.account.guestName); setActiveView('history'); setStep('account'); void loadAccountHistory(undefined, historyResponse) }
        else setStep('identify')
      })
      .catch(() => { if (!cancelled) setStep('identify') })
    return () => { cancelled = true }
  }, [initialReservation, loadAccountHistory, openOffer, openPayments, returnTo])

  useEffect(() => {
    if (step !== 'stay' || !stay?.accessExpiresAt) return
    const expiresAt = new Date(stay.accessExpiresAt).getTime()
    if (!Number.isFinite(expiresAt)) return
    let started = false
    const expire = async () => {
      if (started || Date.now() < expiresAt) return
      started = true
      sessionVersion.current += 1
      const version = sessionVersion.current
      setGuide(null); setArrivalAccess(null); setPayment(null); setStay(null); setBookings(null)
      setStep('loading')
      try {
        const response = await fetch('/api/guest/account', { cache: 'no-store' })
        if (version !== sessionVersion.current) return
        if (!response.ok) { setStep('identify'); return }
        const result = await response.json() as { account: { guestName: string } }
        if (version !== sessionVersion.current) return
        setAccountName(result.account.guestName)
        setStep('account')
        void loadAccountHistory()
      } catch { if (version === sessionVersion.current) setStep('identify') }
    }
    const timer = window.setTimeout(() => { void expire() }, Math.max(0, Math.min(expiresAt - Date.now(), 2147483647)))
    const onVisible = () => { if (document.visibilityState === 'visible') void expire() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [step, stay?.accessExpiresAt, loadAccountHistory])

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/guest/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, reservationNumber: returningGuest ? undefined : reservationNumber }),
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
      if (returnTo) { window.location.assign(returnTo); return }
      sessionVersion.current += 1
      setGuide(null); setPayment(null); setBookings(null); setArrivalAccess(null)
      const stayResponse = await fetch('/api/guest/stay', { cache: 'no-store' })
      if (stayResponse.ok) {
        const data = await stayResponse.json() as { reservation: Stay }
        setStay(data.reservation)
        setAccountName(data.reservation.guestName)
        setStep('stay')
        setActiveView(openPayments ? 'payments' : 'stay')
        void loadAccountHistory(data.reservation)
      } else if (stayResponse.status === 403) {
        const accountResponse = await fetch('/api/guest/account', { cache: 'no-store' })
        if (!accountResponse.ok) throw new Error('Your account is temporarily unavailable.')
        const data = await accountResponse.json() as { account: { guestName: string } }
        setAccountName(data.account.guestName)
        setActiveView('history')
        setStep('account')
        void loadAccountHistory()
      } else throw new Error('Your stay is temporarily unavailable.')
      setCode('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Verification failed.')
    } finally { setBusy(false) }
  }

  async function signOut() {
    if (step === 'demo') {
      sessionVersion.current += 1
      setPayment(null); setBookings(null); setSectionError(''); setSectionLoading(false)
      setStay(null); setGuide(null); setArrivalAccess(null); setActiveView('stay'); setError(''); setStep('identify')
      return
    }
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/guest/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Could not sign out. Please try again.')
      sessionVersion.current += 1
      setStay(null); setGuide(null); setArrivalAccess(null); setBookings(null); setPayment(null); setActiveView('stay'); setChallengeId(''); setEmail(''); setCode(''); setMessage('')
      setStep('identify')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out.')
    } finally { setBusy(false) }
  }

  async function openGuide() {
    const version = sessionVersion.current
    setActiveView('guide')
    if (!canOpenGuide) return
    if (step === 'demo') { setGuide({ ...DEMO_GUIDE, propertyName: stay?.listingName ?? DEMO_GUIDE.propertyName, checkIn: stay?.checkIn ?? null, checkOut: stay?.checkOut ?? null }); setArrivalAccess({ status: 'locked', availableAt: '2026-11-11T23:00:00.000Z' }); return }
    if (guide && process.env.NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED !== 'true') return
    if (guideRequest.current?.version === version) return guideRequest.current.promise
    setGuideLoading(true); setGuideError('')
    setAccessError('')
    const promise = (async () => {
      const guideTask = (async () => {
        if (guide) return
        const response = await fetch('/api/guest/guide', { cache: 'no-store' })
        const result = await response.json() as { guide?: Guide; error?: string }
        if (version !== sessionVersion.current) return
        if (!response.ok || !result.guide) throw new Error(result.error || 'Guide unavailable.')
        setGuide(result.guide)
      })().catch(cause => {
        if (version === sessionVersion.current) setGuideError(cause instanceof Error ? cause.message : 'Guide unavailable.')
      })
      const accessTask = (async () => {
        if (process.env.NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED !== 'true') return
        const response = await fetch('/api/guest/access', { cache: 'no-store' })
        const result = await response.json() as ArrivalAccess & { error?: string }
        if (version !== sessionVersion.current) return
        if (response.ok) setArrivalAccess(result)
        else setAccessError(result.error || 'Arrival access is unavailable.')
      })().catch(() => {
        if (version === sessionVersion.current) setAccessError('Arrival access is unavailable.')
      })
      await Promise.all([guideTask, accessTask])
      if (version === sessionVersion.current) setGuideLoading(false)
    })()
    guideRequest.current = { version, promise }
    try { await promise }
    finally { if (guideRequest.current?.promise === promise) guideRequest.current = null }
  }

  const loadPayment = useCallback(async () => {
    const version = sessionVersion.current
    if (paymentRequest.current?.version === version) return paymentRequest.current.promise
    setPaymentError('')
    setPaymentLoading(true)
    const promise = (async () => {
      try {
        const response = await fetch('/api/guest/payments', { cache: 'no-store' })
        const result = await response.json() as { payment?: PaymentSummary; error?: string }
        if (!response.ok || !result.payment) throw new Error(result.error || 'Payment details are temporarily unavailable.')
        if (version === sessionVersion.current) setPayment(result.payment)
      } catch {
        if (version === sessionVersion.current) setPaymentError('Payment details are temporarily unavailable.')
      } finally {
        if (version === sessionVersion.current) setPaymentLoading(false)
      }
    })()
    paymentRequest.current = { version, promise }
    try { await promise }
    finally { if (paymentRequest.current?.promise === promise) paymentRequest.current = null }
  }, [])

  const isInquiry = step === 'stay' && stay?.status === 'inquiry'
  const paymentsAvailable = isInquiry || step === 'demo' || process.env.NEXT_PUBLIC_GUEST_PAYMENTS_ENABLED === 'true'
  const stayNumber = stay?.number
  useEffect(() => {
    setOpenPaymentForm(false)
    if (step === 'stay' && stayNumber && paymentsAvailable) void loadPayment()
    if (step === 'demo' && stayNumber) {
      const booking = demoBookings.find(item => item.number === stayNumber) ?? demoBookings[0]
      setPayment({ currency: 'CAD', total: booking.total, balance: booking.balance })
    }
  }, [step, stayNumber, paymentsAvailable, loadPayment])

  async function openSection(destination: 'payments' | 'history' | 'invoices', refresh = false, finalize = false) {
    const view = destination === 'invoices' ? 'payments' : destination
    setActiveView(destination)
    setSectionError('')
    setOpenPaymentForm(finalize)
    if (view === 'payments' && !paymentsAvailable) return
    if (step === 'demo') {
      if (view === 'history') setBookings([
        { number: 'DEMO-2604', listingName: 'Ch?teau Okanagan', checkIn: '2026-11-12', checkOut: '2026-11-17', current: true, status: 'upcoming' },
        { number: 'DEMO-2508', listingName: 'Whistler Retreat', checkIn: '2025-08-02', checkOut: '2025-08-09', current: false, status: 'past' },
      ])
      return
    }
    if (view === 'history') return loadAccountHistory()
    if (!payment || refresh) await loadPayment()
  }

  function formatMoney(amount: number | null, currency: string): string {
    if (amount == null) return 'Unavailable'
    return new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(amount)
  }

  async function selectBooking(number: string) {
    if (busy) return
    setBusy(true)
    setSectionError('')
    try {
      const response = await fetch('/api/guest/select-booking', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reservationId: number }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not open this booking.')
      sessionVersion.current += 1
      setGuide(null); setArrivalAccess(null); setPayment(null)
      const stayResponse = await fetch('/api/guest/stay', { cache: 'no-store' })
      if (!stayResponse.ok) throw new Error('Stay details are temporarily unavailable.')
      const data = await stayResponse.json() as { reservation: Stay }
      setStay(data.reservation)
      setActiveView('stay')
      setStep('stay')
      if (process.env.NEXT_PUBLIC_GUEST_PAYMENTS_ENABLED === 'true') void loadPayment()
    } catch (cause) {
      setSectionError(cause instanceof Error ? cause.message : 'Could not open this booking.')
    } finally { setBusy(false) }
  }

  const canOpenGuide = step === 'demo' || (process.env.NEXT_PUBLIC_GUEST_GUIDES_ENABLED === 'true' && stay?.status !== 'inquiry' && stay?.status !== 'cancelled')
  const servicesAvailable = step === 'demo' || process.env.NEXT_PUBLIC_GUEST_SERVICES_ENABLED === 'true'
  const guideUnavailableReason = stay?.status === 'inquiry'
    ? 'Your property guide will be available once your booking is confirmed.'
    : stay?.status === 'cancelled'
      ? 'The property guide is unavailable for a cancelled booking.'
      : 'Your property guide is not available yet. Contact RestNest for help planning your arrival.'

  return (
    <main ref={pageStart} className={`${styles.page} ${step === 'stay' || step === 'demo' || step === 'account' ? styles.dashboard : ''}`}>
      {step === 'stay' || step === 'demo' || step === 'account' ? <GuestAccountMenu name={stay?.guestName ?? accountName} busy={busy} onSignOut={signOut} onInvoices={!isInquiry && (step === 'stay' || step === 'demo') ? () => { void openSection('invoices') } : undefined} onHistory={() => { void openSection('history') }} /> : null}
      <div className={styles.shell}>
        {step === 'account' ? <>
          <div className={styles.stayHeader}>
            <div><p className={styles.eyebrow}>Your RestNest account</p><h1>Welcome back, {accountName.split(' ')[0]}.</h1></div>
          </div>
          <div className={styles.rule} />
          <p className={styles.stayNote}>Select a booking to view your stay. Past bookings remain available in your history.</p>
          <BookingHistory bookings={bookings} busy={busy} loading={sectionLoading} error={sectionError} onOpen={selectBooking} />
          <GuestRewards />
        </> : (step === 'stay' || step === 'demo') && stay ? (
          <>
            <div className={styles.portalContext}>
              <div><span className={styles.eyebrow}>RestNest / guest space</span><strong>{stay.listingName}</strong></div>
              <span className={styles.contextReference}>Reservation #{stay.number}</span>
            </div>
            <div className={styles.portalWorkspace}>
            <nav className={styles.stayNav} aria-label="Guest portal sections">
              <button type="button" className={activeView === 'stay' ? styles.activeNav : ''} onClick={() => setActiveView('stay')} aria-current={activeView === 'stay' ? 'page' : undefined}>{isInquiry ? 'Booking offer' : 'My stay'}</button>
              {!isInquiry ? <>
              <button type="button" className={activeView === 'guide' ? styles.activeNav : ''} onClick={() => { void openGuide() }} aria-current={activeView === 'guide' ? 'page' : undefined}>Stay guide</button>
              <button type="button" className={activeView === 'experiences' ? styles.activeNav : ''} onClick={() => setActiveView('experiences')} aria-current={activeView === 'experiences' ? 'page' : undefined}>Concierge</button>
              <button type="button" className={activeView === 'payments' ? styles.activeNav : ''} onClick={() => openSection('payments')} aria-current={activeView === 'payments' ? 'page' : undefined}>Payments</button>
              <button type="button" className={activeView === 'rewards' ? styles.activeNav : ''} onClick={() => setActiveView('rewards')} aria-current={activeView === 'rewards' ? 'page' : undefined}>Rewards</button>
              </> : null}
              <button type="button" className={activeView === 'help' ? styles.activeNav : ''} onClick={() => setActiveView('help')} aria-current={activeView === 'help' ? 'page' : undefined}>Help</button>
            </nav>
            <div className={styles.workspaceContent}>
            {activeView === 'invoices' || (activeView === 'experiences' && servicesAvailable) || activeView === 'help' ? <PortalExtras key={`${stay.number}-${step}`} view={activeView} demo={step === 'demo'} supportEnabled={process.env.NEXT_PUBLIC_GUEST_SUPPORT_ENABLED === 'true'} paymentsEnabled={paymentsAvailable} stay={stay} payment={payment} paymentLoading={paymentLoading} paymentError={activeView === 'invoices' ? paymentError : ''} onPayments={() => { void openSection('payments') }} /> : null}
            {activeView === 'stay' ? <section className={`${styles.stayCard}${paymentsAvailable ? ` ${styles.stayCardWithPayment}` : ''}`} aria-label="Your reservation">
              <div className={styles.stayTop}>
                {stay.listingImageUrl ? <GuestImage src={stay.listingImageUrl} alt="" aria-hidden="true" className={styles.stayImage} fill sizes="(max-width: 700px) 100vw, (max-width: 1400px) 90vw, 1240px" loading="eager" fetchPriority="high" /> : null}
                <div className={styles.stayTopCopy}>
                  <p className={`${styles.eyebrow} ${styles.eyebrowLight}`}>Welcome, {stay.guestName.split(' ')[0]}</p>
                  <h1>{stay.listingName}</h1><p>{openOffer && stay.confirmationCode ? 'Confirmation #' + stay.confirmationCode : 'Reservation #' + stay.number}</p>
                </div>
                {step !== 'demo' ? <span className={styles.reservationStatus}>{bookingStatusLabel(stay.status)}</span> : null}
              </div>
              <div className={`${styles.stayDates}${isInquiry && stay.guests ? ` ${styles.inquiryDates}` : ''}`}>
                <div><p className={styles.eyebrow}>Check-in</p><p>{formatDate(stay.checkIn)}</p></div>
                <div><p className={styles.eyebrow}>Check-out</p><p>{formatDate(stay.checkOut)}</p></div>
                {isInquiry && stay.guests ? <div><p className={styles.eyebrow}>Guests</p><p>{stay.guests}</p></div> : null}
              </div>
              {isInquiry ? <GuestInquiryOffer key={stay.number} reservationId={stay.number} payment={payment} error={paymentError} onRetry={() => {
                if (paymentError) void loadPayment()
                else window.location.reload()
              }} onHelp={() => setActiveView('help')} /> : paymentsAvailable ? <GuestStayPaymentSummary
                payment={payment} error={paymentError} loading={!payment && !paymentError}
                showPaymentAction={step !== 'demo' && !['inquiry', 'cancelled'].includes(stay.status ?? '')}
                onDetails={() => { void openSection('payments') }}
                onFinalize={() => { void openSection('payments', false, true) }}
                onRetry={() => { void loadPayment() }}
              /> : null}
              {!isInquiry ? <div className={styles.stayActions}>
                {canOpenGuide ? <button type="button" className={styles.signOut} onClick={() => { void openGuide() }}>Open stay guide</button> : null}
                {(step === 'demo' || process.env.NEXT_PUBLIC_GUEST_SERVICES_ENABLED === 'true') ? <button type="button" className={styles.signOut} onClick={() => setActiveView('experiences')}>Add to your stay</button> : null}
                <button type="button" className={styles.signOut} onClick={() => setActiveView('help')}>Contact RestNest</button>
              </div> : null}
            </section> : null}
            {activeView === 'stay' && !isInquiry ? <div className={styles.homeRewards}><div><p className={styles.eyebrow}>Your rewards</p><h2>Every stay has a next chapter.</h2><p>Earn 2 points per CAD $1 of eligible spending with RestNest rewards.</p></div><button type="button" className={styles.signOut} onClick={() => setActiveView('rewards')}>View rewards ↗</button></div> : null}
            {activeView === 'stay' && step === 'demo' ? <div className={styles.demoStayGroups}>{['upcoming', 'past'].map(group => <details key={group} className={styles.accordion}><summary>{group === 'upcoming' ? 'More upcoming stays' : 'Past stays'}</summary>{demoBookings.filter(item => item.status === group && item.number !== stay.number).map(item => <article key={item.number} className={styles.invoiceRow}><div><p className={styles.eyebrow}>{item.area}</p><h3>{item.listingName}</h3><p>{formatDate(item.checkIn)} — {formatDate(item.checkOut)}</p></div><button type="button" className={styles.signOut} onClick={() => { if (item.status === 'past') { setActiveView('invoices'); return } setStay({ ...item, status: 'demo' }); setGuide(null); setPayment(null) }}>{item.status === 'past' ? 'View invoice' : 'View stay'}</button></article>)}</details>)}</div> : null}
            {activeView === 'experiences' && !servicesAvailable ? <section className={styles.detailSection} aria-label="Concierge"><p className={styles.eyebrow}>Make yourself at home</p><h2>Concierge</h2><p>Online service requests are not available yet. Contact RestNest to discuss services for your stay.</p><button type="button" className={styles.primaryAction} onClick={() => setActiveView('help')}>Contact RestNest</button></section> : null}
            {activeView === 'guide' && !canOpenGuide ? <section className={styles.detailSection} aria-label="Property guide"><p className={styles.eyebrow}>Your home, thoughtfully prepared</p><h2>Stay guide</h2><p>{guideUnavailableReason}</p><button type="button" className={styles.primaryAction} onClick={() => setActiveView('help')}>Contact RestNest</button></section> : null}
            {activeView === 'guide' && canOpenGuide ? <section aria-label="Property guide">
              {guideLoading && !guide ? <GuestSkeleton variant="guide" label="Loading your property guide" /> : null}
              {guideError ? <p role="alert" className={styles.error}>{guideError}</p> : null}
              {guide ? <GuestGuideExperience key={guide.propertyName} guide={guide} access={step === 'demo' || process.env.NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED === 'true' ? arrivalAccess : null} demo={step === 'demo'} servicesEnabled={step === 'demo' || process.env.NEXT_PUBLIC_GUEST_SERVICES_ENABLED === 'true'} onExperiences={() => setActiveView('experiences')} onHelp={() => setActiveView('help')} /> : null}
              {accessError ? <p role="alert" className={styles.error}>{accessError}</p> : null}
            </section> : null}
            {activeView === 'payments' && !paymentsAvailable ? <section className={styles.detailSection} aria-label="Payments"><p className={styles.eyebrow}>Your reservation</p><h2>Payments</h2><p>Online payment details are not available yet. Contact RestNest to confirm your balance and payment options.</p><button type="button" className={styles.primaryAction} onClick={() => setActiveView('help')}>Contact RestNest</button></section> : null}
            {activeView === 'payments' && paymentsAvailable ? <section className={styles.detailSection} aria-label="Payments">
              <p className={styles.eyebrow}>Your reservation</p><h2 ref={paymentHeading} tabIndex={-1}>Payments & invoices</h2>
              <p className={styles.sectionLead}>Review your balance, payment activity and booking documents.</p>
              {paymentLoading && !payment ? <GuestSkeleton variant="payments" label="Loading payment details" /> : null}
              {paymentError ? <div><p role="alert" className={styles.error}>{paymentError}</p><button type="button" className={styles.signOut} onClick={() => { void loadPayment() }}>Retry</button></div> : null}
              {payment ? <GuestPaymentsOverview key={stay.number} payment={payment} demo={step === 'demo'} initiallyFinalizing={openPaymentForm} onHelp={() => setActiveView('help')} onRefresh={() => { void openSection('payments', true) }} /> : null}
              {payment?.addOns?.length ? <div className={styles.addOnSection}><div><h3>Available booking add-ons</h3><p>{payment.paymentUrl ? 'Choose an add-on to check availability and complete your purchase in Hostaway.' : 'These add-ons are listed for reference. Contact RestNest to check availability.'}</p></div><div className={styles.addOnGrid}>{payment.addOns.map(addOn => <article key={addOn.id} className={styles.addOnCard}><div><strong>{addOn.title}</strong>{addOn.description ? <p>{addOn.description}</p> : null}{payment.paymentUrl ? <a className={`${styles.signOut} ${styles.addOnLink}`} href={payment.paymentUrl} target="_blank" rel="noopener noreferrer" aria-label={`View ${addOn.title} in Hostaway (opens in a new tab)`}>View in Hostaway <span aria-hidden="true">↗</span></a> : null}</div><span>{addOn.amountType?.toLowerCase().includes('percent') ? `${addOn.amount}%` : formatMoney(addOn.amount, addOn.currency)}{addOn.appliedPer ? ` · ${addOn.appliedPer}` : ''}</span></article>)}</div></div> : null}
              {payment && payment.addOnsAvailable === false ? <p className={styles.stayNote}>Booking add-ons could not be loaded from Hostaway. Open the secure Hostaway portal or contact your host to confirm availability.</p> : null}
              {payment?.rentalAgreementUrl ? <a className={styles.signOut} href={payment.rentalAgreementUrl} target="_blank" rel="noopener noreferrer">Download signed rental agreement</a> : payment?.rentalAgreementStatus === 'not_signed' ? <p className={styles.stayNote}>Your rental agreement is awaiting signature. Contact RestNest for the signing link.</p> : null}
            </section> : null}
            {activeView === 'history' ? <BookingHistory bookings={bookings} busy={busy} loading={sectionLoading} error={sectionError} onOpen={selectBooking} /> : null}
            {activeView === 'rewards' ? <GuestRewards key={stay.number} /> : null}
            {error ? <p role="alert" className={styles.error}>{error}</p> : null}
            {activeView === 'stay' && step !== 'demo' && stay.status === 'inquiry' ? <p className={styles.stayNote}>Your booking inquiry is awaiting confirmation. The dates shown are requested dates; please check your booking confirmation before making travel plans.</p> : null}
            </div>
            </div>
          </>
        ) : (
          <>
            {step === 'loading' ? <GuestSkeleton variant="stay" /> : null}
            {step === 'identify' || step === 'verify' ? (
              <section className={styles.accessLayout} aria-label="Guest sign in">
                <div className={styles.visual} role="img" aria-label="Illustrative lakeside living room at sunset">
                  <div className={styles.visualCaption}>Arrive with ease. Stay beautifully.</div>
                </div>
                <div className={styles.formPanel}>
                  <p className={styles.eyebrow}>RestNest guest access</p>
                  {step === 'identify' ? (
                    <>
                      <h1 className={openOffer ? `${styles.welcomeTitle} ${styles.offerTitle}` : styles.welcomeTitle}>
                        {openOffer ? 'Review your booking offer.' : 'Welcome to your stay.'}
                      </h1>
                      <p className={styles.description}>{openOffer
                        ? 'Use the email and reservation number from your invitation. We’ll email you a sign-in code so you can set up your account and review your offer.'
                        : 'Enter your booking email and Hostaway reservation number. We will send a secure sign-in code to link your booking to your account.'}</p>
                      <form onSubmit={requestCode} className={styles.form} aria-busy={busy}>
                        <div className={styles.field}><label htmlFor="guest-email">Email address</label><input id="guest-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
                        {!returningGuest ? <div className={styles.field}><label htmlFor="guest-reservation">Hostaway reservation number</label><input id="guest-reservation" type="text" autoComplete="off" required maxLength={64} pattern="[a-zA-Z0-9-]{1,64}" value={reservationNumber} onChange={event => setReservationNumber(event.target.value.trim())} placeholder="Your reservation number" /><small className={styles.codeHint}>Only needed when linking a booking for the first time.</small></div> : <p className={styles.codeHint}>Use the email you previously verified. Your linked bookings remain in your account.</p>}
                        <button type="button" className={styles.textButton} disabled={busy} onClick={() => { setReturningGuest(!returningGuest); setError('') }}>{returningGuest ? 'Link a booking with a reservation number' : 'Already linked your booking? Sign in with email'}</button>
                        <button type="submit" disabled={busy} className={styles.submit}>{busy ? 'Checking…' : 'Continue with email'}<span aria-hidden="true">→</span></button>
                      </form>
                    </>
                  ) : (
                    <>
                      <h1>Enter your sign-in code.</h1>
                      <p className={styles.description}>{returningGuest ? `If ${email} belongs to a previously verified account, you’ll receive a sign-in code.` : `If your email and reservation number match an eligible booking, we’ll send a sign-in code to ${email}.`} Enter the code below within ten minutes.</p>
                      <p className={styles.codeHint}>Check your inbox and spam folder. If no email arrives, review your sign-in details and try again.</p>
                      <form onSubmit={verify} className={styles.form} aria-busy={busy}>
                        <div className={styles.field}><label htmlFor="verification-code">Verification code</label><div className={`${styles.codeEntry} ${busy ? styles.codeVerifying : ''}`}>
                          <input id="verification-code" className={styles.codeCapture} type="text" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required maxLength={6} value={code} readOnly={busy} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} aria-describedby="verification-code-hint" />
                          <div className={styles.codeBoxes} aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index} className={`${styles.codeBox} ${index === Math.min(code.length, 5) ? styles.codeBoxCurrent : ''}`}>{code[index] || ''}</span>)}</div>
                        </div><small id="verification-code-hint" className={styles.codeHint}>Enter the 6-digit code. You can also paste it.</small></div>
                        <button type="submit" disabled={busy} className={styles.submit}>{busy ? 'Verifying…' : openOffer ? 'Open booking offer' : 'Open my stay'}<span aria-hidden="true">→</span></button>
                      </form>
                      <button type="button" onClick={() => { setStep('identify'); setCode(''); setError(''); setMessage('') }} className={styles.textButton}>Edit sign-in details</button>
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
