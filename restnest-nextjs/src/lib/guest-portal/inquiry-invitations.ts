import 'server-only'
import { guestPortalStore } from './store'

export function inquiryInvitations() {
  return guestPortalStore().from('guest_inquiry_invitations')
}

export function inquiryFinalizations() {
  return guestPortalStore().from('guest_inquiry_finalizations')
}

export async function inquiryCardState(reservationId: string, email: string, allowUnmigrated = false): Promise<'ready' | 'pending' | 'saved'> {
  const { data, error } = await inquiryFinalizations().select('guest_email,card_saved_at').eq('reservation_id', reservationId).maybeSingle()
  if (allowUnmigrated && (error?.code === '42703' || error?.code === 'PGRST204')) {
    const legacy = await inquiryFinalizations().select('reservation_id').eq('reservation_id', reservationId).maybeSingle()
    if (legacy.error) throw legacy.error
    return legacy.data ? 'pending' : 'ready'
  }
  if (allowUnmigrated && (error?.code === '42P01' || error?.code === 'PGRST205')) return 'ready'
  if (error) throw error
  if (!data) return 'ready'
  return data.guest_email === email && data.card_saved_at ? 'saved' : 'pending'
}

export function guestBookingLink(reservationId: string, offer = false) {
  const url = new URL('/guest', process.env.GUEST_PORTAL_ORIGIN || 'https://restnest.ca')
  url.searchParams.set('reservation', reservationId)
  if (offer) url.searchParams.set('view', 'offer')
  return url.toString()
}

export function inquiryGuestLink(reservationId: string) {
  return guestBookingLink(reservationId, true)
}

export async function invitedInquiryIds(email: string, ids: (number | string)[]) {
  if (!ids.length) return new Set<string>()
  const { data, error } = await inquiryInvitations().select('reservation_id')
    .eq('guest_email', email.trim().toLowerCase()).in('reservation_id', ids)
  if (error) throw error
  return new Set((data ?? []).map(row => String(row.reservation_id)))
}
