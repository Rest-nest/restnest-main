import { NextRequest, NextResponse } from 'next/server'
import { getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, GUEST_COOKIE, hashValue, noStoreHeaders, sameOrigin } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { invitedInquiryIds } from '@/lib/guest-portal/inquiry-invitations'

export async function POST(request: NextRequest) {
  const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStoreHeaders() })
  if (!sameOrigin(request)) return respond({ error: 'Invalid request origin.' }, 403)
  try {
    const session = await guestSession(request)
    if (!session) return respond({ error: 'Please sign in again.' }, 401)
    const body = await request.json()
    const id = String(body.reservationId ?? '')
    const hostawayId = /^[1-9]\d{0,11}$/.test(id)
    const stagingId = process.env.GUEST_PORTAL_STAGING_BOOKINGS === 'true' && /^RN-STG-[A-F0-9]{10}$/.test(id)
    if (!hostawayId && !stagingId) return respond({ error: 'Invalid booking.' }, 400)
    const db = guestPortalStore()
    const { data: account, error: accountError } = await db.from('guest_accounts').select('id').eq('email', session.email).maybeSingle()
    if (accountError) throw accountError
    if (!account) return respond({ error: 'This booking is not linked to your account.' }, 403)
    const { data: linked, error: linkError } = await db.from('guest_account_bookings').select('reservation_id')
      .eq('account_id', account.id).eq('reservation_id', id).maybeSingle()
    if (linkError) throw linkError
    if (!linked && (!hostawayId || !(await invitedInquiryIds(session.email, [id])).has(id))) {
      return respond({ error: 'This booking is not linked to your account.' }, 403)
    }
    const booking = await getVerifiedReservation(id, session.email)
    if (!booking || booking.status === 'cancelled') return respond({ error: 'Stay details are unavailable for this booking.' }, 403)
    if (!linked) {
      const { error } = await db.rpc('link_verified_guest_booking', { guest_email: session.email, booking_id: id })
      if (error) throw error
    }
    const { data, error } = await db.from('guest_login_sessions')
      .update({ reservation_id: id }).eq('token_hash', hashValue(request.cookies.get(GUEST_COOKIE)!.value))
      .is('revoked_at', null).gt('expires_at', new Date().toISOString()).select('reservation_id').maybeSingle()
    if (error) throw error
    if (!data) return respond({ error: 'Please sign in again.' }, 401)
    return respond({ success: true })
  } catch {
    return respond({ error: 'Could not open this booking. Please try again.' }, 503)
  }
}
