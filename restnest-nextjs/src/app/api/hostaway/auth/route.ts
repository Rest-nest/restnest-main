import { NextResponse } from 'next/server'

// Public callers must never receive a Hostaway API access token.
export async function POST() {
  return NextResponse.json({ error: 'This endpoint is no longer available.' }, { status: 410 })
}
