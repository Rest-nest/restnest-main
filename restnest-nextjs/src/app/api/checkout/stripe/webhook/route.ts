import { NextRequest } from 'next/server'
import { handleStripeWebhook } from '@/lib/checkout/stripe-http'

export const runtime = 'nodejs'
export async function POST(request: NextRequest) { return handleStripeWebhook(request) }
