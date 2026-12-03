import 'server-only'
import { after } from 'next/server'
import { bookingMatchesIdentity } from './booking-identity'
import { guestInvitationsEnabled, sendGuestInvitation } from './email'
import { getVerifiedReservation, type GuestReservation } from './hostaway'
import { guestPortalStore } from './store'

type Invitation = { reservation_id: number; guest_email: string; guest_name: string }
const table = () => guestPortalStore().from('guest_booking_invitations')
const columns = 'reservation_id,guest_email,guest_name'

async function deliver(invitation: Invitation) {
  const { reservation_id: id, guest_email: email, guest_name: name } = invitation
  const number = String(id)
  const booking = await getVerifiedReservation(number, email)
  const eligible = booking && bookingMatchesIdentity(booking, email, number)
  // Hostaway may temporarily lag behind the confirmation write. Retry an unresolved result.
  if (!booking) throw new Error('The invitation reservation could not be verified')
  if (eligible) await sendGuestInvitation(email, name, number)
  const now = new Date().toISOString()
  const { error } = await table().update(eligible ? { sent_at: now } : { discarded_at: now })
    .eq('reservation_id', id).is('sent_at', null).is('discarded_at', null)
  if (error) throw error
}

/** Call after the first payment and confirmed Hostaway booking were read back. */
export async function queueGuestBookingInvitation(booking: GuestReservation, nameFallback?: string) {
  if (!guestInvitationsEnabled()) return
  const number = String(booking.id)
  const email = booking.guestEmail?.trim().toLowerCase() ?? ''
  if (!/^[1-9]\d{0,11}$/.test(number) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !bookingMatchesIdentity(booking, email, number)) return
  const name = (booking.guestFirstName?.trim() || booking.guestName?.trim() || nameFallback?.trim() || 'there').slice(0, 120)
  const { data, error } = await table().upsert({
    reservation_id: Number(number), guest_email: email, guest_name: name,
  }, { onConflict: 'reservation_id', ignoreDuplicates: true }).select(columns).maybeSingle()
  if (error) throw error
  if (data) after(async () => {
    try { await deliver(data) }
    catch { console.error('Guest invitation queued for retry', number) }
  })
}

/** Reuse the scheduled Hostaway sync for delivery recovery. */
export async function retryGuestBookingInvitations() {
  if (!guestInvitationsEnabled()) return
  // Resend deduplicates for 24 hours. Leave a margin and never replay an older ambiguous request.
  const cutoff = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString()
  const { data, error } = await table().select(columns).is('sent_at', null).is('discarded_at', null)
    .gt('created_at', cutoff).order('created_at').limit(10)
  if (error) throw error
  for (const invitation of data ?? []) {
    try { await deliver(invitation) }
    catch { console.error('Guest invitation still pending', invitation.reservation_id) }
  }
}
