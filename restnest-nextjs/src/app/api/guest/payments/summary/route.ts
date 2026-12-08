import { NextRequest, NextResponse } from 'next/server'
import { GET as paymentSummary } from '../route'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { getListingGuestGuide, getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { bookingSensitiveContentIsAvailable } from '@/lib/guest-portal/content-window'
import { guestAccessPolicy } from '@/lib/guest-portal/policy'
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
    if (reservation.status === 'inquiry') return NextResponse.json({ error: 'The invoice is available after the booking is confirmed.' }, { status: 409, headers: noStoreHeaders() })
    const { payment } = await response.json()
    const test = String(reservation.id).startsWith('RN-STG-')
    const listing = reservation.listingMapId ? await getListingGuestGuide(reservation.listingMapId).catch(() => null) : null
    let addressVisible = false
    try {
      const policy = await guestAccessPolicy()
      addressVisible = await bookingSensitiveContentIsAvailable(reservation, policy.address_hours ?? 24)
    } catch { /* Keep the address private when its access policy cannot be checked. */ }
    let property = 'Your RestNest stay'
    if (reservation.listingMapId) {
      const { data } = await createServerClient().from('properties').select('title').eq('hostaway_listing_id', reservation.listingMapId).maybeSingle()
      if (data?.title) property = data.title
    }
    let items: Array<{ title: string; amount: number }> = payment.priceBreakdown?.length ? payment.priceBreakdown : payment.bookingFees ?? []
    if (test) {
      const { data, error } = await guestGuideStore().from('staging_checkout_attempts').select('attempt')
        .eq('reservation_number', String(reservation.id)).eq('guest_email', session.email).maybeSingle()
      if (error) throw error
      const attempt = data?.attempt as Attempt | undefined
      if (attempt?.quote) {
        property = attempt.quote.title
        items = attempt.quote.components.map(item => ({ title: item.title, amount: item.cents / 100 }))
      }
    }
    const bytes = await invoiceSummaryPdf({ number: String(reservation.id), property, guest: reservation.guestName || 'Guest',
      guestEmail: reservation.guestEmail || session.email, guestPhone: reservation.guestPhone,
      checkIn: reservation.arrivalDate ?? null, checkOut: reservation.departureDate ?? null,
      currency: payment.currency, total: payment.total, paid: payment.paid, balance: payment.balance, test, items,
      address: addressVisible ? listing?.address || listing?.publicAddress : null,
      guests: reservation.numberOfGuests, adults: reservation.adults, children: reservation.children,
      hostName: listing?.contactName, hostPhone: listing?.contactPhone, hostEmail: listing?.contactEmail,
      cancellationPolicy: reservation.cancellationPolicyDetails?.name || reservation.cancellationPolicy,
      charges: payment.charges, chargesAvailable: payment.chargesAvailable })
    const filename = String(reservation.id).replace(/[^a-zA-Z0-9_-]/g, '')
    return new NextResponse(Buffer.from(bytes), { headers: { ...noStoreHeaders(), 'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="RestNest-summary-${filename}.pdf"`, 'X-Content-Type-Options': 'nosniff' } })
  } catch {
    return NextResponse.json({ error: 'Your booking summary is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
