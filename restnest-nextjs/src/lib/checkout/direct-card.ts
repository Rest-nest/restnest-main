import 'server-only'
import { randomUUID } from 'node:crypto'
import Stripe from 'stripe'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { syncHostawayCrmBooking } from '@/lib/guest-portal/hostaway-crm'
import { queueGuestBookingInvitation } from '@/lib/guest-portal/booking-invitations'
import { CheckoutError, type GuestContact } from './domain'
import { checkoutFingerprint, reviewHash, sessionToken, validateToken, type Review } from './hostaway-onsite'
import {
  confirmHostawayTransferInquiry, createHostawayCheckoutInquiry, findDirectHostawayBooking, readHostawayCheckoutCharges,
  readHostawayCheckoutReservation, recordHostawayDirectCardReceipt, recordHostawayDirectCardRefund, verifyHostawayAvailability,
} from './hostaway'
import { findLiveCheckoutCustomer } from './stripe'
import { hasOpenHostawayCharge } from './hostaway-payment-state'

type Details = { review: Review; guest: GuestContact; financeField: unknown[]; hash: string }
type Payment = {
  id: string; booking_key: string; listing_id: number; reservation_id: number | null; email: string
  details: Details | null; amount_cents: number; total_cents: number; balance_due_date: string | null
  stripe_intent_id: string | null; hostaway_charge_id: number | null; phase: string; created_at: string
}

export const directStripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!)
const payments = () => guestPortalStore().from('restnest_direct_card_payments')
const reference = (payment: Payment) => `RestNest Stripe ${payment.id}`
const cents = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) : null
const confirmed = (status: unknown) => ['new', 'modified', 'confirmed'].includes(String(status).toLowerCase())

export async function loadDirectPayment(id: string): Promise<Payment | null> {
  const { data, error } = await payments().select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data as Payment | null
}

export async function directBalanceContext(reservationId: number, email: string) {
  const { data, error } = await payments().select('*').eq('reservation_id', reservationId).eq('email', email)
    .not('phase', 'in', '(prepared,cancelled)').limit(3)
  if (error) throw error
  const records = (data ?? []) as Payment[]
  return {
    dueDate: records.find(payment => payment.details && payment.phase === 'complete')?.balance_due_date ?? null,
    pending: records.find(payment => !payment.details && payment.phase !== 'complete') ?? null,
  }
}

async function transition(payment: Payment, changes: Partial<Payment>): Promise<Payment | null> {
  const { data, error } = await payments().update(changes).eq('id', payment.id).eq('phase', payment.phase).select().maybeSingle()
  if (error?.code === '23505') throw new CheckoutError('A payment is already being processed for this stay.', 409)
  if (error) throw error
  return data as Payment | null
}

function status(payment: Payment) {
  return {
    reservationId: payment.reservation_id ?? undefined,
    state: payment.phase === 'complete'
      ? payment.details && payment.amount_cents < payment.total_cents ? 'deposit_paid' : 'paid'
      : payment.phase === 'cancelled' ? 'cancelled' : 'pending',
  }
}

async function prepare(values: {
  bookingKey: string; listingId: number; reservationId?: number; email: string; amount: number
  total: number; date: string | null; details?: Details; verifiedEmail: string | null; origin: string
}) {
  if (!Number.isSafeInteger(values.amount) || values.amount < 50 || values.amount > 99999999) {
    throw new CheckoutError('This amount cannot be paid by card online.', 409)
  }
  const { data: existing, error: readError } = await payments().select('id').eq('booking_key', values.bookingKey)
    .not('phase', 'in', '(prepared,cancelled)').maybeSingle()
  if (readError) throw readError
  if (existing) throw new CheckoutError('This stay already has a card payment. Check its status before trying again.', 409)
  const id = randomUUID()
  const { error } = await payments().insert({
    id, booking_key: values.bookingKey, listing_id: values.listingId, reservation_id: values.reservationId,
    email: values.email, details: values.details, amount_cents: values.amount, total_cents: values.total, balance_due_date: values.date,
  })
  if (error) throw error

  const client = directStripe()
  const customer = values.verifiedEmail === values.email ? await findLiveCheckoutCustomer(client, values.email, values.origin) : null
  const intent = await client.paymentIntents.create({
    amount: values.amount, currency: 'cad', allowed_payment_method_types: ['card'], capture_method: 'manual',
    description: `RestNest booking payment ${id}`,
    ...(customer ? { customer: customer.id } : {}),
    metadata: { restnest_direct_payment: id },
  }, { idempotencyKey: `rn-direct-intent-${id}` })
  if (!intent.livemode || !intent.client_secret) throw new CheckoutError('Card payment is unavailable.', 503)
  const payment = await loadDirectPayment(id)
  if (!payment || !await transition(payment, { stripe_intent_id: intent.id })) throw new Error('Payment attempt did not persist')
  const session = customer ? await client.customerSessions.create({
    customer: customer.id,
    components: { payment_element: { enabled: true, features: {
      payment_method_redisplay: 'enabled', payment_method_allow_redisplay_filters: ['always'],
      payment_method_save: 'disabled', payment_method_remove: 'disabled',
    } } },
  }) : null
  return { attemptId: id, token: sessionToken(id), direct: true, clientSecret: intent.client_secret,
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY!, customerSessionClientSecret: session?.client_secret }
}

