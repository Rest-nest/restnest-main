import { NextRequest, NextResponse } from 'next/server'
import { getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { guestGuideStore } from '@/lib/guest-portal/store'
import { guestAccessPolicy } from '@/lib/guest-portal/policy'
import { bookingContentAvailableAt, bookingSensitiveContentIsAvailable } from '@/lib/guest-portal/content-window'
import { parseGuideSections } from '@/lib/guest-portal/guide-sections'

export const runtime = 'nodejs'

interface GuideRecord {
  area_id: string | null; address: string; check_in_instructions: string;
  check_out_instructions: string; house_rules: string; wifi_name: string;
  wifi_password: string; emergency_contact: string;
  home_name?: string; city?: string; area_label?: string; sleeps?: number | null;
  check_in_time?: string | null; check_out_time?: string | null;
  parking?: string; sections?: unknown;
}

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_GUIDES_ENABLED !== 'true') {
    return NextResponse.json({ error: 'The guest guide is not available yet.' }, { status: 404, headers: noStoreHeaders() })
  }

  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view your guide.' }, { status: 401, headers: noStoreHeaders() })

    const reservation = await getVerifiedReservation(session.reservationId, session.email)
    if (!reservation?.listingMapId) return NextResponse.json({ error: 'Guide unavailable for this booking.' }, { status: 404, headers: noStoreHeaders() })
    if (reservation.status === 'inquiry' || reservation.status === 'cancelled') {
      return NextResponse.json({ error: 'The guide is available after your booking is confirmed.' }, { status: 403, headers: noStoreHeaders() })
    }

    const policy = await guestAccessPolicy()
    if (policy.guide_hours != null) {
      const availableAt = await bookingContentAvailableAt(reservation, policy.guide_hours)
      if (!availableAt || Date.now() < availableAt.getTime()) {
        return NextResponse.json({ error: 'Your property guide will be available closer to arrival.', availableAt: availableAt?.toISOString() ?? null }, { status: 403, headers: noStoreHeaders() })
      }
    }
    const sensitiveContentVisible = await bookingSensitiveContentIsAvailable(
      reservation,
      policy.address_hours ?? 24,
    )

    const db = guestGuideStore()
    const { data: property, error: propertyError } = await db.from('properties')
      .select('id,title,featured_image_url').eq('hostaway_listing_id', reservation.listingMapId).maybeSingle()
    if (propertyError) throw propertyError
    if (!property) return NextResponse.json({ error: 'Guide unavailable for this booking.' }, { status: 404, headers: noStoreHeaders() })

    const extended = process.env.GUEST_PORTAL_HOME_DETAILS_ENABLED === 'true'
    const baseColumns = 'area_id,address,check_in_instructions,check_out_instructions,house_rules,wifi_name,wifi_password,emergency_contact'
    const guideColumns: string = extended ? `${baseColumns},home_name,city,area_label,sleeps,check_in_time,check_out_time,parking,sections` : baseColumns
    const { data: guide, error: guideError } = await db.from('guest_property_guides')
      .select(guideColumns)
      .eq('property_id', property.id).maybeSingle().returns<GuideRecord>()
    if (guideError) throw guideError
    if (!guide) return NextResponse.json({ error: 'Guide unavailable for this booking.' }, { status: 404, headers: noStoreHeaders() })
    const sections = extended ? parseGuideSections(guide.sections) : []
    if (!sections) throw new Error('Invalid guide sections')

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
        propertyName: extended && guide.home_name ? guide.home_name : property.title,
        heroImageUrl: property.featured_image_url && /^https:\/\//i.test(property.featured_image_url) ? property.featured_image_url : null,
        city: extended ? guide.city : null,
        area: extended ? guide.area_label : null,
        sleeps: extended ? guide.sleeps : null,
        checkInTime: extended ? guide.check_in_time : null,
        checkOutTime: extended ? guide.check_out_time : null,
        parking: extended && sensitiveContentVisible ? guide.parking : '',
        sections,
        guestName: reservation.guestName ?? 'Guest',
        checkIn: reservation.arrivalDate ?? null,
        checkOut: reservation.departureDate ?? null,
        areaName,
        address: sensitiveContentVisible ? guide.address : '',
        checkInInstructions: sensitiveContentVisible ? guide.check_in_instructions : '',
        checkOutInstructions: guide.check_out_instructions,
        houseRules: guide.house_rules,
        wifiName: sensitiveContentVisible ? guide.wifi_name : '',
        wifiPassword: sensitiveContentVisible ? guide.wifi_password : '',
        emergencyContact: guide.emergency_contact,
        recommendations,
      },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest guide lookup failed')
    return NextResponse.json({ error: 'Guide temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
