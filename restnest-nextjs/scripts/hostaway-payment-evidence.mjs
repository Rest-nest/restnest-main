import { BALANCE_LEAD_DAYS, dueNowCents } from '../src/lib/checkout/payment-schedule.ts'

function dateOnly(value) {
  const day = typeof value === 'string' ? value.slice(0, 10) : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const timestamp = Date.parse(day)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === day ? timestamp : null
}

function cents(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(\.\d+)?$/.test(value))) return null
  const amount = Math.round(Number(value) * 100)
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null
}

// Check historical evidence only. A match does not certify 3DS, template assignment, or future behavior.
export function checkPaymentEvidence(reservation, charges, listingId) {
  const bookingDay = dateOnly(reservation?.reservationDate)
  const arrivalDay = dateOnly(reservation?.arrivalDate)
  const totalCents = cents(reservation?.totalPrice)
  if (Number(reservation?.listingMapId) !== Number(listingId) || Number(reservation?.channelId) !== 2000
    || reservation?.currency !== 'CAD' || !['new', 'modified', 'confirmed'].includes(reservation?.status)
    || bookingDay === null || arrivalDay === null || arrivalDay < bookingDay || !totalCents || !Array.isArray(charges)) {
    return { result: 'inconclusive', reason: 'Expected an active CAD direct reservation for this listing with complete pricing and dates.' }
  }

  const balanceDate = new Date(arrivalDay - BALANCE_LEAD_DAYS * 86400000).toISOString().slice(0, 10)
  const balanceDueDate = dateOnly(balanceDate) > bookingDay ? balanceDate : undefined
  const expectedNow = dueNowCents({ totalCents, balanceDueDate })
  const payments = charges.filter(charge => charge?.type === 'charge' && charge.status !== 'cancelled')
  const result = (value, reason) => ({ result: value, daysBeforeArrival: (arrivalDay - bookingDay) / 86400000, reason })
  if (payments.length === 0 || payments.some(charge => Number(charge.reservationId) !== Number(reservation.id)
    || charge.currency !== 'CAD' || charge.paymentProvider !== 'stripe' || charge.isManual !== 0
    || cents(charge.amount) === null || !Number.isSafeInteger(charge.id))) {
    return result('inconclusive', 'No complete automatic Stripe charge timeline was available.')
  }

  const paid = payments.filter(charge => charge.status === 'paid')
  if (paid.length === 1 && cents(paid[0].amount) === expectedNow && dateOnly(paid[0].chargeDate) === bookingDay) {
    if (!balanceDueDate && payments.length === 1 && cents(reservation.remainingBalance) === 0) {
      return result('match', 'One automatic Stripe charge collected the whole booking amount.')
    }
    const outstanding = payments.find(charge => charge.status === 'awaiting'
      && dateOnly(charge.scheduledDate) === dateOnly(balanceDueDate))
    if (balanceDueDate && payments.length === 2 && outstanding && cents(outstanding.amount) === totalCents - expectedNow
      && cents(reservation.remainingBalance) === totalCents - expectedNow) {
      return result('match', 'The deposit was paid and only the remaining balance is scheduled for the expected date.')
    }
  }
  return result('mismatch', 'The automatic Stripe charges and reservation balance do not demonstrate the expected schedule.')
}