export function prepareDirectBooking(review: Review, guest: GuestContact, financeField: unknown, verifiedEmail: string | null, origin: string) {
  if (!Array.isArray(financeField) || !financeField.length) throw new CheckoutError('Hostaway did not return booking price details.', 409)
  return prepare({
    bookingKey: checkoutFingerprint(review, guest), listingId: review.listingId, email: guest.email, amount: review.dueCents,
    total: review.quote.totalCents, date: review.balanceDate, details: { review, guest, financeField, hash: reviewHash(review, guest) },
    verifiedEmail, origin,
  })
}

export async function checkPayableBalance(reservationId: number, email: string) {
  const [reservation, charges] = await Promise.all([
    readHostawayCheckoutReservation(reservationId), readHostawayCheckoutCharges(reservationId),
  ])
  const amount = cents(reservation?.remainingBalance)
  const total = cents(reservation?.totalPrice)
  if (reservation?.id !== reservationId || !Number.isSafeInteger(reservation.listingMapId)
    || Number(reservation.channelId) !== 2000
    || reservation.guestEmail?.trim().toLowerCase() !== email || !confirmed(reservation.status)
    || reservation.currency !== 'CAD' || amount === null || total === null || amount < 50 || amount > total) {
    throw new CheckoutError('This reservation has no payable CAD balance.', 409)
  }
  if (!Array.isArray(charges) || charges.some(charge => !charge || charge.reservationId !== reservationId || hasOpenHostawayCharge(charge))) {
    throw new CheckoutError('A payment is already scheduled or needs attention. Contact RestNest to arrange payment.', 409)
  }
  return { amount, total, listingId: Number(reservation.listingMapId) }
}

export async function prepareDirectBalance(reservationId: number, email: string, accepted: unknown, origin: string) {
  const balance = await checkPayableBalance(reservationId, email)
  if (accepted !== balance.amount) throw new CheckoutError('The balance changed. Refresh the payment summary and try again.', 409)
  return prepare({ ...balance, bookingKey: `balance:${reservationId}`, reservationId, email, date: null, verifiedEmail: email, origin })
}

export async function ownedDirectPayment(body: Record<string, unknown>) {
  const payment = await loadDirectPayment(validateToken(body))
  if (!payment) throw new CheckoutError('Payment not found.', 404)
  return payment
}

function verifyIntent(payment: Payment, intent: Stripe.PaymentIntent) {
  if (intent.id !== payment.stripe_intent_id || !intent.livemode || intent.currency !== 'cad'
    || intent.amount !== payment.amount_cents || intent.metadata.restnest_direct_payment !== payment.id) {
    throw new Error('Stripe payment does not match the checkout')
  }
}

