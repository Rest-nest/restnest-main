import 'server-only'
import { doorCodeAvailableAt, reservationUtcHourToLocal } from './access-window'
import { getListingArrivalHour, reservationCheckoutAt, type GuestReservation } from './hostaway'

export async function bookingContentAvailableAt(reservation: GuestReservation, hours: number) {
  let hour = reservationUtcHourToLocal(reservation.arrivalDate, reservation.checkInTime)
  if (reservation.checkInTime != null && hour == null) return null
  if (hour == null && reservation.listingMapId) hour = await getListingArrivalHour(reservation.listingMapId)
  return doorCodeAvailableAt(reservation.arrivalDate, hour, undefined, hours)
}

export async function bookingSensitiveContentIsAvailable(
  reservation: GuestReservation,
  hoursBeforeCheckIn: number,
  now = new Date(),
): Promise<boolean> {
  const [availableAt, checkoutAt] = await Promise.all([
    bookingContentAvailableAt(reservation, hoursBeforeCheckIn),
    reservationCheckoutAt(reservation),
  ])
  return availableAt != null
    && checkoutAt != null
    && now.getTime() >= availableAt.getTime()
    && now.getTime() < checkoutAt.getTime()
}
