import { NextRequest, NextResponse } from 'next/server'
import { getListingGuestGuide, getVerifiedReservation, type HostawayListingGuide } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { guestGuideStore } from '@/lib/guest-portal/store'
import { guestAccessPolicy } from '@/lib/guest-portal/policy'
import { bookingContentAvailableAt, bookingSensitiveContentIsAvailable } from '@/lib/guest-portal/content-window'
import { parseGuideSections, type GuideSection } from '@/lib/guest-portal/guide-sections'
import { guestGuideCopy } from '@/lib/guest-portal/guide-copy'
import { GUEST_PROPERTY_TIME_ZONE } from '@/lib/guest-portal/access-window'

export const runtime = 'nodejs'

interface GuideRecord {
  area_id: string | null; address: string; check_in_instructions: string;
  check_out_instructions: string; house_rules: string; wifi_name: string;
  wifi_password: string; emergency_contact: string;
  home_name?: string; city?: string; area_label?: string; sleeps?: number | null;
  check_in_time?: string | null; check_out_time?: string | null;
  parking?: string; sections?: unknown;
}

const firstText = (...values: Array<string | null | undefined>) => values.map(guestGuideCopy).find(Boolean) ?? ''
const areaKey = (value: string | null | undefined) => value?.trim().toLocaleLowerCase('en-CA').replace(/[^a-z0-9]+/g, ' ').trim() ?? ''
const displayHour = (hour: number | null, fallback?: string | null) => hour == null
  ? fallback?.slice(0, 5) ?? null
  : `${String(hour).padStart(2, '0')}:00`

function hostawaySections(listing: HostawayListingGuide, sensitive: boolean) {
  const candidates = [
    { id: 'hostaway-overview', title: 'About your stay', instructions: listing.description },
    { id: 'hostaway-house-rules', title: 'House rules', instructions: listing.houseRules },
    ...(sensitive ? [
      { id: 'hostaway-arrival', title: 'Access & arrival', instructions: listing.accessInstructions },
      { id: 'hostaway-house-manual', title: 'House manual', instructions: listing.houseManual },
      { id: 'hostaway-checkout', title: 'Checkout & cleaning', instructions: listing.cleaningInstruction },
    ] : []),
  ]
  return candidates.filter((section): section is { id: string; title: string; instructions: string } => Boolean(section.instructions))
}

