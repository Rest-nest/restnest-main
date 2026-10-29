import { NextRequest } from 'next/server'
import { createStripePaymentIntent } from '@/lib/checkout/stripe-http'

export const runtime = 'nodejs'
export async function POST(request: NextRequest) { return createStripePaymentIntent(request) }
