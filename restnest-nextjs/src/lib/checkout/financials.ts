export type ReservationFinancials = { totalPrice?: number | null; remainingBalance?: number | null; currency?: string | null; paymentStatus?: string | null }
export type HostawayCharge = { id?: number; reservationId?: number; amount?: number; status?: string; currency?: string; paymentProvider?: string; paymentProviderChargeId?: string | null; transactions?: { balanceTransactionId?: string | null; status?: string; amount?: number }[] }

const validAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const reference = (value: unknown): string | null => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value) ? value : null
const fields = (value: Record<string, unknown>, names: string[], type: 'number' | 'string') => names.every(name => value[name] == null || (typeof value[name] === type && (type !== 'number' || Number.isFinite(value[name]))))

export function hostawayCrmStatus(reservation: ReservationFinancials & { status?: string | null }, departurePassed: boolean) {
  const cancelled = reservation.status === 'cancelled'
  const status = cancelled ? 'cancelled'
    : ['declined', 'expired', 'inquiryDenied', 'inquiryTimedout', 'inquiryNotPossible'].includes(reservation.status ?? '') ? 'lost'
    : ['new', 'modified', 'confirmed', 'ownerStay'].includes(reservation.status ?? '')
      ? departurePassed ? 'checked_out' : 'confirmed'
      : 'tentative'

  const { status: financialStatus } = normalizeFinancials(reservation)
  const label = typeof reservation.paymentStatus === 'string' ? reservation.paymentStatus.trim().toLowerCase() : ''
  const paymentStatus = label === 'refunded' ? 'refunded'
    : financialStatus === 'paid' ? 'paid'
    : financialStatus === 'partially_paid' ? 'partial' : 'pending'
  return { cancelled, status, paymentStatus }
}

/** Optional provider details are untrusted runtime input; malformed details must not hide totals. */
export function decodeHostawayCharges(value: unknown): HostawayCharge[] | null {
  if (!Array.isArray(value) || value.some(charge => !object(charge)
    || !fields(charge, ['id', 'reservationId', 'amount'], 'number')
    || !fields(charge, ['status', 'currency', 'paymentProvider', 'paymentProviderChargeId'], 'string')
    || (charge.transactions != null && (!Array.isArray(charge.transactions) || charge.transactions.some(item => !object(item)
      || !fields(item, ['amount'], 'number') || !fields(item, ['status', 'balanceTransactionId'], 'string')))))) return null
  return value as HostawayCharge[]
}

/** Reservation totals control balance; child transaction states are not a settled ledger. */
export function normalizeFinancials(reservation: ReservationFinancials, charges: unknown = []) {
  const total = validAmount(reservation.totalPrice) ? reservation.totalPrice : null
  const balance = validAmount(reservation.remainingBalance) ? reservation.remainingBalance : null
  const paid = total !== null && balance !== null && balance <= total ? Math.round((total - balance) * 100) / 100 : null
  const label = typeof reservation.paymentStatus === 'string' ? reservation.paymentStatus.toLowerCase().replace(/[^a-z]/g, '') : ''
  const status = label === 'paid' && paid !== null && balance === 0 ? 'paid'
    : paid !== null && paid > 0 && balance !== null && balance > 0 ? 'partially_paid'
    : label === 'failed' ? 'failed' : label === 'unpaid' || label === 'due' ? 'due' : 'pending'
  const decoded = decodeHostawayCharges(charges)
  return { currency: typeof reservation.currency === 'string' && /^[A-Z]{3}$/.test(reservation.currency) ? reservation.currency : 'CAD', total, balance, paid, status, transactionsAvailable: decoded !== null,
    transactions: (decoded ?? []).filter(charge => charge.paymentProvider === 'stripe').map(charge => ({
      chargeId: Number.isSafeInteger(charge.id) ? charge.id : null, amount: validAmount(charge.amount) ? charge.amount : null, status: typeof charge.status === 'string' ? charge.status : 'unknown',
      provider: 'stripe', providerChargeId: reference(charge.paymentProviderChargeId),
      balanceTransactionIds: (charge.transactions ?? []).map(item => reference(item.balanceTransactionId)).filter((id): id is string => Boolean(id)),
    })) }
}
