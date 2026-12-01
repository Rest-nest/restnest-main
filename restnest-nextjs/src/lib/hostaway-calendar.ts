import { formatDateLocal, type CalendarDay } from './hostaway-client'

export function parseCalendarDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function* eligibleDepartures(dates: ReadonlyMap<string, CalendarDay>, checkIn: string) {
  const arrival = dates.get(checkIn)
  if (!arrival?.isAvailable || arrival.closedOnArrival) return

  const cursor = parseCalendarDate(checkIn)
  const maximumStay = Math.min(arrival.maximumStay || 366, 366)
  for (let nights = 1; nights <= maximumStay; nights++) {
    if (!dates.get(formatDateLocal(cursor))?.isAvailable) return
    cursor.setDate(cursor.getDate() + 1)
    const key = formatDateLocal(cursor)
    const departure = dates.get(key)
    if (!departure) return
    if (nights >= arrival.minimumStay && !departure.closedOnDeparture) yield key
  }
}
