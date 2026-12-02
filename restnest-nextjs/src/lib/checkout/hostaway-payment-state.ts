type ReservationPayment = { id?: number; listingMapId?: number; status?: string; currency?: string; totalPrice?: number; remainingBalance?: number; paymentStatus?: string }
type CheckoutCharge = { reservationId?: number; status?: string; type?: string; currency?: string; paymentProvider?: string; amount?: number; scheduledDate?: string }

export function initialChargeMatches(charges: unknown, expected: { reservationId: number; totalCents: number; dueCents: number; balanceDate: string | null }) {
  if (!Array.isArray(charges)) return false
  const active = (charges as (CheckoutCharge | null)[]).filter(charge => charge?.type === 'charge' && charge.status !== 'cancelled')
  if (active.length !== (expected.balanceDate ? 2 : 1)) return false
  if (!active.every(charge => charge?.reservationId === expected.reservationId && charge.currency === 'CAD' && charge.paymentProvider === 'stripe')) return false
  const paid = active.find(charge => charge?.status === 'paid')
  if (!paid || typeof paid.amount !== 'number' || Math.round(paid.amount * 100) !== expected.dueCents) return false
  if (!expected.balanceDate) return true
  const balance = active.find(charge => charge?.status === 'awaiting')
  return Boolean(balance && typeof balance.amount === 'number' && Math.round(balance.amount * 100) === expected.totalCents - expected.dueCents
    && typeof balance.scheduledDate === 'string' && balance.scheduledDate.slice(0, 10) === expected.balanceDate)
}

export function hostawayPaymentState(reservation: ReservationPayment, expected: { reservationId: number; listingId: number; totalCents: number; dueCents: number }) {
  if (reservation.id !== expected.reservationId || reservation.listingMapId !== expected.listingId || reservation.currency !== 'CAD'
    || typeof reservation.totalPrice !== 'number' || Math.round(reservation.totalPrice * 100) !== expected.totalCents) return 'needs_review'
  if (['cancelled', 'declined', 'expired'].includes(reservation.status ?? '')) return 'needs_review'
  const label = typeof reservation.paymentStatus === 'string' ? reservation.paymentStatus.toLowerCase().replace(/[^a-z]/g, '') : ''
  if (label === 'failed') return 'needs_review'
  if (typeof reservation.remainingBalance !== 'number' || !Number.isFinite(reservation.remainingBalance)) return 'pending'
  const collected = expected.totalCents - Math.round(reservation.remainingBalance * 100)
  if (collected > expected.dueCents || collected < 0) return 'needs_review'
  if (collected !== expected.dueCents || !['new', 'modified', 'confirmed'].includes(reservation.status ?? '')) return 'pending'
  if (expected.dueCents === expected.totalCents && label === 'paid') return 'paid'
  if (expected.dueCents < expected.totalCents && label === 'partiallypaid') return 'deposit_paid'
  return 'pending'
}
