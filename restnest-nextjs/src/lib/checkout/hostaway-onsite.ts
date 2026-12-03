import 'server-only'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { after } from 'next/server'
import Stripe from 'stripe'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { syncHostawayCrmBooking } from '@/lib/guest-portal/hostaway-crm'
import { CheckoutError, type GuestContact, type Quote } from './domain'
import { attachHostawayCheckoutCard, createHostawayCheckoutInquiry, readHostawayCheckoutCharges, readHostawayCheckoutReservation, requireHostawayLiveStripe } from './hostaway'
import { hostawayPaymentState, hostawayTransferState, initialChargeMatches } from './hostaway-payment-state'
import { findLiveCheckoutCustomer } from './stripe'
import { settleTransferCredit } from './hostaway-transfer-rewards'

const digest = (input: string) => createHmac('sha256', process.env.HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET!).update(input).digest('hex')
const table = () => guestPortalStore().from('hostaway_checkout_handoffs')
const stripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!)
export const sessionToken = (attemptId: string) => digest(`access:${attemptId}`)
export type Review = { quote: Quote; listingId: number; dueCents: number; balanceDate: string | null }

export function validateToken(body: Record<string, unknown>) {
  const { attemptId, token } = body
  if (typeof attemptId !== 'string' || !/^[a-f0-9-]{36}$/.test(attemptId)
    || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
    || !timingSafeEqual(Buffer.from(token), Buffer.from(sessionToken(attemptId)))) {
    throw new CheckoutError('Checkout session unavailable.', 404)
  }
  return attemptId
}

export const reviewHash = (review: Review, guest: GuestContact) => digest(JSON.stringify({
  propertyId: review.quote.propertyId, listingId: review.listingId, checkIn: review.quote.checkIn, checkOut: review.quote.checkOut,
  guests: review.quote.guests, addOns: [...(review.quote.selectedAddOns ?? [])].sort((a, b) => a.id - b.id),
  total: review.quote.totalCents, due: review.dueCents, balanceDate: review.balanceDate, guest,
}))

export const checkoutFingerprint = (review: Review, guest: GuestContact) =>
  digest(JSON.stringify(['reservation', review.listingId, review.quote.checkIn, review.quote.checkOut, guest.email]))

export async function prepareHostawayCard(review: Review, guest: GuestContact, verifiedEmail: string | null, origin: string) {
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY
  if (!publishableKey?.startsWith('pk_live_')) throw new CheckoutError('Card setup is unavailable.', 503)
  // Hostaway exposes a Connect key. Stripe Elements must use the merchant key for the SetupIntent created below.
  await requireHostawayLiveStripe(review.listingId)
  const attemptId = randomUUID()
  const client = stripe()
  const customer = verifiedEmail === guest.email ? await findLiveCheckoutCustomer(client, verifiedEmail, origin) : null
  const intent = await client.setupIntents.create({
    usage: 'off_session', allowed_payment_method_types: ['card'],
    ...(customer ? { customer: customer.id } : {}),
    metadata: { restnest_attempt: attemptId, restnest_review: reviewHash(review, guest) },
  }, { idempotencyKey: `restnest-hostaway-setup-${attemptId}` })
  if (!intent.livemode || !intent.client_secret) throw new CheckoutError('Card setup is unavailable.', 503)
  const customerSession = customer ? await client.customerSessions.create({
    customer: customer.id,
    components: { payment_element: { enabled: true, features: {
      payment_method_redisplay: 'enabled', payment_method_allow_redisplay_filters: ['always'],
      payment_method_remove: 'disabled', payment_method_save: 'disabled',
    } } },
  }) : null
  return { attemptId, token: sessionToken(attemptId), clientSecret: intent.client_secret, publishableKey,
    customerSessionClientSecret: customerSession?.client_secret }
}

export function prepareHostawayTransfer() {
  const attemptId = randomUUID()
  return { attemptId, token: sessionToken(attemptId) }
}

