import { NextRequest, NextResponse } from 'next/server'
import { getVerifiedReservation, getGuestBookingHistory, type GuestReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { createServerClient } from '@/lib/supabase-server'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

function reservationTimestamp(value?: string | null) {
  if (!value) return 0
  const timestamp = Date.parse(value.replace(' ', 'T') + (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}$/.test(value) ? 'Z' : ''))
  return Number.isFinite(timestamp) ? timestamp : 0
}

async function getAllGuestReservations(email: string) {
  const reservations = new Map<string, GuestReservation>()
  const seenCursors = new Set<string>()
  let cursor: string | undefined
  do {
    const { bookings, nextCursor } = await getGuestBookingHistory(email, cursor)
    for (const booking of bookings) reservations.set(String(booking.id), booking)
    if (!nextCursor) break
    if (seenCursors.has(nextCursor)) throw new Error('Booking history cursor did not advance')
    seenCursors.add(nextCursor)
    cursor = nextCursor
  } while (cursor)
  return [...reservations.values()]
}

export async function GET(request: NextRequest) {
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view booking history.' }, { status: 401, headers: noStoreHeaders() })
    const verified = await getVerifiedReservation(session.reservationId, session.email)
    if (!verified) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    const db = guestPortalStore()
    const [emailReservations, accountResult] = await Promise.all([
      getAllGuestReservations(session.email),
      db.from('guest_accounts').select('id').eq('email', session.email).maybeSingle(),
    ])
    const { data: account, error: accountError } = accountResult
    if (accountError) throw accountError
    if (!account) return NextResponse.json({ error: 'Your booking account is unavailable.' }, { status: 403, headers: noStoreHeaders() })
    const { data: links, error: linksError } = await db.from('guest_account_bookings').select('reservation_id').eq('account_id', account.id)
    if (linksError) throw linksError
    const linkedIds = new Set((links ?? []).map(link => link.reservation_id))
    const reservations = emailReservations
      .filter(item => linkedIds.has(String(item.id)) || (item.isStagingEtransfer && /^RN-STG-[A-F0-9]{10}$/.test(String(item.id))))
      .map(item => ({ item, createdAt: reservationTimestamp(item.reservationDate) }))
      .sort((a, b) => b.createdAt - a.createdAt || String(b.item.id).localeCompare(String(a.item.id)))
      .map(({ item }) => item)
    const listingIds = [...new Set(reservations.map((item) => item.listingMapId).filter((id): id is number => typeof id === 'number'))]
    const names = new Map<number, string>()
    if (listingIds.length) {
      const { data, error } = await createServerClient().from('properties').select('title,hostaway_listing_id').in('hostaway_listing_id', listingIds)
      if (error) throw error
      for (const property of data ?? []) if (property.hostaway_listing_id != null) names.set(Number(property.hostaway_listing_id), property.title)
    }
    const bookings = reservations.map((item) => ({
      number: String(item.id),
      listingName: item.listingMapId ? names.get(item.listingMapId) ?? 'RestNest property' : 'RestNest property',
      checkIn: item.arrivalDate ?? null,
      checkOut: item.departureDate ?? null,
      current: String(item.id) === session.reservationId,
      status: item.status,
      canAccess: linkedIds.has(String(item.id)) && item.status !== 'cancelled',
    }))
    return NextResponse.json({ bookings }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest history lookup failed')
    return NextResponse.json({ error: 'Booking history is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
