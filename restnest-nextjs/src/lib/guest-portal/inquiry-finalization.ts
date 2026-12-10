import 'server-only'
import { createHmac } from 'node:crypto'
import Stripe from 'stripe'
import { CheckoutError } from '@/lib/checkout/domain'
import { attachHostawayCheckoutCard, hasHostawayAutoPaymentRules, requireHostawayLiveStripe } from '@/lib/checkout/hostaway'
import { confirmedInquiryStatuses, inquiryLocalDate, supportsInquiryCardSave } from './inquiry-card-policy'
import { getGuestCharges, getVerifiedReservation, type GuestReservation } from './hostaway'
import { inquiryCardState, inquiryFinalizations, invitedInquiryIds } from './inquiry-invitations'

type Guest = { reservationId: string; email: string }
const stripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!, { timeout: 10_000 })

async function verifiedOffer(guest: Guest) {
  const [booking, invites] = await Promise.all([
    getVerifiedReservation(guest.reservationId, guest.email),
    invitedInquiryIds(guest.email, [guest.reservationId]),
  ])
  if (!booking || String(booking.id) !== guest.reservationId || !invites.has(guest.reservationId)) {
    throw new CheckoutError('This booking offer is no longer available.', 404)
  }
  return booking
}

async function verifySaveOnly(booking: GuestReservation, guest: Guest) {
  // Hostaway exposes account rules but provides no reliable pre-confirmation rule assignment.
  const [charges, rulesActive] = await Promise.all([getGuestCharges(guest.reservationId), hasHostawayAutoPaymentRules()])
  if (rulesActive || !supportsInquiryCardSave(booking, charges, inquiryLocalDate())) {
    throw new CheckoutError('Online card saving is unavailable for this offer. Contact RestNest for help.', 409)
  }
}

const signature = (guest: Guest, booking: GuestReservation) =>
  createHmac('sha256', process.env.HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET!).update(JSON.stringify([
    'save-card', guest.reservationId, guest.email, Number(booking.listingMapId),
    booking.arrivalDate, booking.departureDate, booking.adults, booking.children, booking.numberOfGuests,
    booking.currency, booking.totalPrice,
  ])).digest('hex')

async function review(guest: Guest) {
  const [booking, cardState] = await Promise.all([verifiedOffer(guest), inquiryCardState(guest.reservationId, guest.email)])
  if (confirmedInquiryStatuses.has(booking.status ?? '')) return { booking, state: 'confirmed' as const }
  if (booking.status !== 'inquiry') return { booking, state: 'unavailable' as const }
  return { booking, state: cardState }
}

export async function getInquiryFinalizationStatus(guest: Guest) {
  return { state: (await review(guest)).state }
}

export async function prepareInquiryFinalization(guest: Guest) {
  const { booking, state } = await review(guest)
  if (state !== 'ready') return { state }
  await Promise.all([verifySaveOnly(booking, guest), requireHostawayLiveStripe(Number(booking.listingMapId))])
  const intent = await stripe().setupIntents.create({
    usage: 'off_session',
    allowed_payment_method_types: ['card'],
    metadata: { restnest_inquiry_card_save: signature(guest, booking) },
  })
  if (!intent.livemode || !intent.client_secret) throw new CheckoutError('Secure card details are temporarily unavailable.', 503)
  return { state: 'card' as const, clientSecret: intent.client_secret, publishableKey: process.env.STRIPE_PUBLISHABLE_KEY! }
}

export async function submitInquiryFinalization(guest: Guest, setupIntentId: string) {
  const { booking, state } = await review(guest)
  if (state !== 'ready') return { state }
  const intent = await stripe().setupIntents.retrieve(setupIntentId)
  if (!intent.livemode || intent.usage !== 'off_session' || intent.status !== 'succeeded' || typeof intent.payment_method !== 'string'
    || intent.metadata?.restnest_inquiry_card_save !== signature(guest, booking) || Date.now() - intent.created * 1000 > 30 * 60_000) {
    throw new CheckoutError('The offer or card verification changed. Review the offer and try again.', 409)
  }
  await verifySaveOnly(booking, guest)
  const id = Number(guest.reservationId)
  const { error } = await inquiryFinalizations().insert({
    reservation_id: id, guest_email: guest.email, setup_intent_id: intent.id, terms: { mode: 'save_card' },
  })
  if (error?.code === '23505') return getInquiryFinalizationStatus(guest)
  if (error) throw error

  // The provider may save the card before a timeout. Never replay the attachment.
  try {
    const card = await attachHostawayCheckoutCard(id, intent.payment_method)
    if (card?.reservationId !== id || card.paymentProvider !== 'stripe' || Number(card.isDefault) !== 1) return { state: 'pending' as const }
    const { error: saveError } = await inquiryFinalizations().update({ card_saved_at: new Date().toISOString() })
      .eq('reservation_id', id).eq('setup_intent_id', intent.id)
    if (saveError) throw saveError
    return { state: 'saved' as const }
  } catch {
    console.error('Hostaway inquiry card attachment requires reconciliation', { reservationId: id })
    return { state: 'pending' as const }
  }
}
