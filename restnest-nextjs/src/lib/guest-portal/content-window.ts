import 'server-only'
import { doorCodeAvailableAt, reservationUtcHourToLocal } from './access-window'
import { getListingArrivalHour, reservationCheckoutAt, type GuestReservation, type HostawayListingGuide } from './hostaway'

type ListingTiming = Pick<HostawayListingGuide, 'checkInTimeStart' | 'checkOutTime'>

export async function bookingContentAvailableAt(reservation: GuestReservation, hours: number, listingTiming?: ListingTiming) {
  let hour = reservationUtcHourToLocal(reservation.arrivalDate, reservation.checkInTime)
  if (reservation.checkInTime != null && hour == null) return null
  if (hour == null && reservation.listingMapId) hour = listingTiming !== undefined
    ? listingTiming.checkInTimeStart
    : await getListingArrivalHour(reservation.listingMapId)
  return doorCodeAvailableAt(reservation.arrivalDate, hour, undefined, hours)
}

export async function bookingSensitiveContentIsAvailable(
  reservation: GuestReservation,
  hoursBeforeCheckIn: number,
  now = new Date(),
  listingTiming?: ListingTiming,
): Promise<boolean> {
  const [availableAt, checkoutAt] = await Promise.all([
    bookingContentAvailableAt(reservation, hoursBeforeCheckIn, listingTiming),
    reservationCheckoutAt(reservation, listingTiming),
  ])
  return availableAt != null
    && checkoutAt != null
    && now.getTime() >= availableAt.getTime()
    && now.getTime() < checkoutAt.getTime()
}
