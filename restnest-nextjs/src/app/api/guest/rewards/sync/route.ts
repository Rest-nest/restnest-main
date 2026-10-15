import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { noStoreHeaders } from '@/lib/guest-portal/security'
import { reconcileGuestRewards } from '@/lib/guest-portal/rewards'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

function validSecret(request: NextRequest): boolean {
  const configured = process.env.GUEST_REWARDS_SYNC_SECRET
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!configured || configured.length < 32 || supplied.length !== configured.length) return false
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(configured))
}

export async function POST(request: NextRequest) {
  const headers = noStoreHeaders()
  if (!validSecret(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  try {
    const db = guestPortalStore()
    const { data: accounts, error } = await db.from('guest_accounts').select('id,email').order('created_at').limit(500)
    if (error) throw error
    let synced = 0
    const failures: string[] = []
    for (const account of accounts ?? []) {
      try {
        await reconcileGuestRewards(account.email, account.id)
        synced++
      } catch {
        failures.push(account.id)
      }
    }
    return NextResponse.json({ synced, failed: failures.length, failedAccountIds: failures }, { status: failures.length ? 207 : 200, headers })
  } catch {
    return NextResponse.json({ error: 'Rewards synchronization failed.' }, { status: 503, headers })
  }
}
