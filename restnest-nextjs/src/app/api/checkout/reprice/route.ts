import type { NextRequest } from 'next/server'
import { checkoutHandler } from '@/lib/checkout/http'

export const runtime = 'nodejs'

export function POST(request: NextRequest) {
  return checkoutHandler(request, 'reprice')
}
