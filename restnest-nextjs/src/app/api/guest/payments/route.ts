import { NextRequest, NextResponse } from 'next/server'
import { getGuestCharges, getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'

const currencyCode = (value: string | null | undefined, fallback = 'CAD'): string =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : fallback

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_PAYMENTS_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Payments are not available yet.' }, { status: 404, headers: noStoreHeaders() })
  }
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view payments.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getVerifiedReservation(session.reservationId, session.email, true)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    const currency = currencyCode(reservation.currency)
    const total = typeof reservation.totalPrice === 'number' && Number.isFinite(reservation.totalPrice) && reservation.totalPrice >= 0 ? reservation.totalPrice : null
    const balance = typeof reservation.remainingBalance === 'number' && Number.isFinite(reservation.remainingBalance) && reservation.remainingBalance >= 0 ? reservation.remainingBalance : null
    let paymentUrl: string | null = null
    if (reservation.guestPortalUrl) {
      try {
        const url = new URL(reservation.guestPortalUrl)
        if (url.protocol === 'https:' && url.hostname === 'guest-portal.hostaway.com') paymentUrl = url.toString()
      } catch { /* Ignore malformed or unexpected external links. */ }
    }
    let rentalAgreementUrl: string | null = null
    if (reservation.rentalAgreementFileUrl) {
      try {
        const url = new URL(reservation.rentalAgreementFileUrl)
        if (url.protocol === 'https:') rentalAgreementUrl = url.toString()
      } catch { /* Ignore malformed agreement links. */ }
    }
    let chargesAvailable = true
    let charges: Array<{ id: number; type: string; title: string; amount: number; currency: string; paymentMethod: string; status: string; date: string | null }> = []
    try {
      const records = await getGuestCharges(String(reservation.id))
      charges = records.flatMap(charge => {
        const amount = charge.amount
        if (typeof amount !== 'number' || !Number.isFinite(amount)) return []
        return [{
          id: charge.id,
          type: charge.type ?? 'charge',
          title: charge.title?.trim() || 'Reservation payment',
          amount,
          currency: currencyCode(charge.currency, currency),
          paymentMethod: charge.paymentMethod?.trim() || 'Not specified',
          status: charge.status?.trim() || 'unknown',
          date: charge.chargeDate ?? charge.scheduledDate ?? null,
        }]
      })
    } catch {
      chargesAvailable = false
      console.error('Hostaway guest charges could not be loaded')
    }
    return NextResponse.json({
      payment: {
        currency,
        total,
        balance,
        paymentUrl,
        charges,
        chargesAvailable,
        rentalAgreementStatus: reservation.reservationAgreement ?? null,
        rentalAgreementUrl,
      },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest payment summary lookup failed')
    return NextResponse.json({ error: 'Payment details are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
