import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { sendGuestCode } from '@/lib/guest-portal/email'
import { findGuestReservation } from '@/lib/guest-portal/hostaway'
import { allowAttempt, clientIp, codeHash, CODE_LIFETIME_SECONDS, newCode, noStoreHeaders, sameOrigin } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

const genericMessage = 'If these details match an eligible booking, a verification code has been sent.'

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403, headers: noStoreHeaders() })

  let email: string
  let reservationNumber: string
  try {
    const body = await request.json()
    email = String(body.email ?? '').trim().toLowerCase()
    reservationNumber = String(body.reservationNumber ?? '').trim().toLowerCase()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400, headers: noStoreHeaders() })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
    || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(reservationNumber)) {
    return NextResponse.json({ error: 'Enter a valid email and reservation number.' }, { status: 400, headers: noStoreHeaders() })
  }

  if (!process.env.MAILGUN_API_KEY || !process.env.MAILGUN_DOMAIN || !process.env.GUEST_PORTAL_FROM_EMAIL
    || !process.env.GUEST_PORTAL_OTP_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY
    || !process.env.HOSTAWAY_CLIENT_ID || !process.env.HOSTAWAY_CLIENT_SECRET) {
    return NextResponse.json({ error: 'Verification is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }

  try {
    const [ipAllowed, pairAllowed] = await Promise.all([
      allowAttempt(`request-ip:${clientIp(request)}`, 30, '1 hour'),
      allowAttempt(`request-pair:${email}:${reservationNumber}`, 5, '15 minutes'),
    ])
    if (!ipAllowed || !pairAllowed) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, { status: 429, headers: noStoreHeaders() })
    }

    const challengeId = randomUUID()
    const reservation = await findGuestReservation(email, reservationNumber)
    if (reservation) {
      const code = newCode()
      const { error } = await guestPortalStore().from('guest_login_challenges').insert({
        id: challengeId,
        email,
        reservation_id: String(reservation.id),
        code_hash: codeHash(challengeId, code),
        expires_at: new Date(Date.now() + CODE_LIFETIME_SECONDS * 1000).toISOString(),
      })
      if (error) throw error
      try {
        await sendGuestCode(email, code)
      } catch {
        await guestPortalStore().from('guest_login_challenges').delete().eq('id', challengeId)
        // Keep the response indistinguishable from an unknown reservation.
        console.error('Guest verification email could not be delivered')
      }
    }

    return NextResponse.json({ message: genericMessage, challengeId }, { status: 202, headers: noStoreHeaders() })
  } catch {
    console.error('Guest verification request failed')
    return NextResponse.json({ error: 'Verification is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
