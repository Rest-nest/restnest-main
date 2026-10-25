import { NextRequest, NextResponse } from 'next/server'
import { getAuthorizedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { normalizeFinancials } from '@/lib/checkout/financials'
import { readHostawayCharges } from '@/lib/checkout/hostaway'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_PAYMENTS_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Payments are not available yet.' }, { status: 404, headers: noStoreHeaders() })
  }
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view payments.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getAuthorizedReservation(session.reservationId, session.email, true)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    const charges = await readHostawayCharges(reservation.id).catch(() => null)
    return NextResponse.json({ payment: normalizeFinancials(reservation, charges) }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest payment summary lookup failed')
    return NextResponse.json({ error: 'Payment details are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
