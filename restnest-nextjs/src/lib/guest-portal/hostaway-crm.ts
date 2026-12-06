import 'server-only'
import { hostawayCrmStatus } from '@/lib/checkout/financials'
import type { GuestReservation } from './hostaway'
import type { guestPortalStore } from './store'

type Store = ReturnType<typeof guestPortalStore>

const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null
const finance = (booking: GuestReservation, name: string) => {
  const field = Array.isArray(booking.financeField) ? booking.financeField.find(item => item?.name === name) : undefined
  return amount(field?.total ?? field?.value)
}

export function isHostawayTransfer(booking: GuestReservation) {
  return Number(booking.channelId) === 2000 && typeof booking.source === 'string' && /^rn-et-[0-9a-f-]{36}$/.test(booking.source)
}

export async function syncHostawayCrmBooking(db: Store, booking: GuestReservation, propertyId: string,
  { insertOnly = false, etransfer = isHostawayTransfer(booking) } = {}) {
  const email = booking.guestEmail?.trim().toLowerCase()
  if (!email || !booking.arrivalDate || !booking.departureDate) return false

  const findGuest = () => db.from('guests').select('id').eq('email', email).maybeSingle()
  const { data: existing, error: lookupError } = await findGuest()
  if (lookupError) throw lookupError
  let guestId = existing?.id
  if (!guestId) {
    const { data: inserted, error } = await db.from('guests').upsert({
      first_name: booking.guestFirstName?.trim() || booking.guestName?.trim().split(/\s+/)[0] || 'Guest',
      last_name: booking.guestLastName?.trim() || booking.guestName?.trim().split(/\s+/).slice(1).join(' ') || 'Guest',
      email, phone: booking.guestPhone ?? null, source: 'hostaway', booked: true,
    }, { onConflict: 'email', ignoreDuplicates: true }).select('id').maybeSingle()
    if (error) throw error
    guestId = inserted?.id
  }
  if (!guestId || existing) {
    const { data, error } = await db.from('guests').update({ booked: true }).eq('email', email).select('id').single()
    if (error) throw error
    guestId = data.id
  }

  const departurePassed = /^\d{4}-\d{2}-\d{2}$/.test(booking.departureDate)
    && booking.departureDate < new Date().toISOString().slice(0, 10)
  const { cancelled, paymentStatus, status } = hostawayCrmStatus(booking, departurePassed)
  const { error } = await db.from('bookings').upsert({
    hostaway_reservation_id: booking.id, hostaway_status: booking.status ?? null, managed_by_hostaway: true,
    guest_id: guestId, property_id: propertyId,
    check_in_date: booking.arrivalDate, check_out_date: booking.departureDate,
    guests_adults: booking.adults ?? booking.numberOfGuests ?? 1, guests_children: booking.children ?? 0,
    base_price: finance(booking, 'baseRate'), cleaning_fee: finance(booking, 'cleaningFee'),
    total_price: amount(booking.totalPrice), currency: booking.currency || 'CAD', payment_status: paymentStatus,
    status, confirmation_code: `HA-${booking.id}`, platform: booking.channelName || 'hostaway', is_cancelled: cancelled,
    ...(etransfer ? { payment_method: 'etransfer' } : {}),
  }, { onConflict: 'hostaway_reservation_id', ignoreDuplicates: insertOnly })
  if (error) throw error
  return true
}
