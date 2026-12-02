import 'server-only'
import Stripe from 'stripe'
import { checkoutMode } from './config'
import { CheckoutError, type Attempt } from './domain'
import { dueNowCents } from './payment-schedule'

type StripeSettings = {
  publishableKey: string
  secretKey: string
  webhookSecret: string
}

export function stripeSettings(env: NodeJS.ProcessEnv = process.env): StripeSettings | null {
  const publishableKey = env.STRIPE_PUBLISHABLE_KEY ?? ''
  const secretKey = env.STRIPE_SECRET_KEY ?? ''
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET ?? ''
  if (checkoutMode(env) !== 'staging' || env.CHECKOUT_STRIPE_TEST_ENABLED !== 'true'
    || !publishableKey.startsWith('pk_test_') || !secretKey.startsWith('sk_test_')
    || !webhookSecret.startsWith('whsec_')) return null
  return { publishableKey, secretKey, webhookSecret }
}

export function requireStripeSettings() {
  const settings = stripeSettings()
  if (!settings) throw new CheckoutError('Stripe test payments are not configured.', 503)
  return settings
}

export function stripeClient(settings = requireStripeSettings()) {
  return new Stripe(settings.secretKey)
}

export async function findStagingStripeCustomer(stripe: Stripe, email: string, origin: string) {
  const customers = stripe.customers.list({ email, limit: 100 })
  for await (const customer of customers) {
    if (customer.metadata.restnest_scope === origin) return customer
  }
  return null
}

export async function findLiveCheckoutCustomer(stripe: Stripe, email: string, origin: string) {
  for await (const customer of stripe.customers.list({ email, limit: 100 })) {
    if (customer.livemode && customer.metadata.restnest_scope === `live:${origin}`) return customer
  }
  return null
}

export function applyPaymentIntent(attempt: Attempt, intent: Stripe.PaymentIntent) {
  if (intent.id !== attempt.stripePaymentIntentId || intent.amount !== dueNowCents(attempt.quote)
    || intent.currency.toUpperCase() !== attempt.quote.currency) {
    throw new CheckoutError('Stripe payment does not match this checkout.', 409)
  }
  attempt.paymentProvider = 'stripe_test'
  attempt.stripePaymentStatus = intent.status
  if (intent.status === 'succeeded') {
    if (intent.amount_received !== dueNowCents(attempt.quote)) throw new CheckoutError('Stripe received an unexpected amount.', 409)
    attempt.state = 'paid'
    attempt.message = undefined
  } else if (intent.status === 'processing') {
    if (attempt.state !== 'paid') attempt.state = 'pending'
    attempt.message = 'Your test payment is processing. This page will update when Stripe confirms it.'
  } else if (intent.status === 'requires_action') {
    if (attempt.state !== 'paid') attempt.state = 'requires_action'
    attempt.message = 'Complete the additional card verification to finish this test payment.'
  } else if (intent.status === 'requires_payment_method') {
    if (attempt.state !== 'paid') attempt.state = 'ready'
    attempt.message = intent.last_payment_error ? 'The test payment was not accepted. Try another Stripe test card.' : undefined
  } else if (intent.status === 'canceled') {
    if (attempt.state !== 'paid') attempt.state = 'failed'
    attempt.message = 'This Stripe test payment was canceled.'
  }
  return attempt
}
