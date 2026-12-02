import { NextRequest, NextResponse } from 'next/server'
import { available } from '@/lib/checkout/http'
import { checkoutOrigin } from '@/lib/checkout/config'
import { hash, publicAttempt, type Attempt } from '@/lib/checkout/domain'
import { guestSession } from '@/lib/guest-portal/security'
import { validRedemptionPoints } from '@/lib/guest-portal/reward-policy'
import { checkoutRewardsShareDatabase } from '@/lib/checkout/config'
import { guestGuideStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const respond = (body: unknown, status = 200) => NextResponse.json(body, {
    status, headers: { 'Cache-Control': 'no-store' },
  })
  if (!available(request)) return respond({ error: 'Checkout is unavailable.' }, 404)
  if (request.headers.get('origin') !== checkoutOrigin()) return respond({ error: 'Invalid origin.' }, 403)
  const owner = request.cookies.get('restnest_mock_checkout')?.value
  if (!owner || !/^[a-f0-9]{64}$/.test(owner)) return respond({ error: 'Initialize checkout first.' }, 401)
  const body = await request.text()
  if (body.length > 1024) return respond({ error: 'Invalid request.' }, 400)
  let input: { id?: unknown; points?: unknown; quoteRevision?: unknown }
  try { input = JSON.parse(body) ?? {} } catch { return respond({ error: 'Invalid request.' }, 400) }
  const { id, points = 0, quoteRevision = null } = input
  if (quoteRevision !== null && (typeof quoteRevision !== 'string' || !/^[a-f0-9-]{36}$/.test(quoteRevision))) {
    return respond({ error: 'Invalid quote revision.' }, 400)
  }
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return respond({ error: 'Checkout not found.' }, 404)

  try {
    if (typeof points !== 'number' || (points !== 0 && !validRedemptionPoints(points))) {
      return respond({ error: 'Enter points in multiples of 100.' }, 400)
    }
    if (points && !checkoutRewardsShareDatabase()) return respond({ error: 'Checkout credits are unavailable.' }, 503)
    const session = points ? await guestSession(request) : null
    if (points && !session) return respond({ error: 'Sign in to use points.' }, 401)
    const { data, error } = await guestGuideStore().rpc('start_staging_etransfer_for_quote', {
      expected_revision: quoteRevision,
      target_id: id, checkout_owner: hash(owner), verified_email: session?.email ?? null, reward_points: points,
    })
    if (error?.code === 'P0002') return respond({ error: 'Checkout not found.' }, 404)
    if (error?.code === '22023' || error?.code === '42501') return respond({ error: error.message }, 409)
    if (error?.message === 'Insufficient points') return respond({ error: 'You do not have enough available points.' }, 409)
    if (error || !data) throw error || new Error('Missing e-transfer data')
    return respond(publicAttempt(data as Attempt))
  } catch {
    return respond({ error: 'E-transfer is temporarily unavailable.' }, 503)
  }
}
