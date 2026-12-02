import { NextRequest, NextResponse } from 'next/server'
import { available } from '@/lib/checkout/http'
export async function GET(request: NextRequest) {
  return NextResponse.json({ staging: available(request) }, { headers: { 'Cache-Control': 'no-store' } })
}
