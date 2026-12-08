import { NextRequest, NextResponse } from 'next/server'
import { getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { createServerClient } from '@/lib/supabase-server'
import { confirmedInquiryStatuses } from '@/lib/guest-portal/inquiry-payment-terms'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view your stay.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getVerifiedReservation(session.reservationId, session.email)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })

    // Return a strict allowlist. Hostaway responses can contain door codes,
    // guest contact details and payment credentials that must never leak here.
    let listingName: string | null = null
    let listingImageUrl: string | null = null
    if (reservation.listingMapId) {
      const { data } = await createServerClient().from('properties')
        .select('title,featured_image_url')
        .eq('hostaway_listing_id', reservation.listingMapId)
        .maybeSingle()
      listingName = data?.title ?? null
      listingImageUrl = data?.featured_image_url && /^https:\/\//i.test(data.featured_image_url) ? data.featured_image_url : null
    }
    return NextResponse.json({
      reservation: {
        number: String(reservation.id),
        confirmationCode: confirmedInquiryStatuses.has(reservation.status ?? '') ? reservation.confirmationCode?.trim() || null : null,
        guestName: reservation.guestName ?? 'Guest',
        listingName: listingName ?? 'Your RestNest stay',
        listingImageUrl,
        checkIn: reservation.arrivalDate ?? null,
        checkOut: reservation.departureDate ?? null,
        guests: reservation.numberOfGuests ?? null,
        status: reservation.status,
        accessExpiresAt: session.expiresAt,
      },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest stay lookup failed')
    return NextResponse.json({ error: 'Stay details are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
