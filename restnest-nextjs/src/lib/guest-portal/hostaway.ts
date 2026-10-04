import 'server-only'
import { stayIsAccessible } from './access-window'

export interface GuestReservation {
  id: number
  reservationId?: string | null
  confirmationCode?: string | null
  guestName?: string | null
  guestEmail?: string | null
  arrivalDate?: string | null
  departureDate?: string | null
  checkOutTime?: number | null
  checkInTime?: number | null
  isDatesUnspecified?: number | null
  doorCode?: string | null
  doorCodeInstruction?: string | null
  listingMapId?: number | null
  status?: string | null
  currency?: string | null
  totalPrice?: number | null
  remainingBalance?: number | null
}

const ACTIVE_STATUSES = new Set(['new', 'modified'])
let tokenCache: { value: string; expiresAt: number } | null = null

export async function hostawayAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 300_000) return tokenCache.value
  const id = process.env.HOSTAWAY_CLIENT_ID
  const secret = process.env.HOSTAWAY_CLIENT_SECRET
  if (!id || !secret) throw new Error('Hostaway server credentials are missing')

  const response = await fetch('https://api.hostaway.com/v1/accessTokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret, scope: 'general' }),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Hostaway authentication failed')
  const data = await response.json() as { access_token?: string; expires_in?: number }
  if (!data.access_token) throw new Error('Hostaway token is missing')
  tokenCache = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 }
  return data.access_token
}

async function hostawayGet<T>(path: string): Promise<T> {
  const token = await hostawayAccessToken()
  const response = await fetch(`https://api.hostaway.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Hostaway request failed (${response.status})`)
  const data = await response.json() as { result?: T }
  if (!data.result) throw new Error('Hostaway returned no result')
  return data.result
}

function matches(reservation: GuestReservation, email: string, number: string): boolean {
  const identifiers = [reservation.id, reservation.reservationId, reservation.confirmationCode]
  return ACTIVE_STATUSES.has(reservation.status ?? '')
    && reservation.guestEmail?.trim().toLowerCase() === email
    && identifiers.some((value) => value != null && String(value).trim().toLowerCase() === number)
}

async function stayIsCurrent(reservation: GuestReservation): Promise<boolean> {
  if (reservation.isDatesUnspecified === 1 || !reservation.departureDate) return false
  let checkOutHour = reservation.checkOutTime
  if (!Number.isInteger(checkOutHour)) {
    if (!reservation.listingMapId) return false
    const listing = await hostawayGet<{ checkOutTime?: number | null }>(`listings/${reservation.listingMapId}`)
    checkOutHour = listing.checkOutTime
  }
  return stayIsAccessible(reservation.departureDate, checkOutHour, reservation.isDatesUnspecified)
}

/** Only the email address on an active Hostaway booking can receive a code. */
export async function findGuestReservation(email: string, number: string): Promise<GuestReservation | null> {
  if (/^\d{1,12}$/.test(number)) {
    try {
      const reservation = await hostawayGet<GuestReservation>(`reservations/${number}`)
      if (matches(reservation, email, number) && await stayIsCurrent(reservation)) return reservation
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('(404)')) throw error
    }
  }

  // Hostaway can filter by guestEmail, but has no reservation-number filter.
  // Bound pagination keeps a malicious lookup from scanning the entire account.
  let afterId: number | null = null
  for (let page = 0; page < 5; page++) {
    const params = new URLSearchParams({ guestEmail: email, limit: '100' })
    if (afterId) params.set('afterId', String(afterId))
    const reservations = await hostawayGet<GuestReservation[]>(`reservations?${params}`)
    const found = reservations.find((reservation) => matches(reservation, email, number))
    if (found && await stayIsCurrent(found)) return found
    if (reservations.length < 100) break
    afterId = reservations[reservations.length - 1]?.id ?? null
    if (!afterId) break
  }
  return null
}

export async function getAuthorizedReservation(id: string, email: string): Promise<GuestReservation | null> {
  const reservation = await hostawayGet<GuestReservation>(`reservations/${encodeURIComponent(id)}`)
  return matches(reservation, email, id) && await stayIsCurrent(reservation) ? reservation : null
}

export async function getListingArrivalHour(listingId: number): Promise<number | null> {
  const listing = await hostawayGet<{ checkInTimeStart?: number | null }>(`listings/${listingId}`)
  const hour = listing.checkInTimeStart
  return Number.isInteger(hour) && hour! >= 0 && hour! <= 23 ? hour! : null
}