export async function captureDirectCard(payment: Payment, latest?: { review: Review; guest: GuestContact }) {
  if (!payment.stripe_intent_id) throw new CheckoutError('Card authorization is unavailable.', 409)
  const stripe = directStripe()
  let intent = await stripe.paymentIntents.retrieve(payment.stripe_intent_id)
  verifyIntent(payment, intent)
  if (payment.phase === 'prepared') {
    if (intent.status !== 'requires_capture' || Date.now() - Date.parse(payment.created_at) > 15 * 60_000) {
      throw new CheckoutError('The card authorization or price expired. Start a new checkout.', 409)
    }
    if (payment.details) {
      if (!latest || reviewHash(latest.review, latest.guest) !== payment.details.hash) {
        throw new CheckoutError('The booking price changed. Start a new checkout.', 409)
      }
      await verifyHostawayAvailability(payment.listing_id, latest.review.quote)
    } else {
      const balance = await checkPayableBalance(payment.reservation_id!, payment.email)
      if (balance.amount !== payment.amount_cents || balance.total !== payment.total_cents || balance.listingId !== payment.listing_id) {
        throw new CheckoutError('The balance changed. Refresh the payment summary.', 409)
      }
    }
    const { data, error } = await guestPortalStore().rpc('claim_restnest_direct_capture', { p_id: payment.id })
    if (error?.code === '23505') throw new CheckoutError('A checkout already exists for this stay.', 409)
    if (error || !data) throw error ?? new Error('Payment claim unavailable')
    payment = data as Payment
  }
  if (payment.phase === 'capturing' && intent.status === 'requires_capture') {
    intent = await stripe.paymentIntents.capture(intent.id, {}, { idempotencyKey: `rn-direct-capture-${payment.id}` })
  }
  return status(await reconcileDirectCard(payment, intent))
}

export async function directCardStatus(payment: Payment) {
  if (!payment.stripe_intent_id || ['prepared', 'cancelled', 'complete'].includes(payment.phase)) {
    return payment.phase === 'prepared' ? { state: 'not_submitted' } : status(payment)
  }
  return status(await reconcileDirectCard(payment, await directStripe().paymentIntents.retrieve(payment.stripe_intent_id)))
}

