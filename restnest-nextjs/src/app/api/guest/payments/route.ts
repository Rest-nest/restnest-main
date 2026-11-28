import { NextRequest, NextResponse } from 'next/server'
import { getAuthorizedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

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
    const currency = /^[A-Z]{3}$/.test(reservation.currency ?? '') ? reservation.currency : 'CAD'
    const total = typeof reservation.totalPrice === 'number' && Number.isFinite(reservation.totalPrice) && reservation.totalPrice >= 0 ? reservation.totalPrice : null
    const balance = typeof reservation.remainingBalance === 'number' && Number.isFinite(reservation.remainingBalance) && reservation.remainingBalance >= 0 ? reservation.remainingBalance : null
    return NextResponse.json({ payment: { currency, total, balance } }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest payment summary lookup failed')
    return NextResponse.json({ error: 'Payment details are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
