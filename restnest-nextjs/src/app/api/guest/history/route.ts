import { NextRequest, NextResponse } from 'next/server'
import { getVerifiedReservation, getGuestBookingHistory, stayIsCurrent } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { createServerClient } from '@/lib/supabase-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const cursor = request.nextUrl.searchParams.get('afterId') ?? undefined
  if (cursor && !/^[1-9]\d{0,11}$/.test(cursor)) {
    return NextResponse.json({ error: 'Invalid history page.' }, { status: 400, headers: noStoreHeaders() })
  }
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view booking history.' }, { status: 401, headers: noStoreHeaders() })
    const verified = await getVerifiedReservation(session.reservationId, session.email)
    if (!verified) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    const { bookings: reservations, nextCursor } = await getGuestBookingHistory(session.email, cursor)
    const listingIds = [...new Set(reservations.map((item) => item.listingMapId).filter((id): id is number => typeof id === 'number'))]
    const names = new Map<number, string>()
    if (listingIds.length) {
      const { data, error } = await createServerClient().from('properties').select('title,hostaway_listing_id').in('hostaway_listing_id', listingIds)
      if (error) throw error
      for (const property of data ?? []) if (property.hostaway_listing_id != null) names.set(Number(property.hostaway_listing_id), property.title)
    }
    const bookings = await Promise.all(reservations.map(async (item) => ({
      number: String(item.id),
      listingName: item.listingMapId ? names.get(item.listingMapId) ?? 'RestNest property' : 'RestNest property',
      checkIn: item.arrivalDate ?? null,
      checkOut: item.departureDate ?? null,
      current: String(item.id) === session.reservationId,
      status: item.status,
      canAccess: item.status !== 'cancelled' && await stayIsCurrent(item),
    })))
    return NextResponse.json({ nextCursor, bookings }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest history lookup failed')
    return NextResponse.json({ error: 'Booking history is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
