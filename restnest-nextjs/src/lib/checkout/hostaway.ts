import 'server-only'
import { hostawayAccessToken } from '@/lib/guest-portal/hostaway'
import { decodeHostawayCharges, type HostawayCharge } from './financials'

async function read(path: string, calculation?: Record<string, unknown>) {
  const token = await hostawayAccessToken()
  const response = await fetch(`https://api.hostaway.com/v1/${path}`, {
    method: calculation ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(calculation ? { 'Content-Type': 'application/json' } : {}) },
    ...(calculation ? { body: JSON.stringify(calculation) } : {}),
  })
  if (!response.ok) throw new Error('Hostaway read unavailable')
  const data = await response.json()
  if (data.status !== 'success') throw new Error('Hostaway returned an unsuccessful result')
  return data.result
}

/** Calculator only: no reservation, card, SetupIntent, coupon or payment is created. */
export async function readHostawayQuote(listingId: number, startingDate: string, endingDate: string, numberOfGuests: number) {
  if (!Number.isSafeInteger(listingId) || listingId < 1) throw new Error('Invalid listing')
  return read(`listings/${listingId}/calendar/priceDetails`, { startingDate, endingDate, numberOfGuests, version: 2 })
}

/** Call only after verifying the guest owns this reservation. Fake simulation IDs are rejected. */
export async function readHostawayCharges(reservationId: number): Promise<HostawayCharge[]> {
  if (!Number.isSafeInteger(reservationId) || reservationId < 1) throw new Error('Invalid reservation')
  const result = await read(`guestPayments/charges?reservationId=${reservationId}&limit=100`)
  const charges = decodeHostawayCharges(result)
  if (!charges) throw new Error('Invalid charge response')
  return charges.filter(charge => charge.reservationId === reservationId)
}

export function collectHostawayPayment(): never {
  throw new Error('External checkout is disabled until the test account and collection/authentication contract are verified.')
}
