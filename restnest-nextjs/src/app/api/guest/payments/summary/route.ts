import { NextRequest, NextResponse } from 'next/server'
import { GET as paymentSummary } from '../route'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { createServerClient } from '@/lib/supabase-server'
import { guestGuideStore } from '@/lib/guest-portal/store'
import { invoiceSummaryPdf } from '@/lib/guest-portal/invoice-summary'
import type { Attempt } from '@/lib/checkout/domain'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  // Reuse the payments feature gate, authenticated ownership checks and totals.
  const response = await paymentSummary(request)
  if (!response.ok) return response
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to download your summary.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getVerifiedReservation(session.reservationId, session.email, true, true)
    if (!reservation) return NextResponse.json({ error: 'Booking unavailable.' }, { status: 403, headers: noStoreHeaders() })
    const { payment } = await response.json()
    const test = String(reservation.id).startsWith('RN-STG-')
    let property = 'Your RestNest stay'
    if (reservation.listingMapId) {
      const { data } = await createServerClient().from('properties').select('title').eq('hostaway_listing_id', reservation.listingMapId).maybeSingle()
      if (data?.title) property = data.title
    }
    let items: Array<{ title: string; amount: number }> = []
    if (test) {
      const { data, error } = await guestGuideStore().from('staging_checkout_attempts').select('attempt')
        .eq('reservation_number', String(reservation.id)).eq('guest_email', session.email).maybeSingle()
      if (error) throw error
      const attempt = data?.attempt as Attempt | undefined
      if (attempt?.quote) {
        property = attempt.quote.title
        items = attempt.quote.components.map(item => ({ title: item.title, amount: item.cents / 100 }))
      }
    } else {
      items = (reservation.financeField ?? []).flatMap(field => {
        const amount = field.total ?? field.value
        const name = field.name?.trim()
        if (!name || /^(total|totalPrice|remainingBalance|paid|balance)$/i.test(name) || typeof amount !== 'number' || !Number.isFinite(amount)) return []
        return [{ title: name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '), amount }]
      })
      if (!items.length) items = payment.bookingFees ?? []
    }
    const bytes = await invoiceSummaryPdf({ number: String(reservation.id), property, guest: reservation.guestName || 'Guest',
      checkIn: reservation.arrivalDate ?? null, checkOut: reservation.departureDate ?? null,
      currency: payment.currency, total: payment.total, paid: payment.paid, balance: payment.balance, test, items })
    const filename = String(reservation.id).replace(/[^a-zA-Z0-9_-]/g, '')
    return new NextResponse(Buffer.from(bytes), { headers: { ...noStoreHeaders(), 'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="RestNest-summary-${filename}.pdf"`, 'X-Content-Type-Options': 'nosniff' } })
  } catch {
    return NextResponse.json({ error: 'Your booking summary is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
