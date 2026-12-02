import 'server-only'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import Stripe from 'stripe'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { CheckoutError, type GuestContact, type Quote } from './domain'
import { attachHostawayCheckoutCard, createHostawayCheckoutInquiry, hostawayStripeKey, readHostawayCheckoutCharges, readHostawayCheckoutReservation } from './hostaway'
import { hostawayPaymentState, initialChargeMatches } from './hostaway-payment-state'

const digest = (input: string) => createHmac('sha256', process.env.HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET!).update(input).digest('hex')
const table = () => guestPortalStore().from('hostaway_checkout_handoffs')
const stripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!)
const sessionToken = (attemptId: string) => digest(`access:${attemptId}`)
type Review = { quote: Quote; listingId: number; dueCents: number; balanceDate: string | null }

function validateToken(body: Record<string, unknown>) {
  const { attemptId, token } = body
  if (typeof attemptId !== 'string' || !/^[a-f0-9-]{36}$/.test(attemptId)
    || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
    || !timingSafeEqual(Buffer.from(token), Buffer.from(sessionToken(attemptId)))) {
    throw new CheckoutError('Checkout session unavailable.', 404)
  }
  return attemptId
}

const reviewHash = (review: Review, guest: GuestContact) => digest(JSON.stringify({
  propertyId: review.quote.propertyId, listingId: review.listingId, checkIn: review.quote.checkIn, checkOut: review.quote.checkOut,
  guests: review.quote.guests, addOns: [...(review.quote.selectedAddOns ?? [])].sort((a, b) => a.id - b.id),
  total: review.quote.totalCents, due: review.dueCents, balanceDate: review.balanceDate, guest,
}))

export async function prepareHostawayCard(review: Review, guest: GuestContact) {
  const publishableKey = await hostawayStripeKey(review.listingId)
  if (publishableKey !== process.env.STRIPE_PUBLISHABLE_KEY) throw new CheckoutError('The payment accounts do not match.', 503)
  const attemptId = randomUUID()
  const intent = await stripe().setupIntents.create({
    usage: 'off_session', allowed_payment_method_types: ['card'],
    metadata: { restnest_attempt: attemptId, restnest_review: reviewHash(review, guest) },
  }, { idempotencyKey: `restnest-hostaway-setup-${attemptId}` })
  if (!intent.livemode || !intent.client_secret) throw new CheckoutError('Card setup is unavailable.', 503)
  return { attemptId, token: sessionToken(attemptId), clientSecret: intent.client_secret, publishableKey }
}

export async function readHostawayCheckoutStatus(body: Record<string, unknown>, listingId: number) {
  const attemptId = validateToken(body)
  const { data, error } = await table().select('reservation_id,listing_id,payment_expected_cents,total_cents,balance_due_date,submitted_at').eq('attempt_id', attemptId).maybeSingle()
  if (error) throw error
  if (!data || Number(data.listing_id) !== listingId) return { state: 'not_submitted' }
  if (!data.reservation_id || !data.submitted_at) return { state: 'needs_review' }
  const reservationId = Number(data.reservation_id)
  const reservation = await readHostawayCheckoutReservation(reservationId)
  const expected = {
    reservationId, listingId: Number(data.listing_id), totalCents: Number(data.total_cents), dueCents: Number(data.payment_expected_cents),
    balanceDate: data.balance_due_date,
  }
  const state = hostawayPaymentState(reservation ?? {}, expected)
  if (state !== 'paid' && state !== 'deposit_paid') return { reservationId, state }
  const charges = await readHostawayCheckoutCharges(reservationId)
  return { reservationId, state: initialChargeMatches(charges, expected) ? state : 'needs_review' }
}

export async function submitHostawayCheckout(body: Record<string, unknown>, review: Review, guest: GuestContact, financeField: unknown) {
  const attemptId = validateToken(body)
  if (!Array.isArray(financeField) || !financeField.length) throw new CheckoutError('Hostaway did not return booking price details.', 409)
  if (typeof body.setupIntentId !== 'string' || !/^seti_[a-zA-Z0-9]{8,100}$/.test(body.setupIntentId)) {
    throw new CheckoutError('Complete the card verification first.', 409)
  }
  const intent = await stripe().setupIntents.retrieve(body.setupIntentId)
  if (!intent.livemode || intent.status !== 'succeeded' || typeof intent.payment_method !== 'string'
    || intent.metadata?.restnest_attempt !== attemptId || intent.metadata?.restnest_review !== reviewHash(review, guest)
    || Date.now() - intent.created * 1000 > 15 * 60000) {
    throw new CheckoutError('The quote or card verification changed. Review the price and start again.', 409)
  }

  const fingerprint = digest(JSON.stringify(['reservation', review.listingId, review.quote.checkIn, review.quote.checkOut, guest.email]))
  const { error: claimError } = await table().insert({
    fingerprint, attempt_id: attemptId, listing_id: review.listingId,
    total_cents: review.quote.totalCents, payment_expected_cents: review.dueCents,
    balance_due_date: review.balanceDate,
  })
  if (claimError?.code === '23505') {
    const existing = await readHostawayCheckoutStatus(body, review.listingId)
    if (existing.state !== 'not_submitted') return existing
    throw new CheckoutError('A checkout already exists for this stay. Contact our team for its status.', 409)
  }
  if (claimError) throw claimError

  // After the durable claim, any uncertain provider result must be reconciled, not replayed.
  const booking = await createHostawayCheckoutInquiry(review.listingId, review.quote, guest, financeField, `restnest-${attemptId}`)
  const reservationId = booking?.id
  if (!Number.isSafeInteger(reservationId) || reservationId < 1) throw new CheckoutError('We could not verify the booking result. Contact our team before trying again.', 502)
  const { error: saveError } = await table().update({ reservation_id: reservationId }).eq('attempt_id', attemptId)
  if (saveError) throw saveError
  if (booking.status !== 'inquiry' || booking.listingMapId !== review.listingId || booking.currency !== 'CAD'
    || booking.arrivalDate !== review.quote.checkIn || booking.departureDate !== review.quote.checkOut
    || typeof booking.totalPrice !== 'number' || Math.round(booking.totalPrice * 100) !== review.quote.totalCents) {
    return { reservationId, state: 'needs_review' }
  }
  const card = await attachHostawayCheckoutCard(reservationId, intent.payment_method)
  if (card?.reservationId !== reservationId || card?.paymentProvider !== 'stripe') return { reservationId, state: 'needs_review' }

  const { error: submittedError } = await table().update({ submitted_at: new Date().toISOString() }).eq('attempt_id', attemptId)
  if (submittedError) throw submittedError
  return readHostawayCheckoutStatus(body, review.listingId)
}
