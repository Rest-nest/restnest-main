import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { sendGuestCode } from '@/lib/guest-portal/email'
import { findGuestReservation } from '@/lib/guest-portal/hostaway'
import { allowAttempt, clientIp, codeHash, CODE_LIFETIME_SECONDS, newCode, noStoreHeaders, sameOrigin } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

const bookingMismatchMessage = 'We could not verify these booking details. Check the email and Hostaway reservation number and try again.'

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403, headers: noStoreHeaders() })

  let email: string
  let reservationNumber: string
  try {
    const body = await request.json()
    email = String(body.email ?? '').trim().toLowerCase()
    reservationNumber = String(body.reservationNumber ?? '').trim()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400, headers: noStoreHeaders() })
  }
  if (reservationNumber && !/^[a-zA-Z0-9-]{1,64}$/.test(reservationNumber)) {
    return NextResponse.json({ error: 'Enter a valid reservation number.' }, { status: 400, headers: noStoreHeaders() })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400, headers: noStoreHeaders() })
  }

  const emailProvider = process.env.GUEST_PORTAL_EMAIL_PROVIDER ?? 'mailgun'
  const emailConfigured = emailProvider === 'resend'
    ? Boolean(process.env.RESEND_API_KEY)
    : emailProvider === 'mailgun' && Boolean(process.env.MAILGUN_API_KEY && process.env.MAILGUN_DOMAIN)
  if (!emailConfigured || !process.env.GUEST_PORTAL_FROM_EMAIL
    || !process.env.GUEST_PORTAL_OTP_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY
    || (process.env.GUEST_PORTAL_STAGING_BOOKINGS !== 'true' && (!process.env.HOSTAWAY_CLIENT_ID || !process.env.HOSTAWAY_CLIENT_SECRET))) {
    return NextResponse.json({ error: 'Verification is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }

  try {
    const [ipAllowed, pairAllowed] = await Promise.all([
      allowAttempt(`request-ip:${clientIp(request)}`, 30, '1 hour'),
      allowAttempt(`request-email:${email}`, 5, '15 minutes'),
    ])
    if (!ipAllowed || !pairAllowed) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, { status: 429, headers: noStoreHeaders() })
    }

    const challengeId = randomUUID()
    const db = guestPortalStore()
    let lookupNumber = reservationNumber
    let linkedAccountNumber = ''
    if (!lookupNumber) {
      const { data: account, error: accountError } = await db.from('guest_accounts').select('id').eq('email', email).maybeSingle()
      if (accountError) throw accountError
      if (account) {
        const { data: links, error: linkError } = await db.from('guest_account_bookings')
          .select('reservation_id').eq('account_id', account.id).order('verified_at', { ascending: false }).limit(1)
        if (linkError) throw linkError
        linkedAccountNumber = links?.[0]?.reservation_id ?? ''
        lookupNumber = linkedAccountNumber
      }
    }
    const reservation = linkedAccountNumber ? null : lookupNumber ? await findGuestReservation(email, lookupNumber) : null
    if (!reservation && !linkedAccountNumber) {
      return NextResponse.json({ error: bookingMismatchMessage }, { status: 404, headers: noStoreHeaders() })
    }

    const code = newCode()
    const { error } = await guestPortalStore().from('guest_login_challenges').insert({
      id: challengeId,
      email,
      reservation_id: reservation ? String(reservation.id) : linkedAccountNumber,
      code_hash: codeHash(challengeId, code),
      expires_at: new Date(Date.now() + CODE_LIFETIME_SECONDS * 1000).toISOString(),
    })
    if (error) throw error
    try {
      await sendGuestCode(email, code)
    } catch {
      await guestPortalStore().from('guest_login_challenges').delete().eq('id', challengeId)
      throw new Error('Guest verification email could not be delivered')
    }

    return NextResponse.json({ message: 'A verification code has been sent to your email.', challengeId }, { status: 202, headers: noStoreHeaders() })
  } catch {
    console.error('Guest verification request failed')
    return NextResponse.json({ error: 'Verification is temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
