import type { GuestCharge, GuestReservation } from './hostaway'
import { guestChargeStatus, isCancelledGuestCharge, isScheduledGuestCharge } from './payment-activity'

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

export function inquiryPaymentTerms(booking: GuestReservation, charges: GuestCharge[], today: string) {
  const totalCents = Math.round((booking.totalPrice ?? 0) * 100)
  if (booking.currency !== 'CAD' || !Number.isSafeInteger(totalCents) || totalCents <= 0
    || !inquiryDatesAreOpen(booking, today) || !Number.isSafeInteger(Number(booking.listingMapId)) || Number(booking.listingMapId) <= 0
    || (booking.remainingBalance != null && Math.round(booking.remainingBalance * 100) !== totalCents)) return null

  const scheduled = charges.filter(charge => !isCancelledGuestCharge(charge.status ?? ''))
  if (!scheduled.length) return null
  const ids = new Set<number>()
  const installments: { id: number; amountCents: number; date: string; title: string }[] = []
  for (const charge of scheduled) {
    const status = charge.status ?? ''
    const date = charge.scheduledDate?.slice(0, 10)
    const amountCents = Math.round((charge.amount ?? 0) * 100)
    if (String(charge.reservationId) !== String(booking.id) || charge.type !== 'charge'
      || charge.currency !== booking.currency || charge.paymentProvider !== 'stripe' || charge.paymentMethod !== 'credit_card_online'
      || (!isScheduledGuestCharge(status) && !['due', 'unpaid'].includes(guestChargeStatus(status)))
      || !date || !calendarDate(date) || date < today
      || !Number.isSafeInteger(charge.id) || charge.id <= 0 || ids.has(charge.id)
      || !Number.isSafeInteger(amountCents) || amountCents <= 0) return null
    ids.add(charge.id)
    installments.push({ id: charge.id, amountCents, date, title: charge.title?.trim() || 'Booking payment' })
  }
  if (installments.reduce((sum, item) => sum + item.amountCents, 0) !== totalCents) return null
  installments.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  const dueTodayCents = installments.filter(item => item.date === today).reduce((sum, item) => sum + item.amountCents, 0)
  return { totalCents, dueTodayCents, installments }
}

export type InquiryPaymentTerms = NonNullable<ReturnType<typeof inquiryPaymentTerms>>
