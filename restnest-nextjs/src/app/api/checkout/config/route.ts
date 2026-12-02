import { NextRequest, NextResponse } from 'next/server'
import { available } from '@/lib/checkout/http'
import { hostawayCardSetupOrigin } from '@/lib/checkout/config'

export async function GET(request: NextRequest) {
  const origin = hostawayCardSetupOrigin()
  const hostaway = origin !== null && request.headers.get('host') === new URL(origin).host
  return NextResponse.json({ staging: available(request), hostaway }, { headers: { 'Cache-Control': 'no-store' } })
}
