import { NextRequest, NextResponse } from 'next/server'
import { directCardCheckoutOrigin } from '@/lib/checkout/config'
import { captureDirectCard, directBalanceContext, directCardStatus, ownedDirectPayment, prepareDirectBalance } from '@/lib/checkout/direct-card'
import { CheckoutError } from '@/lib/checkout/domain'
import { allowAttempt, guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'
export const maxDuration = 90

export async function POST(request: NextRequest) {
  const headers = noStoreHeaders()
  try {
    const origin = directCardCheckoutOrigin()
    if (!origin || process.env.GUEST_PORTAL_PAYMENTS_ENABLED !== 'true') throw new CheckoutError('Online balance payment is unavailable.', 404)
    if (request.headers.get('origin') !== origin || request.headers.get('host') !== new URL(origin).host) {
      throw new CheckoutError('Invalid request origin.', 403)
    }
    const session = await guestSession(request)
    if (!session || !/^[1-9]\d{0,11}$/.test(String(session.reservationId))) throw new CheckoutError('Sign in to your reservation first.', 401)
    const reservationId = Number(session.reservationId)
    if (!await allowAttempt(`direct-balance:${reservationId}`, 20, '15 minutes')) {
      throw new CheckoutError('Too many payment requests. Please try again later.', 429)
    }
    const raw = await request.text()
    if (raw.length > 1024) throw new CheckoutError('Request too large.', 413)
    let body: Record<string, unknown>
    try { body = JSON.parse(raw) } catch { throw new CheckoutError('Invalid payment request.') }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CheckoutError('Invalid payment request.')
    if (body.action === 'setup') return NextResponse.json(await prepareDirectBalance(reservationId, session.email, body.amountCents, origin), { headers })
    if (body.action !== 'capture' && body.action !== 'status') throw new CheckoutError('Invalid payment request.')
    if (body.action === 'status' && body.attemptId === undefined) {
      const { pending } = await directBalanceContext(reservationId, session.email)
      return NextResponse.json(pending ? await directCardStatus(pending) : { state: 'refresh' }, { headers })
    }
    const payment = await ownedDirectPayment(body)
    if (payment.details || payment.reservation_id !== reservationId || payment.email !== session.email) {
      throw new CheckoutError('Payment not found.', 404)
    }
    return NextResponse.json(body.action === 'capture' ? await captureDirectCard(payment) : await directCardStatus(payment), { headers })
  } catch (error) {
    if (!(error instanceof CheckoutError)) console.error('RestNest balance payment requires reconciliation')
    return NextResponse.json({ error: error instanceof CheckoutError ? error.message : 'Check payment status before trying again.' },
      { status: error instanceof CheckoutError ? error.status : 503, headers })
  }
}