export async function reconcileDirectCard(payment: Payment, intent: Stripe.PaymentIntent): Promise<Payment> {
  verifyIntent(payment, intent)
  if (['prepared', 'capturing'].includes(payment.phase) && intent.status === 'canceled') {
    const { error } = await guestPortalStore().rpc('cancel_restnest_direct_capture', { p_id: payment.id })
    if (error) throw error
    return (await loadDirectPayment(payment.id))!
  }
  if (intent.status !== 'succeeded' || intent.amount_received !== payment.amount_cents) return payment
  if (payment.phase === 'capturing') payment = await transition(payment, { phase: 'captured' }) ?? (await loadDirectPayment(payment.id))!
  if (payment.phase === 'captured') {
    if (payment.details) {
      const claimed = await transition(payment, { phase: 'creating_booking' })
      if (!claimed) return (await loadDirectPayment(payment.id))!
      const { review, guest, financeField } = payment.details
      const booking = await createHostawayCheckoutInquiry(payment.listing_id, review.quote, guest, financeField, `rn-card-${payment.id}`)
      if (!Number.isSafeInteger(booking?.id) || booking.id < 1) throw new Error('Hostaway booking was not verified')
      payment = await transition(claimed, { reservation_id: booking.id }) ?? claimed
    } else {
      payment = await transition(payment, { phase: 'booking_ready' }) ?? (await loadDirectPayment(payment.id))!
    }
  }
  if (payment.phase === 'creating_booking' && payment.details) {
    const quote = payment.details.review.quote
    const reservationId = payment.reservation_id ?? await findDirectHostawayBooking(payment.listing_id, quote.checkIn, `rn-card-${payment.id}`)
    if (!reservationId) return payment
    const booking = await readHostawayCheckoutReservation(reservationId)
    if (booking?.id !== reservationId || booking.listingMapId !== payment.listing_id || booking.status !== 'inquiry'
      || Number(booking.channelId) !== 2000 || booking.currency !== 'CAD' || cents(booking.totalPrice) !== payment.total_cents
      || booking.arrivalDate !== quote.checkIn || booking.departureDate !== quote.checkOut
      || booking.guestEmail?.trim().toLowerCase() !== payment.email) throw new Error('Hostaway reservation does not match the payment')
    const { error } = await guestPortalStore().from('hostaway_checkout_handoffs').update({
      reservation_id: reservationId,
    }).eq('attempt_id', payment.id)
    if (error) throw error
    payment = await transition(payment, { phase: 'booking_ready', reservation_id: reservationId }) ?? (await loadDirectPayment(payment.id))!
  }
  if (payment.phase === 'booking_ready') {
    const claimed = await transition(payment, { phase: 'recording_receipt' })
    if (!claimed) return (await loadDirectPayment(payment.id))!
    await recordHostawayDirectCardReceipt(claimed.reservation_id!, claimed.amount_cents, reference(claimed))
    payment = claimed
  }
  if (payment.phase === 'recording_receipt') {
    const records = await readHostawayCheckoutCharges(payment.reservation_id!)
    const matched = Array.isArray(records) ? records.filter(charge => charge?.title === reference(payment)
      && charge.reservationId === payment.reservation_id && charge.currency === 'CAD'
      && charge.paymentProvider === 'offline' && cents(charge.amount) === payment.amount_cents
      && ['paid', 'succeeded'].includes(String(charge.status).toLowerCase()) && Number.isSafeInteger(charge.id)) : []
    if (matched.length !== 1) return payment
    payment = await transition(payment, { phase: 'receipt_recorded', hostaway_charge_id: matched[0].id })
      ?? (await loadDirectPayment(payment.id))!
  }
  if (payment.phase === 'receipt_recorded') {
    const claimed = await transition(payment, { phase: 'confirming_booking' })
    if (!claimed) return (await loadDirectPayment(payment.id))!
    if (payment.details) await confirmHostawayTransferInquiry(claimed.reservation_id!)
    payment = claimed
  }
  if (payment.phase === 'confirming_booking') {
    const booking = await readHostawayCheckoutReservation(payment.reservation_id!)
    const expectedBalance = payment.details ? payment.total_cents - payment.amount_cents : 0
    if (!confirmed(booking?.status) || booking.id !== payment.reservation_id || booking.listingMapId !== payment.listing_id
      || booking.currency !== 'CAD' || cents(booking.totalPrice) !== payment.total_cents
      || cents(booking.remainingBalance) !== expectedBalance) return payment
    if (payment.details) {
      const { error } = await guestPortalStore().from('hostaway_checkout_handoffs').update({
        submitted_at: new Date().toISOString(),
      }).eq('attempt_id', payment.id)
      if (error) throw error
      await queueGuestBookingInvitation(booking, payment.details.guest.name)
    }
    payment = await transition(payment, { phase: 'complete' }) ?? (await loadDirectPayment(payment.id))!
    if (payment.details) {
      try { await syncHostawayCrmBooking(guestPortalStore(), booking, payment.details.review.quote.propertyId) }
      catch { console.error('Direct card booking will be synced by the Hostaway job', payment.reservation_id) }
    }
  }
  return payment
}

export async function reconcileDirectRefund(refund: Stripe.Refund) {
  if (refund.status !== 'succeeded' || refund.currency !== 'cad' || typeof refund.payment_intent !== 'string') return true
  const { data, error } = await payments().select('*').eq('stripe_intent_id', refund.payment_intent).maybeSingle()
  if (error) throw error
  const payment = data as Payment | null
  if (!payment) return true
  if (!payment.hostaway_charge_id || !payment.reservation_id) return false
  const refunds = guestPortalStore().from('restnest_direct_card_refunds')
  const { error: claimError } = await refunds.insert({ stripe_refund_id: refund.id, payment_id: payment.id, amount_cents: refund.amount })
  if (claimError && claimError.code !== '23505') throw claimError
  const title = `RestNest Stripe refund ${refund.id}`
  if (!claimError) await recordHostawayDirectCardRefund(payment.reservation_id, payment.hostaway_charge_id, refund.amount, title)
  const charges = await readHostawayCheckoutCharges(payment.reservation_id)
  const matches = Array.isArray(charges) ? charges.filter(charge => charge?.title === title && charge.type === 'refund'
    && charge.currency === 'CAD' && cents(charge.amount) === -refund.amount && Number.isSafeInteger(charge.id)) : []
  if (matches.length !== 1) return false
  const { error: saveError } = await refunds.update({ hostaway_refund_id: matches[0].id }).eq('stripe_refund_id', refund.id)
  if (saveError) throw saveError
  return true
}
