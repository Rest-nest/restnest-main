import 'server-only'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { syncHostawayCrmBooking } from '@/lib/guest-portal/hostaway-crm'
import { queueGuestBookingInvitation } from '@/lib/guest-portal/booking-invitations'
import { CheckoutError } from './domain'
import { cancelHostawayTransferInquiry, confirmHostawayTransferInquiry, readHostawayCheckoutCharges, readHostawayCheckoutReservation, recordHostawayTransferReceipt } from './hostaway'
import { hostawayTransferState } from './hostaway-payment-state'
import { settleTransferCredit } from './hostaway-transfer-rewards'

export type TransferResolution = 'received' | 'cancelled'

async function loadHandoff(reservationId: number) {
  const { data, error } = await guestPortalStore().from('hostaway_checkout_handoffs')
    .select('attempt_id,listing_id,total_cents,payment_expected_cents,staff_resolution,reward_state')
    .eq('reservation_id', reservationId).eq('payment_method', 'etransfer').not('submitted_at', 'is', null).maybeSingle()
  if (error) throw error
  if (!data) throw new CheckoutError('This RestNest e-transfer was not found.', 404)
  const listingId = Number(data.listing_id)
  const totalCents = Number(data.total_cents)
  const dueCents = Number(data.payment_expected_cents)
  if (![listingId, totalCents, dueCents].every(Number.isSafeInteger) || listingId < 1 || dueCents < 1 || dueCents > totalCents) {
    throw new CheckoutError('The transfer amount could not be verified.', 409)
  }
  return { ...data, expected: { reservationId, listingId, totalCents, dueCents } }
}

export async function hostawayTransferAmount(reservationId: number) {
  const { expected } = await loadHandoff(reservationId)
  return { dueCents: expected.dueCents }
}

export async function resolveHostawayTransfer(reservationId: number, action: TransferResolution, dueCents: number, staffId: string) {
  const handoff = await loadHandoff(reservationId)
  const { expected } = handoff
  if (dueCents !== expected.dueCents) throw new CheckoutError('The amount changed. Open the booking again to review it.', 409)
  const db = guestPortalStore()
  const manualReview = () => new CheckoutError('Check the booking and payment in Hostaway before retrying.', 409)

  async function readState() {
    const [booking, charges] = await Promise.all([readHostawayCheckoutReservation(reservationId), readHostawayCheckoutCharges(reservationId)])
    if (!booking || Number(booking.channelId) !== 2000 || booking.source !== `rn-et-${handoff.attempt_id}` || !Array.isArray(charges)) throw manualReview()
    const state = hostawayTransferState(booking, charges, expected)
    const receipt = booking.status === 'inquiry' ? hostawayTransferState({ ...booking, status: 'new' }, charges, expected) : state
    return { booking, charges, state, receiptRecorded: receipt === 'paid' || receipt === 'deposit_paid' } as const
  }

  function resolved({ state }: Awaited<ReturnType<typeof readState>>) {
    return action === 'received' ? state === 'paid' || state === 'deposit_paid' : state === 'cancelled'
  }

  function requireEligible(current: Awaited<ReturnType<typeof readState>>) {
    if (action === 'cancelled') {
      if (current.booking.status !== 'inquiry' || current.state !== 'transfer_pending') {
        throw new CheckoutError('This request can only be cancelled here before confirmation and payment.', 409)
      }
    } else if (!current.receiptRecorded && (current.state !== 'transfer_pending'
      || !['inquiry', 'new', 'modified', 'confirmed'].includes(current.booking.status)
      || current.charges.some(charge => charge?.status !== 'cancelled'))) {
      throw manualReview()
    }
  }

  let current = await readState()
  if (!resolved(current)) {
    if (handoff.staff_resolution) throw manualReview()
    requireEligible(current)
    // Reserve the operation before calling Hostaway. An interrupted write must be reconciled, never replayed.
    const { data: claimed, error } = await db.from('hostaway_checkout_handoffs')
      .update({ staff_resolution: action, staff_resolution_by: staffId, staff_resolution_started_at: new Date().toISOString() })
      .eq('reservation_id', reservationId).is('staff_resolution', null).select('reservation_id').maybeSingle()
    if (error) throw error
    if (!claimed) throw manualReview()

    current = await readState()
    if (!resolved(current)) {
      requireEligible(current)
      if (action === 'cancelled') {
        await cancelHostawayTransferInquiry(reservationId)
      } else {
        if (!current.receiptRecorded) {
          await recordHostawayTransferReceipt(reservationId, expected.dueCents)
          current = await readState()
          if (!current.receiptRecorded) throw manualReview()
        }
        if (current.booking.status === 'inquiry') await confirmHostawayTransferInquiry(reservationId)
      }
      current = await readState()
      if (!resolved(current)) throw manualReview()
    }
  }

  if (action === 'received') await queueGuestBookingInvitation(current.booking)

  try {
    if (handoff.reward_state === 'held') await settleTransferCredit(reservationId, current.state)
    const { data: property, error } = await db.from('properties').select('id').eq('hostaway_listing_id', expected.listingId).maybeSingle()
    if (error) throw error
    if (property) {
      const booking = current.state === 'paid' ? { ...current.booking, paymentStatus: 'Paid' } : current.booking
      await syncHostawayCrmBooking(db, booking, property.id, { etransfer: true })
    }
  } catch {
    console.error('Could not reconcile resolved Hostaway transfer in RestNest', reservationId)
  }
  return { state: current.state }
}
