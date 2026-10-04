import { NextRequest, NextResponse } from 'next/server'
import { doorCodeAvailableAt } from '@/lib/guest-portal/access-window'
import { getAuthorizedReservation, getListingArrivalHour } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_DOOR_CODES_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Arrival access is not available yet.' }, { status: 404, headers: noStoreHeaders() })
  }

  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view arrival access.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getAuthorizedReservation(session.reservationId, session.email)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    if (!reservation.doorCode) return NextResponse.json({ status: 'unavailable' }, { headers: noStoreHeaders() })

    let checkInHour = reservation.checkInTime
    if (!Number.isInteger(checkInHour) && reservation.listingMapId) {
      checkInHour = await getListingArrivalHour(reservation.listingMapId)
    }
    const availableAt = doorCodeAvailableAt(reservation.arrivalDate, checkInHour)
    if (!availableAt) return NextResponse.json({ status: 'unavailable' }, { headers: noStoreHeaders() })
    if (Date.now() < availableAt.getTime()) {
      return NextResponse.json({ status: 'locked', availableAt: availableAt.toISOString() }, { headers: noStoreHeaders() })
    }
    return NextResponse.json({
      status: 'available',
      code: reservation.doorCode,
      instruction: reservation.doorCodeInstruction ?? null,
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest arrival access lookup failed')
    return NextResponse.json({ error: 'Arrival access is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