function mergedSections(listing: HostawayListingGuide, adminSections: GuideSection[], sensitive: boolean) {
  const result: GuideSection[] = hostawaySections(listing, sensitive)
  const titles = new Set(result.map(section => section.title.trim().toLowerCase()))
  for (const section of adminSections) {
    if (section.kind === 'arrival' && !sensitive) continue
    if (section.kind === 'arrival' || section.kind === 'departure') { result.push(section); continue }
    const title = section.title.trim().toLowerCase()
    if (!titles.has(title)) { result.push(section); titles.add(title) }
  }
  return result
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

    // Reuse one listing snapshot within this request, including the release-window checks.
    // Never cache guest content or access decisions across requests.
    const db = guestGuideStore()
    const [policy, propertyResult, listing] = await Promise.all([
      guestAccessPolicy(),
      db.from('properties').select('id,title,city,max_guests,featured_image_url').eq('hostaway_listing_id', reservation.listingMapId).maybeSingle(),
      getListingGuestGuide(reservation.listingMapId),
    ])
    if (policy.guide_hours != null) {
      const availableAt = await bookingContentAvailableAt(reservation, policy.guide_hours, listing)
      if (!availableAt || Date.now() < availableAt.getTime()) {
        return NextResponse.json({ error: 'Your property guide will be available closer to arrival.', availableAt: availableAt?.toISOString() ?? null }, { status: 403, headers: noStoreHeaders() })
      }
    }
    const [sensitiveContentVisible, addressAvailableAt] = await Promise.all([
      bookingSensitiveContentIsAvailable(reservation, policy.address_hours ?? 24, new Date(), listing),
      bookingContentAvailableAt(reservation, policy.address_hours ?? 24, listing),
    ])
    const { data: property, error: propertyError } = propertyResult
    if (propertyError) throw propertyError
    if (!property) return NextResponse.json({ error: 'Guide unavailable for this booking.' }, { status: 404, headers: noStoreHeaders() })

    const extended = process.env.GUEST_PORTAL_HOME_DETAILS_ENABLED === 'true'
    const baseColumns = 'area_id,address,check_in_instructions,check_out_instructions,house_rules,wifi_name,wifi_password,emergency_contact'
    const guideColumns: string = extended ? `${baseColumns},home_name,city,area_label,sleeps,check_in_time,check_out_time,parking,sections` : baseColumns
    const { data: guide, error: guideError } = await db.from('guest_property_guides')
      .select(guideColumns)
      .eq('property_id', property.id).maybeSingle().returns<GuideRecord>()
    if (guideError) throw guideError
    const adminSections = extended ? parseGuideSections(guide?.sections ?? []) : []
    if (!adminSections) throw new Error('Invalid guide sections')
    const sections = mergedSections(listing, adminSections, sensitiveContentVisible).map(section => ({
      ...section,
      instructions: guestGuideCopy(section.instructions),
      steps: section.steps?.map(guestGuideCopy).filter(Boolean),
    })).filter(section => section.instructions || section.steps?.length || section.imageUrl || section.videoUrl)

    let areaName: string | null = null
    let recommendations: Array<{ category: string; title: string; description: string; url: string | null; imageUrl?: string; imageAlt?: string }> = []
    let areaId = guide?.area_id ?? null
    if (!areaId) {
      const city = firstText(listing.city, extended ? guide?.city : null, property.city)
      if (city) {
        const { data: areas, error: areasError } = await db.from('guest_guide_areas').select('id,name')
        if (areasError) throw areasError
        areaId = areas?.find(area => areaKey(area.name) === areaKey(city))?.id ?? null
      }
    }
    if (areaId) {
      const [areaResult, recommendationResult] = await Promise.all([
        db.from('guest_guide_areas').select('name').eq('id', areaId).maybeSingle(),
        db.from('guest_guide_recommendations').select('category,title,description,url,image_url,image_alt')
          .eq('area_id', areaId).order('sort_order'),
      ])
      if (areaResult.error) throw areaResult.error
      if (recommendationResult.error) throw recommendationResult.error
      areaName = areaResult.data?.name ?? null
      recommendations = (recommendationResult.data ?? []).map(item => ({
        category: item.category,
        title: item.title,
        description: item.description,
        url: item.url && /^https?:\/\//i.test(item.url) ? item.url : null,
        imageUrl: item.image_url && /^https:\/\//i.test(item.image_url) ? item.image_url : undefined,
        imageAlt: item.image_alt || item.title,
      }))
    }

    return NextResponse.json({
      guide: {
        timeZone: GUEST_PROPERTY_TIME_ZONE,
        addressReleaseHours: policy.address_hours ?? 24,
        addressAvailableAt: addressAvailableAt?.toISOString() ?? null,
        doorReleaseHours: policy.door_hours,
        propertyName: firstText(listing.name, extended ? guide?.home_name : null, property.title),
        heroImageUrl: property.featured_image_url && /^https:\/\//i.test(property.featured_image_url) ? property.featured_image_url : null,
        city: firstText(listing.city, extended ? guide?.city : null, property.city),
        area: extended ? guide?.area_label ?? null : null,
        sleeps: listing.personCapacity ?? (extended ? guide?.sleeps : null) ?? property.max_guests,
        checkInTime: displayHour(listing.checkInTimeStart, extended ? guide?.check_in_time : null),
        checkOutTime: displayHour(listing.checkOutTime, extended ? guide?.check_out_time : null),
        parking: extended && sensitiveContentVisible ? guide?.parking ?? '' : '',
        sections,
        guestName: reservation.guestName ?? 'Guest',
        checkIn: reservation.arrivalDate ?? null,
        checkOut: reservation.departureDate ?? null,
        areaName,
        address: sensitiveContentVisible ? firstText(listing.address, listing.publicAddress, guide?.address) : '',
        checkInInstructions: sensitiveContentVisible ? firstText(listing.accessInstructions, guide?.check_in_instructions) : '',
        checkOutInstructions: firstText(listing.cleaningInstruction, guide?.check_out_instructions),
        houseRules: firstText(listing.houseRules, guide?.house_rules),
        wifiName: sensitiveContentVisible ? firstText(listing.wifiUsername, guide?.wifi_name) : '',
        wifiPassword: sensitiveContentVisible ? firstText(listing.wifiPassword, guide?.wifi_password) : '',
        emergencyContact: guide?.emergency_contact ?? '',
        recommendations,
      },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest guide lookup failed')
    return NextResponse.json({ error: 'Guide temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
