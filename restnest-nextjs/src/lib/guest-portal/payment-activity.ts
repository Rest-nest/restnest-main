export function guestChargeStatus(status: string) {
  return status.trim().toLowerCase().replace(/[\s_-]/g, '')
}

export function isCancelledGuestCharge(status: string) {
  return ['cancelled', 'canceled'].includes(guestChargeStatus(status))
}

export function isScheduledGuestCharge(status: string) {
  return ['awaiting', 'scheduled', 'upcoming'].includes(guestChargeStatus(status))
}

export function guestChargeDate(status: string, charged?: string | null, scheduled?: string | null) {
  return isScheduledGuestCharge(status) ? scheduled ?? charged ?? null : charged ?? scheduled ?? null
}
