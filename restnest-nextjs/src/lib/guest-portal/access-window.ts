/** British Columbia properties currently share Pacific time. */
export const GUEST_PROPERTY_TIME_ZONE = 'America/Vancouver'

function validDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value
}

function localParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const read = (name: string) => Number(parts.find(part => part.type === name)?.value)
  return {
    year: read('year'), month: read('month'), day: read('day'), hour: read('hour'),
    date: `${read('year')}-${String(read('month')).padStart(2, '0')}-${String(read('day')).padStart(2, '0')}`,
  }
}

function localHourToUtc(date: string, hour: number, timeZone: string): Date | null {
  if (!validDateOnly(date) || !Number.isInteger(hour) || hour < 0 || hour > 23) return null
  const [year, month, day] = date.split('-').map(Number)
  const wantedWall = Date.UTC(year, month - 1, day, hour)
  let candidate = wantedWall
  for (let i = 0; i < 3; i++) {
    const local = localParts(new Date(candidate), timeZone)
    const actualWall = Date.UTC(local.year, local.month - 1, local.day, local.hour)
    candidate += wantedWall - actualWall
  }
  const result = localParts(new Date(candidate), timeZone)
  return result.date === date && result.hour === hour ? new Date(candidate) : null
}

/** Hostaway reservation hours use UTC; calendar dates describe the local stay day. */
export function reservationUtcHourToLocal(
  date: string | null | undefined,
  utcHour: number | null | undefined,
  timeZone = GUEST_PROPERTY_TIME_ZONE,
): number | null {
  if (!date || !validDateOnly(date) || !Number.isInteger(utcHour) || utcHour! < 0 || utcHour! > 23) return null
  const [year, month, day] = date.split('-').map(Number)
  for (const dayOffset of [-1, 0, 1]) {
    const parts = localParts(new Date(Date.UTC(year, month - 1, day + dayOffset, utcHour!)), timeZone)
    if (parts.date === date) return parts.hour
  }
  return null
}

/** Access ends at the local checkout hour on the departure date. Missing timing fails closed. */
export function stayIsAccessible(
  departureDate: string | null | undefined,
  checkOutHour: number | null | undefined,
  datesUnspecified: number | null | undefined,
  now = new Date(),
  timeZone = GUEST_PROPERTY_TIME_ZONE,
): boolean {
  const expiry = stayAccessExpiresAt(departureDate, checkOutHour, datesUnspecified, timeZone)
  return expiry != null && now.getTime() < expiry.getTime()
}

export function stayAccessExpiresAt(
  departureDate: string | null | undefined,
  checkOutHour: number | null | undefined,
  datesUnspecified: number | null | undefined,
  timeZone = GUEST_PROPERTY_TIME_ZONE,
): Date | null {
  if (datesUnspecified === 1 || checkOutHour == null) return null
  return localHourToUtc(departureDate ?? '', checkOutHour, timeZone)
}

/** Door codes may be returned only within 24 hours of the property's local check-in time. */
export function doorCodeAvailableAt(arrivalDate: string | null | undefined, checkInHour: number | null | undefined, timeZone = GUEST_PROPERTY_TIME_ZONE, hoursBefore = 24): Date | null {
  if (checkInHour == null || !Number.isInteger(hoursBefore) || hoursBefore < 0 || hoursBefore > 720) return null
  const checkIn = localHourToUtc(arrivalDate ?? '', checkInHour, timeZone)
  return checkIn ? new Date(checkIn.getTime() - hoursBefore * 60 * 60 * 1000) : null
}
