import 'server-only'
import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { checkoutOrigin } from './config.ts'
import { CheckoutError, hash } from './domain.ts'
import { CheckoutService } from './service.ts'
import { MockCheckoutStore } from './store.ts'
import { checkoutProperty } from './property.ts'
import { StagingCheckoutProjection } from './staging-projection'
import { hostawayQuote } from './hostaway'

const cookie = 'restnest_mock_checkout'
const headers = { 'Cache-Control': 'no-store', Pragma: 'no-cache' }
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 86400 }

export function available(request: NextRequest) {
  const origin = checkoutOrigin()
  return Boolean(origin && request.headers.get('host') === new URL(origin).host)
}

/** Browsers serialize first bootstrap across tabs with Web Locks before issuing quotes. */
export async function bootstrapCheckout(request: NextRequest) {
  if (!available(request)) return NextResponse.json({ error: 'Checkout is not available.' }, { status: 404, headers })
  if (request.headers.get('origin') !== checkoutOrigin()) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403, headers })
  const existing = request.cookies.get(cookie)?.value
  const session = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString('hex')
  const response = NextResponse.json({ initialized: true }, { headers })
  response.cookies.set(cookie, session, cookieOptions)
  return response
}

/** Hostaway is read only here; the only external mutation is Stripe test mode after explicit payment. */
export async function checkoutHandler(request: NextRequest, action: 'quote' | 'setup' | 'confirm' | 'status') {
  const session = request.cookies.get(cookie)?.value
  try {
    if (!available(request)) throw new CheckoutError('Checkout is not available.', 404)
    if (request.method === 'POST' && request.headers.get('origin') !== checkoutOrigin()) throw new CheckoutError('Invalid request origin.', 403)
    if (!session || !/^[a-f0-9]{64}$/.test(session)) {
      throw new CheckoutError('Initialize a checkout session first.', 401)
    }
    let body: Record<string, unknown> = {}
    if (request.method === 'POST') {
      const text = await request.text()
      if (text.length > 8192) throw new CheckoutError('Request too large.', 413)
      try { body = JSON.parse(text) as Record<string, unknown> } catch { throw new CheckoutError('Invalid request.') }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CheckoutError('Invalid request.')
    }
    const service = new CheckoutService(new MockCheckoutStore(), checkoutProperty, Date.now, new StagingCheckoutProjection(), hostawayQuote)
    const result = action === 'quote' ? await service.quote(hash(session), body)
      : await service.update(hash(session), String(action === 'status' ? request.nextUrl.searchParams.get('id') ?? '' : body.id ?? ''), action, body)
    const response = NextResponse.json(result, { headers })
    response.cookies.set(cookie, session, cookieOptions)
    return response
  } catch (error) {
    return NextResponse.json({ error: error instanceof CheckoutError ? error.message : 'Checkout temporarily unavailable.' },
      { status: error instanceof CheckoutError ? error.status : 503, headers })
  }
}
