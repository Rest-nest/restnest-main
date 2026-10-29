import { NextRequest } from 'next/server'
import { refreshStripePayment } from '@/lib/checkout/stripe-http'

export const runtime = 'nodejs'
export async function GET(request: NextRequest) { return refreshStripePayment(request) }
