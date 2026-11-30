import { NextRequest, NextResponse } from 'next/server'
import { hash } from '@/lib/checkout/domain'
import { checkoutOrigin } from '@/lib/checkout/config'
import { findStagingStripeCustomer, stripeClient, stripeSettings } from '@/lib/checkout/stripe'
import { allowAttempt, guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

async function cards(request: NextRequest) {
  const headers = noStoreHeaders()
  const respond = (value: unknown, status = 200) => NextResponse.json(value, { status, headers })
  const origin = checkoutOrigin()
  const settings = stripeSettings()
  if (!origin || !settings || request.headers.get('host') !== new URL(origin).host) return respond({ error: 'Card management is unavailable.' }, 404)
  if (request.method === 'POST' && request.headers.get('origin') !== origin) return respond({ error: 'Invalid origin.' }, 403)
  try {
    const guest = await guestSession(request)
    if (!guest) return respond({ error: 'Sign in to manage cards.' }, 401)
    if (!await allowAttempt('saved-cards:' + guest.email, 40, '1 hour')) return respond({ error: 'Try again later.' }, 429)
    const stripe = stripeClient(settings)
    const customer = await findStagingStripeCustomer(stripe, guest.email, origin)
    if (request.method === 'GET') {
      if (!customer) return respond({ cards: [] })
      const result = await stripe.paymentMethods.list({ customer: customer.id, type: 'card', limit: 100 })
      return respond({ cards: result.data.map(item => ({ id: item.id, brand: item.card?.brand ?? 'Card', last4: item.card?.last4 ?? '' })) })
    }
    const customerId = customer?.id ?? (await stripe.customers.create({
      email: guest.email, metadata: { restnest_scope: origin },
    }, { idempotencyKey: 'restnest-cards:' + hash(origin + ':' + guest.email) })).id
    const setup = await stripe.checkout.sessions.create({
      payment_method_data: { allow_redisplay: 'always' },
      mode: 'setup', customer: customerId, currency: 'cad', allowed_payment_method_types: ['card'],
      success_url: origin + '/guest?view=payments', cancel_url: origin + '/guest?view=payments',
    })
    if (!setup.url) throw new Error('Missing setup URL')
    return respond({ url: setup.url })
  } catch {
    return respond({ error: 'Stripe Sandbox card management is temporarily unavailable.' }, 503)
  }
}

export { cards as GET, cards as POST }
