import { NextRequest, NextResponse } from 'next/server'
import { getGuestBookingHistory, getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { allowAttempt, clientIp, codeHash, GUEST_COOKIE, newToken, noStoreHeaders, sameOrigin, SESSION_LIFETIME_SECONDS, hashValue } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403, headers: noStoreHeaders() })
  let challengeId: string
  let code: string
  try {
    const body = await request.json()
    challengeId = String(body.challengeId ?? '')
    code = String(body.code ?? '')
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400, headers: noStoreHeaders() })
  }
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'Invalid or expired code.' }, { status: 400, headers: noStoreHeaders() })
  }

  try {
    if (!await allowAttempt(`verify-ip:${clientIp(request)}`, 60, '1 hour')) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, { status: 429, headers: noStoreHeaders() })
    }

    const { data, error } = await guestPortalStore().rpc('consume_guest_login_challenge', {
      challenge_id: challengeId,
      submitted_hash: codeHash(challengeId, code),
    })
    if (error) throw error
    const verified = data?.[0] as { verified_email: string; verified_reservation_id: string } | undefined
    if (!verified) return NextResponse.json({ error: 'Invalid or expired code.' }, { status: 400, headers: noStoreHeaders() })

    // A booking may have been cancelled or reassigned after the code was sent.
    const db = guestPortalStore()
    const reservation = await getVerifiedReservation(verified.verified_reservation_id, verified.verified_email)
    if (!reservation) {
      const { data: account, error: accountError } = await db.from('guest_accounts').select('id').eq('email', verified.verified_email).maybeSingle()
      if (accountError) throw accountError
      if (!account) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
      const { data: link, error: linkError } = await db.from('guest_account_bookings').select('reservation_id').eq('account_id', account.id)
        .eq('reservation_id', verified.verified_reservation_id).maybeSingle()
      if (linkError) throw linkError
      if (!link) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    }

    // The reservation number is required only to establish ownership the first time.
    // After email verification, attach every booking owned by that Hostaway email so
    // the account can switch stays without asking for each reservation number again.
    let cursor: string | undefined
    let linkedVerifiedBooking = false
    for (let page = 0; page < 5; page++) {
      const history = await getGuestBookingHistory(verified.verified_email, cursor)
      for (const booking of history.bookings) {
        const { error: accountError } = await guestPortalStore().rpc('link_verified_guest_booking', {
          guest_email: verified.verified_email,
          booking_id: String(booking.id),
        })
        if (accountError) throw accountError
        if (String(booking.id) === String(reservation?.id)) linkedVerifiedBooking = true
      }
      if (!history.nextCursor) break
      cursor = history.nextCursor
    }
    if (reservation && !linkedVerifiedBooking) {
      const { error: accountError } = await guestPortalStore().rpc('link_verified_guest_booking', {
        guest_email: verified.verified_email,
        booking_id: String(reservation.id),
      })
      if (accountError) throw accountError
    }

    const token = newToken()
    const { error: sessionError } = await guestPortalStore().from('guest_login_sessions').insert({
      token_hash: hashValue(token),
      email: verified.verified_email,
      reservation_id: verified.verified_reservation_id,
      expires_at: new Date(Date.now() + SESSION_LIFETIME_SECONDS * 1000).toISOString(),
    })
    if (sessionError) throw sessionError
    const response = NextResponse.json({ success: true }, { headers: noStoreHeaders() })
    response.cookies.set(GUEST_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: SESSION_LIFETIME_SECONDS,
    })
    return response
  } catch {
    console.error('Guest verification failed')
    return NextResponse.json({ error: 'Verification is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
