import { timingSafeEqual } from 'node:crypto'
import { after, NextRequest, NextResponse } from 'next/server'
import { getHostawayReservations } from '@/lib/guest-portal/hostaway'
import { isHostawayTransfer, syncHostawayCrmBooking } from '@/lib/guest-portal/hostaway-crm'
import { noStoreHeaders } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { reconcileTransferCredit } from '@/lib/checkout/hostaway-transfer-rewards'
import { retryGuestBookingInvitations } from '@/lib/guest-portal/booking-invitations'

export const runtime = 'nodejs'

function authorized(request: NextRequest): boolean {
  const configured = process.env.GUEST_HOSTAWAY_SYNC_SECRET
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  return Boolean(configured && configured.length >= 32 && supplied.length === configured.length
    && timingSafeEqual(Buffer.from(supplied), Buffer.from(configured)))
}

export async function POST(request: NextRequest) {
  const headers = noStoreHeaders()
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  after(async () => {
    try { await retryGuestBookingInvitations() }
    catch { console.error('Guest invitation queue could not be read') }
  })
  try {
    const db = guestPortalStore()
    const { data: properties, error: propertyError } = await db.from('properties').select('id,hostaway_listing_id').not('hostaway_listing_id', 'is', null)
    if (propertyError) throw propertyError
    const propertyIds = new Map((properties ?? []).map(item => [Number(item.hostaway_listing_id), item.id]))
    let cursor: string | undefined
    let synced = 0
    let skipped = 0
    let creditFailures = 0
    for (let page = 0; page < 20; page++) {
      const result = await getHostawayReservations(cursor)
      for (const booking of result.bookings) {
        const propertyId = propertyIds.get(Number(booking.listingMapId))
        const etransfer = isHostawayTransfer(booking)
        if (!propertyId || !await syncHostawayCrmBooking(db, booking, propertyId, { etransfer })) {
          skipped++
          continue
        }
        synced++
        if (etransfer && Number.isSafeInteger(Number(booking.id))) {
          try { await reconcileTransferCredit(Number(booking.id)) }
          catch { creditFailures++ }
        }
      }
      if (!result.nextCursor) break
      cursor = result.nextCursor
    }
    return NextResponse.json({ synced, skipped, creditFailures }, { headers, status: creditFailures ? 503 : 200 })
  } catch {
    return NextResponse.json({ error: 'Hostaway CRM synchronization failed.' }, { status: 503, headers })
  }
}
