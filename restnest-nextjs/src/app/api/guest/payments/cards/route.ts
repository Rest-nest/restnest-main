import { NextRequest, NextResponse } from 'next/server'
import { hash } from '@/lib/checkout/domain'
import Stripe from 'stripe'
import { checkoutOrigin, hostawayCardSetupOrigin } from '@/lib/checkout/config'
import { findLiveCheckoutCustomer, findStagingStripeCustomer, stripeClient, stripeSettings } from '@/lib/checkout/stripe'
import { allowAttempt, guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

async function cards(request: NextRequest) {
  const headers = noStoreHeaders()
  const respond = (value: unknown, status = 200) => NextResponse.json(value, { status, headers })
  const liveOrigin = hostawayCardSetupOrigin()
  const staging = stripeSettings()
  const origin = liveOrigin ?? (staging ? checkoutOrigin() : null)
  if (!origin || request.headers.get('host') !== new URL(origin).host) return respond({ error: 'Card management is unavailable.' }, 404)
  const live = liveOrigin !== null
  if (request.method !== 'GET' && request.headers.get('origin') !== origin) return respond({ error: 'Invalid origin.' }, 403)
  try {
    const guest = await guestSession(request)
    if (!guest) return respond({ error: 'Sign in to manage cards.' }, 401)
    if (!await allowAttempt('saved-cards:' + guest.email, 40, '1 hour')) return respond({ error: 'Try again later.' }, 429)
    const stripe = live ? new Stripe(process.env.STRIPE_SECRET_KEY!) : stripeClient(staging!)
    const customer = live ? await findLiveCheckoutCustomer(stripe, guest.email, origin)
      : await findStagingStripeCustomer(stripe, guest.email, origin)
    if (request.method === 'GET') {
      if (!customer) return respond({ cards: [], live })
      const result = await stripe.paymentMethods.list({ customer: customer.id, type: 'card', limit: 100 })
      return respond({ live, cards: result.data.flatMap(({ id, card, allow_redisplay }) => card && (!live || allow_redisplay === 'always') ? [{
        id, brand: card.brand, last4: card.last4, expiryMonth: card.exp_month, expiryYear: card.exp_year,
      }] : []) })
    }
    if (request.method === 'DELETE') {
      const body = await request.json().catch(() => null)
      const cardId = body?.cardId
      if (typeof cardId !== 'string' || !/^pm_[a-zA-Z0-9]{1,128}$/.test(cardId)) return respond({ error: 'Invalid card.' }, 400)
      if (!customer) return respond({ error: 'This saved card could not be found.' }, 404)

      try {
        const card = await stripe.customers.retrievePaymentMethod(customer.id, cardId)
        if (card.type !== 'card' || card.customer !== customer.id || card.livemode !== live
          || (live && card.allow_redisplay !== 'always')) {
          return respond({ error: 'This saved card could not be found.' }, 404)
        }
        if (live) await stripe.paymentMethods.update(card.id, { allow_redisplay: 'limited' })
        else await stripe.paymentMethods.detach(card.id)
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 404) {
          return respond({ error: 'This saved card could not be found.' }, 404)
        }
        throw error
      }
      return respond({ removed: true })
    }
    const scope = live ? `live:${origin}` : origin
    const customerId = customer?.id ?? (await stripe.customers.create({
      email: guest.email, metadata: { restnest_scope: scope },
    }, { idempotencyKey: 'restnest-cards:' + hash(scope + ':' + guest.email) })).id
    const setup = await stripe.checkout.sessions.create({
      payment_method_data: { allow_redisplay: 'always' },
      mode: 'setup', customer: customerId, currency: 'cad', allowed_payment_method_types: ['card'],
      success_url: origin + '/guest?view=payments', cancel_url: origin + '/guest?view=payments',
    })
    if (!setup.url) throw new Error('Missing setup URL')
    return respond({ url: setup.url })
  } catch {
    return respond({ error: 'Saved card management is temporarily unavailable.' }, 503)
  }
}

export { cards as GET, cards as POST, cards as DELETE }
