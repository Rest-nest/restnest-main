export interface GuestAccessPolicy {
  address_hours: number | null
  guide_hours: number | null
  door_hours: number
  checkout_hours: number
}

export const DEFAULT_GUEST_POLICY: GuestAccessPolicy = {
  address_hours: 24, guide_hours: null, door_hours: 24, checkout_hours: 0,
}

export function parseGuestPolicy(value: unknown): GuestAccessPolicy | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const hours = (input: unknown, maximum: number) => typeof input === 'number' && Number.isInteger(input) && input >= 0 && input <= maximum
  if (!(record.address_hours === null || hours(record.address_hours, 720)) ||
      !(record.guide_hours === null || hours(record.guide_hours, 720)) ||
      !hours(record.door_hours, 168) || !hours(record.checkout_hours, 24)) return null
  return { address_hours: record.address_hours as number | null, guide_hours: record.guide_hours as number | null, door_hours: record.door_hours as number, checkout_hours: record.checkout_hours as number }
}
