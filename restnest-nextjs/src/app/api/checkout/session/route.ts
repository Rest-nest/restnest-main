import { NextRequest } from 'next/server'
import { bootstrapCheckout } from '@/lib/checkout/http'
export const runtime = 'nodejs'
export async function POST(request: NextRequest) { return bootstrapCheckout(request) }
