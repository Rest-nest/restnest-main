import 'server-only'
import { eligibleAccommodationAmount, getVerifiedReservation, reservationCheckoutAt } from './hostaway'
import { guestPortalStore } from './store'
import { earnedPoints } from './reward-policy'
export { POINTS_PER_CAD, REDEEM_POINTS_PER_CAD } from './reward-policy'

export async function reconcileGuestRewards(email: string, accountId: string): Promise<void> {
  const db = guestPortalStore()
  const pageSize = 100
  let cursor: string | null = null
  while (true) {
    let query = db.from('guest_account_bookings').select('reservation_id')
      .eq('account_id', accountId).order('reservation_id').limit(pageSize)
    if (cursor) query = query.gt('reservation_id', cursor)
    const { data: linked, error: linkError } = await query
    if (linkError) throw linkError
    if (!linked?.length) break

    for (const booking of linked) {
      const reservation = await getVerifiedReservation(booking.reservation_id, email, true)
      if (!reservation) continue
      const checkout = await reservationCheckoutAt(reservation)
      const completed = checkout != null && checkout.getTime() <= Date.now()
      const fullyPaid = typeof reservation.remainingBalance === 'number' && reservation.remainingBalance <= 0.005
      const eligible = eligibleAccommodationAmount(reservation)
      const cancelled = reservation.status === 'cancelled'
      // Never treat an inquiry as a completed booking, or non-CAD as CAD.
      const confirmed = reservation.status === 'new' || reservation.status === 'modified'
      if (!cancelled && (checkout == null || eligible == null)) continue
      const eligibleCents = Math.max(0, Math.round((eligible ?? 0) * 100))
      const targetPoints = !cancelled && confirmed && completed && fullyPaid && reservation.currency === 'CAD'
        ? earnedPoints(eligibleCents)
        : 0
      const { error } = await db.rpc('reconcile_guest_stay_reward', {
        target_account: accountId,
        booking_id: String(reservation.id),
        target_points: targetPoints,
        eligible_cents: eligibleCents,
        entry_description: targetPoints > 0 ? `Completed stay #${reservation.id}` : `Stay adjustment #${reservation.id}`,
      })
      if (error) throw error
    }
    if (linked.length < pageSize) break
    cursor = linked[linked.length - 1].reservation_id
  }
}
