import { NextRequest, NextResponse } from 'next/server'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { getAuthorizedReservation } from '@/lib/guest-portal/hostaway'
import { eligibleOffers } from '@/lib/guest-portal/services'

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_SERVICES_ENABLED !== 'true') return NextResponse.json({ error: 'Services are not available yet.' }, { status: 404, headers: noStoreHeaders() })
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view services.' }, { status: 401, headers: noStoreHeaders() })
    const booking = await getAuthorizedReservation(session.reservationId, session.email)
    if (!booking) return NextResponse.json({ error: 'Stay access has ended.' }, { status: 403, headers: noStoreHeaders() })
    return NextResponse.json({ offers: await eligibleOffers(booking.listingMapId) }, { headers: noStoreHeaders() })
  } catch {
    return NextResponse.json({ error: 'Services are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
