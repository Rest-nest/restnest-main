import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { noStoreHeaders } from '@/lib/guest-portal/security'
import { reconcileGuestRewards } from '@/lib/guest-portal/rewards'
import { guestPortalStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'

function validSecret(request: NextRequest): boolean {
  const configured = process.env.GUEST_REWARDS_SYNC_SECRET
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!configured || configured.length < 32 || Buffer.byteLength(supplied) !== Buffer.byteLength(configured)) return false
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(configured))
}

export async function POST(request: NextRequest) {
  const headers = noStoreHeaders()
  if (!validSecret(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  try {
    const db = guestPortalStore()
    const cursor = request.nextUrl.searchParams.get('cursor')
    if (cursor && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor)) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400, headers })
    }
    const pageSize = 10
    let query = db.from('guest_accounts').select('id,email').order('id').limit(pageSize + 1)
    if (cursor) query = query.gt('id', cursor)
    const { data: accounts, error } = await query
    if (error) throw error
    let synced = 0
    const failures: string[] = []
    const batch = (accounts ?? []).slice(0, pageSize)
    for (const account of batch) {
      try {
        await reconcileGuestRewards(account.email, account.id)
        synced++
      } catch {
        failures.push(account.id)
      }
    }
    const nextCursor = accounts && accounts.length > pageSize ? batch[batch.length - 1].id : null
    return NextResponse.json({ synced, failed: failures.length, failedAccountIds: failures, nextCursor }, { status: failures.length ? 207 : 200, headers })
  } catch {
    return NextResponse.json({ error: 'Rewards synchronization failed.' }, { status: 503, headers })
  }
}
