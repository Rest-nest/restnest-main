import { NextRequest, NextResponse } from 'next/server'
import { getAuthorizedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_GUIDES_ENABLED !== 'true') {
    return NextResponse.json({ error: 'The guest guide is not available yet.' }, { status: 404, headers: noStoreHeaders() })
  }

  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view your guide.' }, { status: 401, headers: noStoreHeaders() })

    const reservation = await getAuthorizedReservation(session.reservationId, session.email)
    if (!reservation?.listingMapId) return NextResponse.json({ error: 'Guide unavailable for this booking.' }, { status: 404, headers: noStoreHeaders() })

    const db = guestPortalStore()
    const { data: property, error: propertyError } = await db.from('properties')
      .select('id,title').eq('hostaway_listing_id', reservation.listingMapId).maybeSingle()
    if (propertyError) throw propertyError
    if (!property) return NextResponse.json({ error: 'Guide unavailable for this booking.' }, { status: 404, headers: noStoreHeaders() })

    const { data: guide, error: guideError } = await db.from('guest_property_guides')
      .select('area_id,address,check_in_instructions,check_out_instructions,house_rules,wifi_name,wifi_password,emergency_contact')
      .eq('property_id', property.id).maybeSingle()
    if (guideError) throw guideError
    if (!guide) return NextResponse.json({ error: 'Guide unavailable for this booking.' }, { status: 404, headers: noStoreHeaders() })

    let areaName: string | null = null
    let recommendations: Array<{ category: string; title: string; description: string; url: string | null }> = []
    if (guide.area_id) {
      const [areaResult, recommendationResult] = await Promise.all([
        db.from('guest_guide_areas').select('name').eq('id', guide.area_id).maybeSingle(),
        db.from('guest_guide_recommendations').select('category,title,description,url')
          .eq('area_id', guide.area_id).order('sort_order'),
      ])
      if (areaResult.error) throw areaResult.error
      if (recommendationResult.error) throw recommendationResult.error
      areaName = areaResult.data?.name ?? null
      recommendations = (recommendationResult.data ?? []).map(item => ({
        category: item.category,
        title: item.title,
        description: item.description,
        url: item.url && /^https?:\/\//i.test(item.url) ? item.url : null,
      }))
    }

    return NextResponse.json({
      guide: {
        propertyName: property.title,
        guestName: reservation.guestName ?? 'Guest',
        checkIn: reservation.arrivalDate ?? null,
        checkOut: reservation.departureDate ?? null,
        areaName,
        address: guide.address,
        checkInInstructions: guide.check_in_instructions,
        checkOutInstructions: guide.check_out_instructions,
        houseRules: guide.house_rules,
        wifiName: guide.wifi_name,
        wifiPassword: guide.wifi_password,
        emergencyContact: guide.emergency_contact,
        recommendations,
      },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest guide lookup failed')
    return NextResponse.json({ error: 'Guide temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
