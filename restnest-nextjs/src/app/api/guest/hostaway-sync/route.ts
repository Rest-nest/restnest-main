import { timingSafeEqual } from 'node:crypto'
import { after, NextRequest, NextResponse } from 'next/server'
import { getHostawayReservations } from '@/lib/guest-portal/hostaway'
import { isHostawayTransfer, syncHostawayCrmBooking } from '@/lib/guest-portal/hostaway-crm'
import { noStoreHeaders } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { reconcileTransferCredit } from '@/lib/checkout/hostaway-transfer-rewards'
import { retryGuestBookingInvitations } from '@/lib/guest-portal/booking-invitations'
import { inquiryGuestLink, inquiryInvitations } from '@/lib/guest-portal/inquiry-invitations'
import { guestInvitationsEnabled, sendInquiryEmail } from '@/lib/guest-portal/email'
import { createHash } from 'node:crypto'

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
    const confirmations = new Map<string, string>()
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
        if (!etransfer && ['new', 'modified'].includes(booking.status ?? '') && booking.guestEmail) {
          confirmations.set(String(booking.id), booking.guestEmail.trim().toLowerCase())
        }
        if (etransfer && Number.isSafeInteger(Number(booking.id))) {
          try { await reconcileTransferCredit(Number(booking.id)) }
          catch { creditFailures++ }
        }
      }
      if (!result.nextCursor) break
      cursor = result.nextCursor
    }
    if (confirmations.size && guestInvitationsEnabled()) after(async () => {
      try {
        const { data, error } = await inquiryInvitations().select('reservation_id,guest_email').is('confirmation_sent_at', null)
        if (error) throw error
        for (const { reservation_id: id, guest_email: email } of data ?? []) {
          const number = String(id)
          if (confirmations.get(number) !== email) continue
          try {
            const recipient = createHash('sha256').update(email).digest('hex')
            await sendInquiryEmail(email, number, inquiryGuestLink(number), `inquiry-confirmation/${number}/${recipient}`, true)
            const { error: updateError } = await inquiryInvitations().update({ confirmation_sent_at: new Date().toISOString() })
              .eq('reservation_id', id).eq('guest_email', email)
            if (updateError) throw updateError
          } catch { console.error('Guest inquiry confirmation email is pending', number) }
        }
      } catch { console.error('Guest inquiry confirmations could not be read') }
    })
    return NextResponse.json({ synced, skipped, creditFailures }, { headers, status: creditFailures ? 503 : 200 })
  } catch {
    return NextResponse.json({ error: 'Hostaway CRM synchronization failed.' }, { status: 503, headers })
  }
}
