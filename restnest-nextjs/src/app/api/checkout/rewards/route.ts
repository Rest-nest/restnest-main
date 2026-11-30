import { NextRequest, NextResponse } from 'next/server'
import { available } from '@/lib/checkout/http'
import { checkoutRewardsShareDatabase } from '@/lib/checkout/config'
import { hash } from '@/lib/checkout/domain'
import { StagingCheckoutProjection } from '@/lib/checkout/staging-projection'
import { maximumStayRedemptionPoints } from '@/lib/guest-portal/reward-policy'
import { guestSession } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'

export async function GET(request: NextRequest) {
  const respond = (body: unknown, status = 200) => NextResponse.json(body, {
    status, headers: { 'Cache-Control': 'no-store' },
  })
  if (!available(request) || !checkoutRewardsShareDatabase()) return respond({ error: 'Checkout rewards are unavailable.' }, 404)
  const owner = request.cookies.get('restnest_mock_checkout')?.value
  const id = request.nextUrl.searchParams.get('id')
  if (!owner || !/^[a-f0-9]{64}$/.test(owner) || !id || !/^[a-f0-9]{64}$/.test(id)) return respond({ error: 'Checkout not found.' }, 404)

  try {
    const attempt = await new StagingCheckoutProjection().load(id, hash(owner))
    if (!attempt || attempt.state !== 'quoted') return respond({ error: 'Checkout not found.' }, 404)
    const session = await guestSession(request)
    if (!session) return respond({ status: 'sign_in' })
    if (session.email !== attempt.guest.email) return respond({ status: 'different_email' })

    const db = guestPortalStore()
    const account = await db.from('guest_accounts').select('id').eq('email', session.email).maybeSingle()
    if (account.error) throw account.error
    if (!account.data) return respond({ status: 'available', balance: 0, maxPoints: 0 })
    const wallet = await db.from('guest_reward_wallets').select('balance').eq('account_id', account.data.id).maybeSingle()
    if (wallet.error) throw wallet.error
    const balance = Number(wallet.data?.balance ?? 0)
    if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('Invalid balance')
    const eligibleCents = attempt.quote.components
      .filter(component => component.kind === 'accommodation' || component.kind === 'discount')
      .reduce((sum, component) => sum + component.cents, 0)
    const maxPoints = Math.min(
      maximumStayRedemptionPoints(eligibleCents),
      Math.floor(balance / 100) * 100,
      Math.floor((attempt.quote.totalCents - 1) / 100) * 100,
    )
    return respond({ status: 'available', balance, maxPoints: Math.max(0, maxPoints) })
  } catch {
    return respond({ error: 'Rewards are temporarily unavailable.' }, 503)
  }
}
