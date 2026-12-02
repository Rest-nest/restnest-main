import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getHostawayReservations, type GuestReservation } from '@/lib/guest-portal/hostaway'
import { noStoreHeaders } from '@/lib/guest-portal/security'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { hostawayCrmStatus } from '@/lib/checkout/financials'
import { reconcileTransferCredit } from '@/lib/checkout/hostaway-transfer-rewards'

export const runtime = 'nodejs'

function authorized(request: NextRequest): boolean {
  const configured = process.env.GUEST_HOSTAWAY_SYNC_SECRET
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  return Boolean(configured && configured.length >= 32 && supplied.length === configured.length
    && timingSafeEqual(Buffer.from(supplied), Buffer.from(configured)))
}

const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null
const finance = (booking: GuestReservation, name: string) => {
  const field = booking.financeField?.find(item => item.name === name)
  return amount(field?.total ?? field?.value)
}
const dateHasPassed = (value: string | null | undefined) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value < new Date().toISOString().slice(0, 10))

export async function POST(request: NextRequest) {
  const headers = noStoreHeaders()
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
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
        const email = booking.guestEmail?.trim().toLowerCase()
        const propertyId = booking.listingMapId ? propertyIds.get(booking.listingMapId) : null
        if (!email || !propertyId || !booking.arrivalDate || !booking.departureDate) { skipped++; continue }
        const firstName = booking.guestFirstName?.trim() || booking.guestName?.trim().split(/\s+/)[0] || 'Guest'
        const lastName = booking.guestLastName?.trim() || booking.guestName?.trim().split(/\s+/).slice(1).join(' ') || 'Guest'
        const { data: existingGuest, error: guestLookupError } = await db.from('guests').select('id').eq('email', email).maybeSingle()
        if (guestLookupError) throw guestLookupError
        let guestId = existingGuest?.id
        if (!guestId) {
          const { data: inserted, error } = await db.from('guests').insert({ first_name: firstName, last_name: lastName, email, phone: booking.guestPhone ?? null, source: 'hostaway', booked: true }).select('id').single()
          if (error) throw error
          guestId = inserted.id
        } else {
          const { error } = await db.from('guests').update({ booked: true }).eq('id', guestId)
          if (error) throw error
        }
        const { cancelled, paymentStatus, status } = hostawayCrmStatus(booking, dateHasPassed(booking.departureDate))
        const isRestNestTransfer = booking.channelId === 2000 && typeof booking.source === 'string'
          && /^rn-et-[0-9a-f-]{36}$/.test(booking.source)
        const { error: bookingError } = await db.from('bookings').upsert({
          hostaway_reservation_id: booking.id, managed_by_hostaway: true, guest_id: guestId, property_id: propertyId,
          check_in_date: booking.arrivalDate, check_out_date: booking.departureDate,
          guests_adults: booking.adults ?? booking.numberOfGuests ?? 1, guests_children: booking.children ?? 0,
          base_price: finance(booking, 'baseRate'), cleaning_fee: finance(booking, 'cleaningFee'),
          total_price: amount(booking.totalPrice), currency: booking.currency || 'CAD', payment_status: paymentStatus,
          status, confirmation_code: `HA-${booking.id}`, platform: booking.channelName || 'hostaway', is_cancelled: cancelled,
          ...(isRestNestTransfer ? { payment_method: 'etransfer' } : {}),
        }, { onConflict: 'hostaway_reservation_id' })
        if (bookingError) throw bookingError
        synced++
        if (isRestNestTransfer && Number.isSafeInteger(Number(booking.id))) {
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
