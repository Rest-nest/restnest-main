import { NextRequest, NextResponse } from 'next/server'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { POINTS_PER_CAD, REDEEM_POINTS_PER_CAD, reconcileGuestRewards } from '@/lib/guest-portal/rewards'
import { eligibleAccommodationAmount, getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { randomUUID } from 'node:crypto'
import { maximumStayRedemptionPoints, validRedemptionPoints } from '@/lib/guest-portal/reward-policy'

export async function GET(request: NextRequest) {
  const headers = noStoreHeaders()
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view rewards.' }, { status: 401, headers })
    const db = guestPortalStore()
    const { data: account, error } = await db.from('guest_accounts').select('id').eq('email', session.email).maybeSingle()
    if (error) throw error
    if (!account) return NextResponse.json({ error: 'Your rewards account is not available yet.' }, { status: 404, headers })
    await reconcileGuestRewards(session.email, account.id)
    const [wallet, entries, redemptions] = await Promise.all([
      db.from('guest_reward_wallets').select('balance,reserved').eq('account_id', account.id).single(),
      db.from('guest_reward_entries').select('id,points,kind,description,created_at').eq('account_id', account.id).order('created_at', { ascending: false }).limit(50),
      db.from('guest_reward_redemptions').select('id,reservation_id,points,credit_cents,status,created_at').eq('account_id', account.id).order('created_at', { ascending: false }).limit(20),
    ])
    if (wallet.error || entries.error || redemptions.error) throw wallet.error || entries.error || redemptions.error
    const balance = Number(wallet.data.balance)
    const reserved = Number(wallet.data.reserved)
    if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('Invalid points balance')
    if (!Number.isSafeInteger(reserved) || reserved < 0) throw new Error('Invalid reserved points balance')
    return NextResponse.json({ balance, reserved, entries: entries.data, redemptions: redemptions.data, earnPointsPerCad: POINTS_PER_CAD, redeemPointsPerCad: REDEEM_POINTS_PER_CAD }, { headers })
  } catch {
    return NextResponse.json({ error: 'Rewards are temporarily unavailable. Please try again later.' }, { status: 503, headers })
  }
}

export async function POST(request: NextRequest) {
  const headers = noStoreHeaders()
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to redeem points.' }, { status: 401, headers })
    const body = await request.json()
    const points = Number(body.points)
    const requestId = typeof body.requestId === 'string' && /^[0-9a-f-]{36}$/i.test(body.requestId) ? body.requestId : randomUUID()
    if (!validRedemptionPoints(points)) {
      return NextResponse.json({ error: 'Redeem at least 100 points, in multiples of 100.' }, { status: 400, headers })
    }
    const db = guestPortalStore()
    const { data: account, error: accountError } = await db.from('guest_accounts').select('id').eq('email', session.email).maybeSingle()
    if (accountError) throw accountError
    if (!account) return NextResponse.json({ error: 'Your rewards account is unavailable.' }, { status: 404, headers })
    const { data: linked, error: linkError } = await db.from('guest_account_bookings').select('reservation_id')
      .eq('account_id', account.id).eq('reservation_id', session.reservationId).maybeSingle()
    if (linkError) throw linkError
    if (!linked) return NextResponse.json({ error: 'This booking is not linked to your account.' }, { status: 403, headers })
    const reservation = await getVerifiedReservation(session.reservationId, session.email, true)
    if (!reservation || reservation.status === 'cancelled' || reservation.status === 'inquiry') return NextResponse.json({ error: 'This booking is not eligible.' }, { status: 403, headers })
    const eligible = eligibleAccommodationAmount(reservation)
    if (eligible == null) return NextResponse.json({ error: 'Eligible accommodation cost is unavailable.' }, { status: 409, headers })
    const maxPoints = maximumStayRedemptionPoints(Math.round(eligible * 100))
    if (points > maxPoints) return NextResponse.json({ error: `This booking allows up to ${maxPoints.toLocaleString('en-CA')} points.` }, { status: 400, headers })
    const { data, error } = await db.rpc('request_guest_reward_redemption', {
      request_id: requestId,
      target_account: account.id,
      booking_id: session.reservationId,
      requested_points: points,
    })
    if (error) {
      const message = /already pending/i.test(error.message) ? 'A points request is already pending for this booking.'
        : /insufficient/i.test(error.message) ? 'You do not have enough available points.' : 'Points could not be reserved.'
      return NextResponse.json({ error: message }, { status: 409, headers })
    }
    return NextResponse.json({ success: true, requestId: data, creditCad: points / REDEEM_POINTS_PER_CAD }, { status: 201, headers })
  } catch {
    return NextResponse.json({ error: 'Points redemption is temporarily unavailable.' }, { status: 503, headers })
  }
}
