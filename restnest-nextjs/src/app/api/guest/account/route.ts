import { NextRequest, NextResponse } from 'next/server'
import { getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view your account.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getVerifiedReservation(session.reservationId, session.email)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    return NextResponse.json({
      account: { guestName: reservation.guestName || 'Guest', expiresAt: session.expiresAt },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest account lookup failed')
    return NextResponse.json({ error: 'Account details are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