export async function readHostawayCheckoutStatus(body: Record<string, unknown>, listingId: number) {
  const attemptId = validateToken(body)
  const { data, error } = await table().select('reservation_id,listing_id,payment_expected_cents,total_cents,balance_due_date,submitted_at,payment_method,transfer_email,reward_state').eq('attempt_id', attemptId).maybeSingle()
  if (error) throw error
  if (!data || Number(data.listing_id) !== listingId) return { state: 'not_submitted' }
  if (!data.reservation_id) return { state: 'needs_review' }
  const reservationId = Number(data.reservation_id)
  if (!data.submitted_at) return { reservationId, state: 'needs_review' }
  const reservation = await readHostawayCheckoutReservation(reservationId)
  const expected = {
    reservationId, listingId: Number(data.listing_id), totalCents: Number(data.total_cents), dueCents: Number(data.payment_expected_cents),
    balanceDate: data.balance_due_date,
  }
  if (data.payment_method === 'etransfer') {
    const charges = await readHostawayCheckoutCharges(reservationId)
    const state = hostawayTransferState(reservation ?? {}, charges, expected)
    if (data.reward_state === 'held') await settleTransferCredit(reservationId, state)
    return { reservationId, state, transfer: {
      email: data.transfer_email, reference: `HA-${reservationId}`, dueCents: expected.dueCents,
      totalCents: expected.totalCents, balanceDate: expected.balanceDate,
    } }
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
  return createHostawayAttempt(body, attemptId, review, guest, financeField, { card: intent.payment_method })
}

export function submitHostawayTransfer(body: Record<string, unknown>, review: Review, guest: GuestContact, financeField: unknown, email: string, points: number) {
  return createHostawayAttempt(body, validateToken(body), review, guest, financeField, { transferEmail: email, points })
}

async function createHostawayAttempt(body: Record<string, unknown>, attemptId: string, review: Review, guest: GuestContact,
  financeField: unknown, method: { card: string } | { transferEmail: string; points: number }) {
  if (!Array.isArray(financeField) || !financeField.length) throw new CheckoutError('Hostaway did not return booking price details.', 409)
  const isTransfer = 'transferEmail' in method
  const fingerprint = checkoutFingerprint(review, guest)
  const { error: claimError } = isTransfer && method.points > 0
    ? await guestPortalStore().rpc('claim_hostaway_transfer_credit', {
      p_fingerprint: fingerprint, p_attempt_id: attemptId, p_listing_id: review.listingId,
      p_total_cents: review.quote.totalCents, p_due_cents: review.dueCents, p_balance_date: review.balanceDate,
      p_transfer_email: method.transferEmail, p_guest_email: guest.email, p_points: method.points,
    })
    : await table().insert({
    fingerprint, attempt_id: attemptId, listing_id: review.listingId,
    total_cents: review.quote.totalCents, payment_expected_cents: review.dueCents,
    balance_due_date: review.balanceDate,
    payment_method: isTransfer ? 'etransfer' : 'card',
    transfer_email: isTransfer ? method.transferEmail : null,
  })
  if (claimError?.code === '23505') {
    const existing = await readHostawayCheckoutStatus(body, review.listingId)
    if (existing.state !== 'not_submitted') return existing
    throw new CheckoutError('A checkout already exists for this stay. Contact our team for its status.', 409)
  }
  if (claimError?.code === '22023') throw new CheckoutError('The rewards balance changed. Review the total and try again.', 409)
  if (claimError) throw claimError

  // After the durable claim, any uncertain provider result must be reconciled, not replayed.
  const source = isTransfer ? `rn-et-${attemptId}` : `restnest-${attemptId}`
  const booking = await createHostawayCheckoutInquiry(review.listingId, review.quote, guest, financeField, source)
  const reservationId = booking?.id
  if (!Number.isSafeInteger(reservationId) || reservationId < 1) throw new CheckoutError('We could not verify the booking result. Contact our team before trying again.', 502)
  const { error: saveError } = await table().update({ reservation_id: reservationId }).eq('attempt_id', attemptId)
  if (saveError) throw saveError
  if (booking.status !== 'inquiry' || booking.listingMapId !== review.listingId || booking.currency !== 'CAD'
    || booking.arrivalDate !== review.quote.checkIn || booking.departureDate !== review.quote.checkOut
    || typeof booking.totalPrice !== 'number' || Math.round(booking.totalPrice * 100) !== review.quote.totalCents) {
    return { reservationId, state: 'needs_review' }
  }
  if ('card' in method) {
    try {
      const card = await attachHostawayCheckoutCard(reservationId, method.card)
      if (card?.reservationId !== reservationId || card?.paymentProvider !== 'stripe') return { reservationId, state: 'needs_review' }
    } catch {
      console.error('Hostaway Stripe card attachment could not be verified', { reservationId, listingId: review.listingId })
      return { reservationId, state: 'needs_review' }
    }
  }

  const { error: submittedError } = await table().update({ submitted_at: new Date().toISOString() }).eq('attempt_id', attemptId)
  if (submittedError) throw submittedError
  if (isTransfer) after(async () => {
    try {
      // The scheduled sync may have already imported a newer state from Hostaway.
      await syncHostawayCrmBooking(guestPortalStore(), {
        ...booking, id: reservationId, guestEmail: guest.email, guestName: guest.name, guestPhone: guest.phone,
        numberOfGuests: review.quote.guests, remainingBalance: booking.totalPrice,
      }, review.quote.propertyId, { insertOnly: true, etransfer: true })
    } catch {
      // The Hostaway request exists. The scheduled sync can retry the CRM projection.
      console.error('Could not add Hostaway e-transfer to CRM immediately', reservationId)
    }
  })
  return readHostawayCheckoutStatus(body, review.listingId)
}
