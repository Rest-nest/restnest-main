import 'server-only'
import { createHmac } from 'node:crypto'
import Stripe from 'stripe'
import { CheckoutError } from '@/lib/checkout/domain'
import { attachHostawayCheckoutCard, confirmHostawayInquiry, requireHostawayLiveStripe, verifyHostawayAvailability } from '@/lib/checkout/hostaway'
import { bookingMatchesDirectInquiry } from './booking-identity'
import { getGuestCharges, getVerifiedReservation, type GuestReservation } from './hostaway'
import { inquiryFinalizationExists, inquiryFinalizations, invitedInquiryIds } from './inquiry-invitations'
import { confirmedInquiryStatuses, inquiryLocalDate, inquiryPaymentTerms, type InquiryPaymentTerms } from './inquiry-payment-terms'

type Guest = { reservationId: string; email: string }
const stripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!, { timeout: 10_000 })

async function verifiedOffer(guest: Guest) {
  const [booking, invites] = await Promise.all([
    getVerifiedReservation(guest.reservationId, guest.email, true),
    invitedInquiryIds(guest.email, [guest.reservationId]),
  ])
  if (!booking || String(booking.id) !== guest.reservationId || !invites.has(guest.reservationId)
    || Number(booking.channelId) !== 2000 || /^(rn-et|rn-card|restnest)-[0-9a-f-]{36}$/i.test(booking.source ?? '')) {
    throw new CheckoutError('This booking offer is no longer available.', 404)
  }
  return booking
}

async function review(booking: GuestReservation, guest: Guest) {
  if (!bookingMatchesDirectInquiry(booking, guest.email)) throw new CheckoutError('This offer has changed. Refresh the page to see its current status.', 409)
  const terms = inquiryPaymentTerms(booking, await getGuestCharges(guest.reservationId), inquiryLocalDate())
  if (!terms) throw new CheckoutError('We could not verify the payment schedule for this offer. Review the offer again or contact RestNest.', 409)
  return terms
}

const signature = (guest: Guest, booking: GuestReservation, terms: InquiryPaymentTerms) =>
  createHmac('sha256', process.env.HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET!).update(JSON.stringify([
    guest.reservationId, guest.email, Number(booking.listingMapId), booking.arrivalDate, booking.departureDate,
    booking.adults, booking.children, booking.numberOfGuests, booking.currency, terms,
  ])).digest('hex')

function checkAvailability(booking: GuestReservation) {
  const checkIn = booking.arrivalDate!
  const checkOut = booking.departureDate!
  return verifyHostawayAvailability(Number(booking.listingMapId), {
    checkIn, checkOut, nights: (Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000,
  }, { honorStayRules: false })
}

export async function getInquiryFinalizationStatus(guest: Guest) {
  const [booking, submitted] = await Promise.all([verifiedOffer(guest), inquiryFinalizationExists(guest.reservationId)])
  if (confirmedInquiryStatuses.has(booking.status ?? '')) return { state: 'confirmed' as const }
  if (booking.status !== 'inquiry') return { state: 'unavailable' as const }
  return { state: submitted ? 'pending' as const : 'ready' as const }
}

export async function prepareInquiryFinalization(guest: Guest) {
  const [booking, submitted] = await Promise.all([verifiedOffer(guest), inquiryFinalizationExists(guest.reservationId)])
  if (confirmedInquiryStatuses.has(booking.status ?? '')) return { state: 'confirmed' as const }
  if (submitted) return { state: 'pending' as const }
  const terms = await review(booking, guest)
  await Promise.all([requireHostawayLiveStripe(Number(booking.listingMapId)), checkAvailability(booking)])
  const intent = await stripe().setupIntents.create({
    usage: 'off_session',
    allowed_payment_method_types: ['card'],
    metadata: { restnest_inquiry_terms: signature(guest, booking, terms) },
  })
  if (!intent.livemode || !intent.client_secret) throw new CheckoutError('Secure card details are temporarily unavailable.', 503)
  return { state: 'card' as const, terms, clientSecret: intent.client_secret, publishableKey: process.env.STRIPE_PUBLISHABLE_KEY! }
}

export async function submitInquiryFinalization(guest: Guest, setupIntentId: string) {
  const [booking, submitted] = await Promise.all([verifiedOffer(guest), inquiryFinalizationExists(guest.reservationId)])
  if (confirmedInquiryStatuses.has(booking.status ?? '')) return { state: 'confirmed' as const }
  if (booking.status !== 'inquiry') return { state: 'unavailable' as const }
  if (submitted) return { state: 'pending' as const }
  const [terms, intent] = await Promise.all([review(booking, guest), stripe().setupIntents.retrieve(setupIntentId)])
  const acceptedTerms = intent.metadata?.restnest_inquiry_terms
  if (!intent.livemode || intent.usage !== 'off_session' || intent.status !== 'succeeded' || typeof intent.payment_method !== 'string'
    || acceptedTerms !== signature(guest, booking, terms) || Date.now() - intent.created * 1000 > 30 * 60_000) {
    throw new CheckoutError('The offer or payment schedule may have changed. Review the latest details before trying again.', 409)
  }
  await checkAvailability(booking)
  const { error } = await inquiryFinalizations().insert({
    reservation_id: Number(guest.reservationId), guest_email: guest.email, setup_intent_id: intent.id, terms,
  })
  if (error?.code === '23505') return getInquiryFinalizationStatus(guest)
  if (error) throw error

  // A provider timeout can occur after saving the card or confirming the offer. Never replay either write.
  try {
    const id = Number(guest.reservationId)
    const card = await attachHostawayCheckoutCard(id, intent.payment_method)
    if (card?.reservationId !== id || card.paymentProvider !== 'stripe' || Number(card.isDefault) !== 1) {
      return { state: 'pending' as const }
    }
    const latest = await verifiedOffer(guest)
    if (confirmedInquiryStatuses.has(latest.status ?? '')) return { state: 'confirmed' as const }
    const latestTerms = await review(latest, guest)
    if (signature(guest, latest, latestTerms) !== acceptedTerms) return { state: 'pending' as const }
    await confirmHostawayInquiry(id)
  } catch {
    console.error('Hostaway inquiry finalization requires reconciliation', { reservationId: guest.reservationId })
  }
  return getInquiryFinalizationStatus(guest)
}
