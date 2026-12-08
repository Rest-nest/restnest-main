import { NextRequest, NextResponse } from 'next/server'
import { allowAttempt, guestSession, noStoreHeaders, sameOrigin } from '@/lib/guest-portal/security'
import { getVerifiedReservation, stayIsCurrent } from '@/lib/guest-portal/hostaway'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { eligibleOffers } from '@/lib/guest-portal/services'
import { parseGuestRequest } from '@/lib/guest-portal/request-validation'

const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStoreHeaders() })

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_SUPPORT_ENABLED !== 'true') return respond({ error: 'Support requests are not available yet.' }, 404)
  try {
    const session = await guestSession(request)
    if (!session) return respond({ error: 'Sign in to view requests.' }, 401)
    const booking = await getVerifiedReservation(session.reservationId, session.email)
    if (!booking) return respond({ error: 'This booking is no longer available.' }, 403)
    const { data, error } = await guestPortalStore().from('guest_support_requests')
      .select('id,topic,message,status,reply,created_at').eq('reservation_id', session.reservationId)
      .eq('guest_email', session.email).order('created_at', { ascending: false }).limit(50)
    if (error) throw error
    return respond({ requests: data ?? [] })
  } catch { return respond({ error: 'Requests are temporarily unavailable.' }, 503) }
}

export async function POST(request: NextRequest) {
  if (process.env.GUEST_PORTAL_SUPPORT_ENABLED !== 'true') return respond({ error: 'Support requests are not available yet.' }, 404)
  if (!sameOrigin(request)) return respond({ error: 'Invalid request origin.' }, 403)
  try {
    const session = await guestSession(request)
    if (!session) return respond({ error: 'Sign in to send a request.' }, 401)
    const booking = await getVerifiedReservation(session.reservationId, session.email)
    if (!booking) return respond({ error: 'This booking is no longer available.' }, 403)
    if (Number(request.headers.get('content-length')) > 12000) return respond({ error: 'Request is too large.' }, 413)
    let body
    try {
      const text = await request.text()
      if (text.length > 12000) return respond({ error: 'Request is too large.' }, 413)
      body = parseGuestRequest(JSON.parse(text))
    } catch { return respond({ error: 'Invalid request.' }, 400) }
    if (!body) return respond({ error: 'Choose a topic and enter 10–2,000 characters.' }, 400)
    const { id, topic, offerId, message } = body
    if (offerId != null) {
      if (process.env.GUEST_PORTAL_SERVICES_ENABLED !== 'true' || topic !== 'Concierge request') return respond({ error: 'Service unavailable.' }, 400)
      if (booking.status === 'inquiry' || !await stayIsCurrent(booking)) return respond({ error: 'Services are available for confirmed stays before checkout.' }, 403)
      const offers = await eligibleOffers(booking.listingMapId)
      if (!offers.some(offer => offer.id === offerId)) return respond({ error: 'Service unavailable for this stay.' }, 400)
    }
    const db = guestPortalStore()
    const { data: existing, error: lookupError } = await db.from('guest_support_requests').select('id').eq('id', id).eq('guest_email', session.email).eq('reservation_id', session.reservationId).maybeSingle()
    if (lookupError) throw lookupError
    if (existing) return respond({ id: existing.id })
    if (!await allowAttempt(`support:${session.email}:${session.reservationId}`, 10, '1 hour')) return respond({ error: 'Too many requests. Please try again later.' }, 429)
    const { error } = await db.from('guest_support_requests').insert({ id, topic, message, offer_id: offerId ?? null, guest_email: session.email, reservation_id: session.reservationId })
    if (error) throw error
    return respond({ id }, 201)
  } catch { return respond({ error: 'Your request could not be saved. Please try again.' }, 503) }
}
