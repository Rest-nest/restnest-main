import { NextRequest, NextResponse } from 'next/server'
import { GUEST_COOKIE, hashValue, noStoreHeaders, sameOrigin } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403, headers: noStoreHeaders() })
  const token = request.cookies.get(GUEST_COOKIE)?.value
  if (token) {
    const { error } = await guestPortalStore().from('guest_login_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('token_hash', hashValue(token))
    if (error) return NextResponse.json({ error: 'Could not sign out.' }, { status: 503, headers: noStoreHeaders() })
  }
  const response = NextResponse.json({ success: true }, { headers: noStoreHeaders() })
  response.cookies.delete(GUEST_COOKIE)
  return response
}
