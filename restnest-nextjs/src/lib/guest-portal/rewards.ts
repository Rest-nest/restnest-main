import 'server-only'
import { eligibleAccommodationAmount, getVerifiedReservation, reservationCheckoutAt } from './hostaway'
import { guestPortalStore } from './store'
import { earnedPoints } from './reward-policy'
export { POINTS_PER_CAD, REDEEM_POINTS_PER_CAD } from './reward-policy'

export async function reconcileGuestRewards(email: string, accountId: string): Promise<void> {
  const db = guestPortalStore()
  const { data: linked, error: linkError } = await db.from('guest_account_bookings')
    .select('reservation_id').eq('account_id', accountId).limit(500)
  if (linkError) throw linkError

  for (const booking of linked ?? []) {
    const reservation = await getVerifiedReservation(booking.reservation_id, email, true)
    if (!reservation) continue
    const checkout = await reservationCheckoutAt(reservation)
    const completed = checkout != null && checkout.getTime() <= Date.now()
    const fullyPaid = typeof reservation.remainingBalance === 'number' && reservation.remainingBalance <= 0.005
    const eligible = eligibleAccommodationAmount(reservation)
    if (!completed || eligible == null) continue

    const eligibleCents = Math.max(0, Math.round(eligible * 100))
    const targetPoints = reservation.status === 'cancelled' || !fullyPaid
      ? 0
      : earnedPoints(eligibleCents)
    const { error } = await db.rpc('reconcile_guest_stay_reward', {
      target_account: accountId,
      booking_id: String(reservation.id),
      target_points: targetPoints,
      eligible_cents: eligibleCents,
      entry_description: targetPoints > 0 ? `Completed stay #${reservation.id}` : `Stay adjustment #${reservation.id}`,
    })
    if (error) throw error
  }
}
