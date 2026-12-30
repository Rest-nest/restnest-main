type ReservationPayment = { id?: number; listingMapId?: number; status?: string; currency?: string; totalPrice?: number; remainingBalance?: number; paymentStatus?: string }
type CheckoutCharge = { id?: number; reservationId?: number; status?: string; type?: string; currency?: string; paymentProvider?: string; paymentMethod?: string; amount?: number; scheduledDate?: string }

export function hostawayTransferState(reservation: ReservationPayment, charges: unknown, expected: { reservationId: number; listingId: number; totalCents: number; dueCents: number }) {
  if (reservation.id !== expected.reservationId || reservation.listingMapId !== expected.listingId
    || reservation.currency !== 'CAD' || typeof reservation.totalPrice !== 'number'
    || Math.round(reservation.totalPrice * 100) !== expected.totalCents) return 'needs_review'
  const cancelled = ['cancelled', 'declined', 'expired', 'inquiryDenied', 'inquiryTimedout', 'inquiryNotPossible'].includes(reservation.status ?? '')
  if (!Array.isArray(charges)) return 'needs_review'
  const paid = (charges as (CheckoutCharge | null)[]).filter(charge => charge?.status === 'paid')
  if (!paid.length) {
    if (typeof reservation.remainingBalance === 'number' && Math.round(reservation.remainingBalance * 100) !== expected.totalCents) return 'needs_review'
    return cancelled ? 'cancelled' : 'transfer_pending'
  }
  if (cancelled) return 'needs_review'
  let received = 0
  const chargeIds = new Set<number>()
  for (const charge of paid) {
    if (!charge || charge.reservationId !== expected.reservationId || charge.currency !== 'CAD'
      || charge.paymentProvider !== 'offline' || charge.paymentMethod !== 'bank_transfer' || charge.type !== 'charge'
      || typeof charge.id !== 'number' || !Number.isSafeInteger(charge.id) || chargeIds.has(charge.id)
      || typeof charge.amount !== 'number' || !Number.isFinite(charge.amount) || charge.amount <= 0) return 'needs_review'
    chargeIds.add(charge.id)
    received += Math.round(charge.amount * 100)
  }
  if (received > expected.totalCents || typeof reservation.remainingBalance !== 'number'
    || expected.totalCents - received !== Math.round(reservation.remainingBalance * 100)) return 'needs_review'
  if (!['new', 'modified', 'confirmed'].includes(reservation.status ?? '')) return 'transfer_under_review'
  if (received === expected.totalCents) return 'paid'
  if (received === expected.dueCents) return 'deposit_paid'
  return 'transfer_under_review'
}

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

export function hasOpenHostawayCharge(charge: { type?: string | null; status?: string | null }) {
  const type = String(charge.type).toLowerCase()
  return type !== 'refund' && type !== 'preauth'
    && !['paid', 'succeeded', 'cancelled', 'canceled', 'refunded'].includes(String(charge.status).toLowerCase())
}
