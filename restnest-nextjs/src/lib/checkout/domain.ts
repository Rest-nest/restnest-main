import { createHash } from 'node:crypto'
import { BALANCE_LEAD_DAYS, dueNowCents } from './payment-schedule.ts'

export class CheckoutError extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}
export type Selection = { propertyId: string; checkIn: string; checkOut: string; guests: number }
export type GuestContact = { name: string; email: string; phone: string }
export type MockProperty = { id: string; title: string; nightlyRate: number; maxGuests: number; hostawayListingId?: number | null; coverImageUrl?: string | null }
export type QuoteComponentKind = 'accommodation' | 'cleaning' | 'tax' | 'fee' | 'discount' | 'other'
export type QuoteComponent = { title: string; cents: number; kind: QuoteComponentKind; name?: string }
export type CheckoutAddOn = { id: number; name: string; title: string; description?: string; amount: number; amountType: 'flat' | 'percent'; unit?: string; maxQuantity: number }
export type CheckoutAddOnSelection = { id: number; quantity: number }
export type Quote = Selection & { title: string; nights: number; currency: 'CAD'; totalCents: number; components: QuoteComponent[]; balanceDueDate?: string; revision?: string; addOns?: CheckoutAddOn[]; selectedAddOns?: CheckoutAddOnSelection[] }
export type Outcome = 'success' | 'decline' | 'authentication' | 'timeout' | 'unavailable' | 'price-change'
export type State = 'quoted' | 'ready' | 'requires_action' | 'pending' | 'paid' | 'failed'
export type Attempt = { id: string; owner: string; fingerprint: string; quote: Quote; guest: GuestContact; property: MockProperty; createdAt: number; expiresAt: number; state: State; operationKey?: string; outcome?: Outcome; mockReservationId?: string; message?: string; paymentProvider?: 'simulation' | 'stripe_test' | 'etransfer'; stripePaymentIntentId?: string; stripePaymentStatus?: string; stripeLastEventId?: string }

export const DEMO_PROPERTY: MockProperty = { id: 'mock-coastal-retreat', title: 'Coastal Retreat · fictional test property', nightlyRate: 400, maxGuests: 8, coverImageUrl: '/hero.avif' }
export const RETENTION_MS = 24 * 60 * 60000
export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const day = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value

export function selection(input: Record<string, unknown>, now = Date.now()): Selection {
  const { propertyId, checkIn, checkOut, guests } = input
  if (typeof propertyId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(propertyId)
    || typeof checkIn !== 'string' || typeof checkOut !== 'string') throw new CheckoutError('Select a property and valid dates.')
  let valid = false
  try { valid = Boolean(day(checkIn) && day(checkOut)) } catch { /* Invalid calendar dates are rejected. */ }
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000
  if (!valid || checkIn < new Date(now).toISOString().slice(0, 10) || nights < 1 || nights > 30
    || !Number.isInteger(guests) || Number(guests) < 1 || Number(guests) > 40) throw new CheckoutError('Choose 1–30 nights and a valid guest count.')
  return { propertyId, checkIn, checkOut, guests: Number(guests) }
}

export function balanceDueDate(checkIn: string, now: number): string | undefined {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const datePart = (type: string) => parts.find(part => part.type === type)?.value
  const today = `${datePart('year')}-${datePart('month')}-${datePart('day')}`
  const deadline = new Date(Date.parse(checkIn) - BALANCE_LEAD_DAYS * 86400000).toISOString().slice(0, 10)
  return deadline > today ? deadline : undefined
}

export function guestContact(input: Record<string, unknown>): GuestContact {
  const name = String(input.name ?? '').trim().replace(/\s+/g, ' ')
  const email = String(input.email ?? '').trim().toLowerCase()
  const phone = String(input.phone ?? '').trim()
  if (name.length < 2 || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || email.length > 254 || phone.length < 7 || phone.length > 40) {
    throw new CheckoutError('Enter valid guest contact details.')
  }
  return { name, email, phone }
}

