import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { directStripe, loadDirectPayment, reconcileDirectCard, reconcileDirectRefund } from '@/lib/checkout/direct-card'

export const runtime = 'nodejs'
export const maxDuration = 90

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_DIRECT_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  if (!secret?.startsWith('whsec_') || !signature) return NextResponse.json({ error: 'Webhook unavailable.' }, { status: 400 })
  const stripe = directStripe()
  let event: Stripe.Event
  try { event = stripe.webhooks.constructEvent(await request.text(), signature, secret) }
  catch { return NextResponse.json({ error: 'Invalid Stripe event.' }, { status: 400 }) }
  if (!event.livemode) return NextResponse.json({ received: true })
  try {
    if (event.type === 'payment_intent.succeeded' || event.type === 'payment_intent.canceled') {
      const intent = event.data.object
      const id = intent.metadata.restnest_direct_payment
      if (id && /^[a-f0-9-]{36}$/.test(id)) {
        const payment = await loadDirectPayment(id)
        if (!payment) throw new Error('Payment record missing')
        const result = await reconcileDirectCard(payment, intent)
        if (event.type === 'payment_intent.succeeded' && result.phase !== 'complete') throw new Error('Payment reconciliation pending')
      }
    } else if (event.type === 'refund.created' || event.type === 'refund.updated') {
      if (!await reconcileDirectRefund(event.data.object)) throw new Error('Refund reconciliation pending')
    }
    return NextResponse.json({ received: true })
  } catch {
    console.error('RestNest Stripe event requires reconciliation', event.id)
    return NextResponse.json({ error: 'Reconciliation pending.' }, { status: 503 })
  }
}
