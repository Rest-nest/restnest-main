import { NextRequest, NextResponse } from 'next/server'
import { inquiryCardCheckoutOrigin } from '@/lib/checkout/config'
import { CheckoutError } from '@/lib/checkout/domain'
import { getInquiryFinalizationStatus, prepareInquiryFinalization, submitInquiryFinalization } from '@/lib/guest-portal/inquiry-finalization'
import { allowAttempt, guestSession, noStoreHeaders, sameOrigin } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'

const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStoreHeaders() })
const reservationNumber = /^[1-9]\d{0,11}$/
const setupIntent = /^seti_[a-zA-Z0-9]{8,100}$/

export function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams
  const reservationId = query.get('reservation') ?? ''
  const params = new URLSearchParams()
  if (reservationNumber.test(reservationId)) {
    params.set('reservation', reservationId)
    params.set('view', 'offer')
    params.set('inquiry_card_return', '1')
    const intent = query.get('setup_intent') ?? ''
    if (query.get('redirect_status') === 'succeeded' && setupIntent.test(intent)) params.set('inquiry_setup', intent)
  }
  const location = params.size ? '/guest?' + params : '/guest'
  return new NextResponse(null, {
    status: 303, headers: { ...noStoreHeaders(), Location: location, 'Referrer-Policy': 'no-referrer' },
  })
}

export async function POST(request: NextRequest) {
  const origin = inquiryCardCheckoutOrigin()
  if (!sameOrigin(request)) return respond({ error: 'Invalid request origin.' }, 403)
  try {
    const session = await guestSession(request)
    if (!session) return respond({ error: 'Sign in to finalize your booking.' }, 401)
    const body = await request.json().catch(() => null)
    if (!reservationNumber.test(session.reservationId) || body?.reservationId !== session.reservationId
      || !['prepare', 'submit', 'status'].includes(body?.action)) return respond({ error: 'Select your booking offer again.' }, 400)
    const guest = { email: session.email.trim().toLowerCase(), reservationId: session.reservationId }
    if (body.action !== 'status' && (!origin || request.headers.get('origin') !== origin)) {
      return respond({ error: 'Card entry is temporarily unavailable.' }, 503)
    }
    const key = 'inquiry-finalization:' + guest.reservationId + ':' + body.action
    if (!(await allowAttempt(key, body.action === 'prepare' ? 10 : 30, '15 minutes'))) {
      return respond({ error: 'There have been several attempts. Please try again in a few minutes.' }, 429)
    }
    if (body.action === 'status') return respond(await getInquiryFinalizationStatus(guest))
    if (body.action === 'prepare') return respond(await prepareInquiryFinalization(guest))
    if (typeof body.setupIntentId !== 'string' || !setupIntent.test(body.setupIntentId)) {
      return respond({ error: 'Complete card verification first.' }, 400)
    }
    return respond(await submitInquiryFinalization(guest, body.setupIntentId))
  } catch (error) {
    if (error instanceof CheckoutError) return respond({ error: error.message }, error.status)
    console.error('Inquiry finalization request failed')
    return respond({ error: 'We could not check the booking right now. Please try again shortly.' }, 503)
  }
}
