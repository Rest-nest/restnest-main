import { NextRequest, NextResponse } from 'next/server'
import { doorCodeAvailableAt, reservationUtcHourToLocal } from '@/lib/guest-portal/access-window'
import { getVerifiedReservation, getListingGuestGuide, reservationCheckoutAt } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { guestAccessPolicy } from '@/lib/guest-portal/policy'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_DOOR_CODES_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Arrival access is not available yet.' }, { status: 404, headers: noStoreHeaders() })
  }

  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view arrival access.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getVerifiedReservation(session.reservationId, session.email)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    if (reservation.status === 'inquiry' || reservation.status === 'cancelled') {
      return NextResponse.json({ error: 'Entry details are available after your booking is confirmed.' }, { status: 403, headers: noStoreHeaders() })
    }
    const listingAccess = reservation.listingMapId ? await getListingGuestGuide(reservation.listingMapId) : null
    const doorCode = reservation.doorCode || listingAccess?.doorSecurityCode
    if (!doorCode) return NextResponse.json({ status: 'unavailable' }, { headers: noStoreHeaders() })

    let checkInHour = reservationUtcHourToLocal(reservation.arrivalDate, reservation.checkInTime)
    if (reservation.checkInTime != null && checkInHour == null) {
      return NextResponse.json({ status: 'unavailable' }, { headers: noStoreHeaders() })
    }
    if (!Number.isInteger(checkInHour) && reservation.listingMapId) {
      checkInHour = listingAccess?.checkInTimeStart ?? null
    }
    const policy = await guestAccessPolicy()
    const availableAt = doorCodeAvailableAt(reservation.arrivalDate, checkInHour, undefined, policy.door_hours)
    if (!availableAt) return NextResponse.json({ status: 'unavailable' }, { headers: noStoreHeaders() })
    if (Date.now() < availableAt.getTime()) {
      return NextResponse.json({ status: 'locked', availableAt: availableAt.toISOString() }, { headers: noStoreHeaders() })
    }
    const checkoutAt = await reservationCheckoutAt(reservation, listingAccess ?? undefined)
    if (!checkoutAt || Date.now() >= checkoutAt.getTime()) {
      return NextResponse.json({ status: 'unavailable' }, { headers: noStoreHeaders() })
    }
    return NextResponse.json({
      status: 'available',
      code: doorCode,
      instruction: reservation.doorCodeInstruction || listingAccess?.accessInstructions || null,
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest arrival access lookup failed')
    return NextResponse.json({ error: 'Arrival access is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
