import 'server-only'
import { guestPortalStore } from './store'

export function inquiryInvitations() {
  return guestPortalStore().from('guest_inquiry_invitations')
}

export function inquiryFinalizations() {
  return guestPortalStore().from('guest_inquiry_finalizations')
}

export async function inquiryFinalizationExists(reservationId: string, allowUnmigrated = false) {
  const { count, error } = await inquiryFinalizations().select('reservation_id', { count: 'exact', head: true }).eq('reservation_id', reservationId)
  if (allowUnmigrated && (error?.code === '42P01' || error?.code === 'PGRST205')) return false
  if (error) throw error
  return Boolean(count)
}

export function inquiryGuestLink(reservationId: string) {
  const url = new URL('/guest', process.env.GUEST_PORTAL_ORIGIN || 'https://restnest.ca')
  url.searchParams.set('reservation', reservationId)
  url.searchParams.set('view', 'offer')
  return url.toString()
}

export async function invitedInquiryIds(email: string, ids: (number | string)[]) {
  if (!ids.length) return new Set<string>()
  const { data, error } = await inquiryInvitations().select('reservation_id')
    .eq('guest_email', email.trim().toLowerCase()).in('reservation_id', ids)
  if (error) throw error
  return new Set((data ?? []).map(row => String(row.reservation_id)))
}
