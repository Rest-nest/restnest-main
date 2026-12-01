import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { available } from './http'
import { checkoutOrigin } from './config'
import { CheckoutError, freshQuote, hash, owned, publicAttempt, type Attempt } from './domain'
import { dueNowCents } from './payment-schedule'
import { StagingCheckoutProjection } from './staging-projection'
import { applyPaymentIntent, findStagingStripeCustomer, requireStripeSettings, stripeClient } from './stripe'
import { guestSession } from '@/lib/guest-portal/security'

const cookieName = 'restnest_mock_checkout'
const responseHeaders = { 'Cache-Control': 'no-store', Pragma: 'no-cache' }

function sessionOwner(request: NextRequest) {
  if (!available(request)) throw new CheckoutError('Checkout is not available.', 404)
  if (request.method === 'POST' && request.headers.get('origin') !== checkoutOrigin()) throw new CheckoutError('Invalid request origin.', 403)
  const session = request.cookies.get(cookieName)?.value
  if (!session || !/^[a-f0-9]{64}$/.test(session)) throw new CheckoutError('Initialize a checkout session first.', 401)
  return hash(session)
}

async function requestBody(request: NextRequest) {
  const text = await request.text()
  if (text.length > 8192) throw new CheckoutError('Request too large.', 413)
  try {
    const body = JSON.parse(text) as Record<string, unknown>
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error()
    return body
  } catch { throw new CheckoutError('Invalid request.') }
}

function validId(value: unknown) {
  const id = String(value ?? '')
  if (!/^[a-f0-9]{64}$/.test(id)) throw new CheckoutError('Checkout not found.', 404)
  return id
}

function jsonError(error: unknown) {
  return NextResponse.json({ error: error instanceof CheckoutError ? error.message : 'Stripe test payment is temporarily unavailable.' },
    { status: error instanceof CheckoutError ? error.status : 503, headers: responseHeaders })
}

export async function createStripePaymentIntent(request: NextRequest) {
  try {
    const owner = sessionOwner(request)
    const body = await requestBody(request)
    const id = validId(body.id)
    const projection = new StagingCheckoutProjection()
    const attempt = owned(await projection.load(id, owner) ?? undefined, owner)
    freshQuote(attempt)
    if (attempt.paymentProvider === 'etransfer' || !['ready', 'requires_action', 'pending'].includes(attempt.state)) throw new CheckoutError('This checkout cannot accept another payment.', 409)
    const settings = requireStripeSettings()
    const stripe = stripeClient(settings)
    const guest = await guestSession(request)
    const ownsGuestAccount = guest?.email === attempt.guest.email
    let intent: Stripe.PaymentIntent
    if (attempt.stripePaymentIntentId) {
      intent = await stripe.paymentIntents.retrieve(attempt.stripePaymentIntentId)
    } else {
      const customer = ownsGuestAccount ? await findStagingStripeCustomer(stripe, attempt.guest.email, checkoutOrigin()!) : null
      intent = await stripe.paymentIntents.create({
        customer: customer?.id,
        amount: dueNowCents(attempt.quote),
        currency: attempt.quote.currency.toLowerCase(),
        automatic_payment_methods: { enabled: true },
        description: `RestNest staging checkout ${attempt.mockReservationId}`,
        receipt_email: attempt.guest.email,
        metadata: {
          restnest_attempt_id: attempt.id,
          restnest_reservation: attempt.mockReservationId ?? '',
          restnest_environment: 'staging',
        },
      }, { idempotencyKey: `restnest-staging-${attempt.id}` })
      attempt.paymentProvider = 'stripe_test'
      attempt.stripePaymentIntentId = intent.id
    }
    applyPaymentIntent(attempt, intent)
    await projection.save(attempt)
    if (intent.customer && !ownsGuestAccount) throw new CheckoutError('Sign in with the booking email to use saved cards.', 403)
    const customerSession = typeof intent.customer === 'string' ? await stripe.customerSessions.create({
      customer: intent.customer,
      components: { payment_element: { enabled: true, features: { payment_method_redisplay: 'enabled', payment_method_redisplay_limit: 10 } } },
    }) : null
    return NextResponse.json({
      clientSecret: intent.client_secret, publishableKey: settings.publishableKey,
      customerSessionClientSecret: customerSession?.client_secret, attempt: publicAttempt(attempt),
    }, { headers: responseHeaders })
  } catch (error) { return jsonError(error) }
}

export async function refreshStripePayment(request: NextRequest) {
  try {
    const owner = sessionOwner(request)
    const id = validId(request.nextUrl.searchParams.get('id'))
    const projection = new StagingCheckoutProjection()
    const attempt = owned(await projection.load(id, owner) ?? undefined, owner)
    if (!attempt.stripePaymentIntentId) throw new CheckoutError('Stripe payment has not started.', 409)
    const intent = await stripeClient().paymentIntents.retrieve(attempt.stripePaymentIntentId)
    applyPaymentIntent(attempt, intent)
    await projection.save(attempt)
    return NextResponse.json(publicAttempt(attempt), { headers: responseHeaders })
  } catch (error) { return jsonError(error) }
}

export async function handleStripeWebhook(request: NextRequest) {
  try {
    const settings = requireStripeSettings()
    const signature = request.headers.get('stripe-signature')
    if (!signature) throw new CheckoutError('Missing Stripe signature.', 400)
    const stripe = stripeClient(settings)
    const event = stripe.webhooks.constructEvent(await request.text(), signature, settings.webhookSecret)
    if (event.livemode) throw new CheckoutError('Live Stripe events are not accepted by staging.', 403)
    if (!['payment_intent.succeeded', 'payment_intent.payment_failed', 'payment_intent.processing', 'payment_intent.canceled'].includes(event.type)) {
      return NextResponse.json({ received: true }, { headers: responseHeaders })
    }
    const intent = event.data.object as Stripe.PaymentIntent
    const id = validId(intent.metadata.restnest_attempt_id)
    const projection = new StagingCheckoutProjection()
    const attempt = await projection.loadById(id)
    if (!attempt) throw new CheckoutError('Checkout not found.', 404)
    if (attempt.stripeLastEventId === event.id) return NextResponse.json({ received: true }, { headers: responseHeaders })
    applyPaymentIntent(attempt, intent)
    attempt.stripeLastEventId = event.id
    await projection.save(attempt)
    return NextResponse.json({ received: true }, { headers: responseHeaders })
  } catch (error) { return jsonError(error) }
}
