import type { GuestCharge, GuestReservation } from './hostaway'
import { guestChargeStatus, isCancelledGuestCharge } from './payment-activity'

export const confirmedInquiryStatuses = new Set(['new', 'modified'])

export function inquiryLocalDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

function calendarDate(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
}

export function inquiryDatesAreOpen(booking: GuestReservation, today: string) {
  const { arrivalDate, departureDate } = booking
  return Boolean(arrivalDate && departureDate && calendarDate(arrivalDate) && calendarDate(departureDate)
    && !Number(booking.isDatesUnspecified) && today <= arrivalDate && arrivalDate < departureDate)
}

export function supportsInquiryCardSave(booking: GuestReservation, charges: GuestCharge[], today: string) {
  const listingId = Number(booking.listingMapId)
  return booking.status === 'inquiry' && Number(booking.channelId) === 2000 && booking.currency === 'CAD'
    && Number.isSafeInteger(listingId) && listingId > 0
    && !/^(rn-et|rn-card|restnest)-[0-9a-f-]{36}$/i.test(booking.source ?? '')
    && inquiryDatesAreOpen(booking, today)
    && charges.every(charge => {
      const status = guestChargeStatus(charge.status ?? '')
      return String(charge.reservationId) === String(booking.id) && (charge.type === 'refund' || isCancelledGuestCharge(status)
        || ['paid', 'succeeded', 'successful', 'refunded'].includes(status) || charge.paymentProvider === 'offline')
    })
}