export function mockQuote(input: Selection, property: MockProperty): Quote {
  if (input.propertyId !== property.id || input.guests > property.maxGuests) throw new CheckoutError('This property cannot accommodate this selection.')
  const nights = (Date.parse(input.checkOut) - Date.parse(input.checkIn)) / 86400000
  const accommodation = Math.round(property.nightlyRate * 100) * nights
  return { ...input, title: property.title, nights, currency: 'CAD', totalCents: accommodation,
    components: [{ title: 'Accommodation', cents: accommodation, kind: 'accommodation' }] }
}

export function owned(attempt: Attempt | undefined, owner: string, now = Date.now()): Attempt {
  if (!attempt || attempt.owner !== owner) throw new CheckoutError('Checkout not found.', 404)
  if (attempt.createdAt + RETENTION_MS <= now) throw new CheckoutError('This checkout recovery period has ended.', 410)
  return attempt
}

export function freshQuote(attempt: Attempt, now = Date.now()) {
  if (!attempt.operationKey && attempt.expiresAt <= now) throw new CheckoutError('This quote expired. Request a new quote.', 410)
}

export function prepare(attempt: Attempt, now = Date.now()) {
  freshQuote(attempt, now)
  if (attempt.state === 'quoted') attempt.state = 'ready'
  return attempt
}

export function confirm(attempt: Attempt, operationKey: string, outcome: Outcome, acceptedCents: number, now = Date.now()) {
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(operationKey)) throw new CheckoutError('Invalid operation key.')
  if (!['success', 'decline', 'authentication', 'timeout', 'unavailable', 'price-change'].includes(outcome)) throw new CheckoutError('Invalid test scenario.')
  if (acceptedCents !== dueNowCents(attempt.quote)) throw new CheckoutError('The accepted amount differs from the server quote.', 409)
  if (attempt.operationKey) {
    if (attempt.operationKey !== operationKey || attempt.outcome !== outcome) throw new CheckoutError('This checkout already has a different payment attempt.', 409)
    return attempt
  }
  freshQuote(attempt, now)
  if (attempt.state !== 'ready') throw new CheckoutError('Prepare this checkout before confirming.', 409)
  if (outcome === 'unavailable' || outcome === 'price-change') {
    attempt.state = 'failed'
    attempt.operationKey = operationKey
    attempt.outcome = outcome
    attempt.message = outcome === 'unavailable' ? 'Simulated availability conflict. No payment was made.' : 'Simulated price change. Start a new quote and review the amount.'
    return attempt
  }
  attempt.operationKey = operationKey
  attempt.outcome = outcome
  attempt.mockReservationId ||= `RN-STG-${attempt.id.slice(0, 10).toUpperCase()}`
  attempt.state = outcome === 'success' ? 'paid' : outcome === 'decline' ? 'failed' : outcome === 'authentication' ? 'requires_action' : 'pending'
  attempt.message = outcome === 'timeout' ? 'Simulated uncertain response. Check status to reconcile; do not resubmit.' : undefined
  return attempt
}

export function reconcile(attempt: Attempt) {
  if (attempt.state === 'pending' && attempt.outcome === 'timeout') { attempt.state = 'paid'; attempt.message = undefined }
  return attempt
}

export function authenticate(attempt: Attempt, action: 'complete' | 'cancel') {
  if (attempt.outcome === 'authentication' && ((attempt.state === 'paid' && action === 'complete') || (attempt.state === 'failed' && action === 'cancel'))) return attempt
  if (attempt.state !== 'requires_action') throw new CheckoutError('No authentication is waiting.', 409)
  attempt.state = action === 'complete' ? 'paid' : 'failed'
  attempt.message = action === 'cancel' ? 'Simulated bank verification cancelled. No payment was made.' : undefined
  return attempt
}

export function publicAttempt(attempt: Attempt) {
  const dueNow = dueNowCents(attempt.quote)
  const paidCents = attempt.state === 'paid' ? dueNow : 0
  return { id: attempt.id, quote: attempt.quote, state: attempt.state, expiresAt: attempt.expiresAt,
    simulation: attempt.paymentProvider !== 'stripe_test', paymentProvider: attempt.paymentProvider,
    reservationId: attempt.mockReservationId, message: attempt.message,
    guest: attempt.guest,
    dueNowCents: dueNow, paidCents, remainingCents: attempt.quote.totalCents - paidCents }
}
