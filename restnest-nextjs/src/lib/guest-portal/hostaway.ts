import 'server-only'
import { reservationUtcHourToLocal, stayAccessExpiresAt } from './access-window'
import { bookingMatchesIdentity, bookingMatchesLocalTestInquiry } from './booking-identity'
import { guestAccessPolicy } from './policy'

export interface GuestReservation {
  id: number
  reservationId?: string | null
  confirmationCode?: string | null
  guestName?: string | null
  guestFirstName?: string | null
  guestLastName?: string | null
  guestEmail?: string | null
  guestPhone?: string | null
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
  guestPortalUrl?: string | null
  rentalAgreementFileUrl?: string | null
  reservationAgreement?: 'not_required' | 'signed' | 'not_signed' | null
  channelId?: number | null
  channelName?: string | null
  numberOfGuests?: number | null
  adults?: number | null
  children?: number | null
  financeField?: Array<{
    name?: string | null
    type?: string | null
    value?: number | null
    total?: number | null
  }>
  reservationFees?: Array<{
    id?: number | null
    name?: string | null
    title?: string | null
    type?: string | null
    feeType?: string | null
    currency?: string | null
    amount?: number | null
    total?: number | null
    value?: number | null
    isMandatory?: number | boolean | null
  }>
  paymentStatus?: string | null
  accessExpiresAt?: string
}

export interface GuestCharge {
  id: number
  reservationId?: number | null
  type?: 'charge' | 'preAuth' | 'refund' | null
  title?: string | null
  currency?: string | null
  paymentMethod?: string | null
  amount?: number | null
  capturedAmount?: number | null
  status?: string | null
  scheduledDate?: string | null
  chargeDate?: string | null
  paymentProvider?: string | null
}

export interface ListingFeeSetting {
  id: number
  feeTitle?: string | null
  feeDescription?: string | null
  feeType?: string | null
  amount?: number | null
  amountType?: string | null
  feeAppliedPer?: string | null
  appearsIn?: string[] | null
  isMandatory?: number | boolean | null
  isQuantitySelectable?: number | boolean | null
}

const HISTORY_STATUSES = new Set(['new', 'modified', 'cancelled'])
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

const matches = (booking: GuestReservation, email: string, number: string) =>
  bookingMatchesIdentity(booking, email, number)
  || bookingMatchesLocalTestInquiry(booking, email, number, {
    nodeEnv: process.env.NODE_ENV,
    origin: process.env.GUEST_PORTAL_ORIGIN,
    databaseUrl: process.env.GUEST_SUPABASE_URL,
    inquiryId: process.env.GUEST_PORTAL_LOCAL_TEST_INQUIRY_ID,
  })

export async function reservationCheckoutAt(reservation: GuestReservation): Promise<Date | null> {
  if (reservation.isDatesUnspecified === 1 || !reservation.departureDate) return null
  let checkOutHour = reservationUtcHourToLocal(reservation.departureDate, reservation.checkOutTime)
  if (reservation.checkOutTime != null && checkOutHour == null) return null
  if (!Number.isInteger(checkOutHour)) {
    if (!reservation.listingMapId) return null
    const listing = await hostawayGet<{ checkOutTime?: number | null }>(`listings/${reservation.listingMapId}`)
    checkOutHour = listing.checkOutTime ?? null
  }
  const expiry = stayAccessExpiresAt(reservation.departureDate, checkOutHour, reservation.isDatesUnspecified)
  return expiry
}

async function reservationAccessExpiresAt(reservation: GuestReservation): Promise<Date | null> {
  const expiry = await reservationCheckoutAt(reservation)
  if (!expiry) return null
  const policy = await guestAccessPolicy()
  return new Date(expiry.getTime() + policy.checkout_hours * 60 * 60 * 1000)
}

export async function stayIsCurrent(reservation: GuestReservation): Promise<boolean> {
  const expiry = await reservationAccessExpiresAt(reservation)
  return expiry != null && Date.now() < expiry.getTime()
}

/** Only the email address on an active Hostaway booking can receive a code. */
export async function findGuestReservation(email: string, number?: string): Promise<GuestReservation | null> {
  if (!number) {
    let emailCursor: number | null = null
    let historicalBooking: GuestReservation | null = null
    for (let page = 0; page < 5; page++) {
      const params = new URLSearchParams({ guestEmail: email, limit: '100' })
      if (emailCursor) params.set('afterId', String(emailCursor))
      const reservations = await hostawayGet<GuestReservation[]>(`reservations?${params}`)
      for (const reservation of reservations) {
        const owned = reservation.guestEmail?.trim().toLowerCase() === email.trim().toLowerCase()
        if (!owned || (!HISTORY_STATUSES.has(reservation.status ?? '') && !matches(reservation, email, String(reservation.id)))) continue
        if (reservation.status !== 'cancelled' && await stayIsCurrent(reservation)) return reservation
        if (!historicalBooking) historicalBooking = reservation
      }
      if (reservations.length < 100) break
      emailCursor = reservations[reservations.length - 1]?.id ?? null
      if (!emailCursor) break
    }
    return historicalBooking
  }
  if (/^\d{1,12}$/.test(number)) {
    try {
      const reservation = await hostawayGet<GuestReservation>(`reservations/${number}`)
      if (matches(reservation, email, number) || (HISTORY_STATUSES.has(reservation.status ?? '') && reservation.guestEmail?.trim().toLowerCase() === email.trim().toLowerCase() && String(reservation.id) === number)) return reservation
    } catch (error) {
      if (!(error instanceof Error) || !/\((403|404)\)/.test(error.message)) throw error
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
    if (found) return found
    if (reservations.length < 100) break
    afterId = reservations[reservations.length - 1]?.id ?? null
    if (!afterId) break
  }
  return null
}

export async function getVerifiedReservation(id: string, email: string, includePayments = false, includeResources = false): Promise<GuestReservation | null> {
  const params = new URLSearchParams()
  if (includePayments) params.set('includePayments', '1')
  if (includeResources) params.set('includeResources', '1')
  const queryString = params.toString()
  const query = queryString ? `?${queryString}` : ''
  const reservation = await hostawayGet<GuestReservation>(`reservations/${encodeURIComponent(id)}${query}`)
  const owned = reservation.guestEmail?.trim().toLowerCase() === email.trim().toLowerCase()
  return owned && (HISTORY_STATUSES.has(reservation.status ?? '') || matches(reservation, email, id)) ? reservation : null
}

export async function getAuthorizedReservation(id: string, email: string, includePayments = false): Promise<GuestReservation | null> {
  const reservation = await getVerifiedReservation(id, email, includePayments)
  if (!reservation || reservation.status === 'cancelled') return null
  const expiry = await reservationAccessExpiresAt(reservation)
  return expiry && Date.now() < expiry.getTime() ? { ...reservation, accessExpiresAt: expiry.toISOString() } : null
}

/** Only non-sensitive booking summaries for the already verified email. */
export async function getGuestBookingHistory(email: string, afterId?: string): Promise<{ bookings: GuestReservation[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ guestEmail: email, limit: '50' })
  if (afterId) params.set('afterId', afterId)
  const reservations = await hostawayGet<GuestReservation[]>(`reservations?${params}`)
  return {
    bookings: reservations.filter((reservation) =>
      (HISTORY_STATUSES.has(reservation.status ?? '') || matches(reservation, email, String(reservation.id))) && reservation.guestEmail?.trim().toLowerCase() === email,
    ),
    nextCursor: reservations.length === 50 ? String(reservations[reservations.length - 1].id) : null,
  }
}

export async function getHostawayReservations(afterId?: string): Promise<{ bookings: GuestReservation[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ limit: '100', includePayments: '1', includeResources: '1' })
  if (afterId) params.set('afterId', afterId)
  const bookings = await hostawayGet<GuestReservation[]>(`reservations?${params}`)
  return { bookings, nextCursor: bookings.length === 100 ? String(bookings[bookings.length - 1].id) : null }
}

export async function getListingArrivalHour(listingId: number): Promise<number | null> {
  const listing = await hostawayGet<{ checkInTimeStart?: number | null }>(`listings/${listingId}`)
  const hour = listing.checkInTimeStart
  return Number.isInteger(hour) && hour! >= 0 && hour! <= 23 ? hour! : null
}

export async function getGuestCharges(reservationId: string): Promise<GuestCharge[]> {
  if (!/^[1-9]\d{0,11}$/.test(reservationId)) return []
  const charges = await hostawayGet<GuestCharge[]>(`guestPayments/charges?reservationIds=${encodeURIComponent(reservationId)}&limit=500`)
  // Keep this local ownership check even though Hostaway supports reservationIds.
  // It prevents another reservation's payments from leaking if an upstream filter regresses.
  return charges.filter(charge => String(charge.reservationId) === reservationId)
}

export async function getListingFeeSettings(listingId: number): Promise<ListingFeeSetting[]> {
  if (!Number.isSafeInteger(listingId) || listingId <= 0) return []
  return hostawayGet<ListingFeeSetting[]>(`listingFeeSettings/${listingId}`)
}

export function eligibleAccommodationAmount(reservation: GuestReservation): number | null {
  const baseRate = reservation.financeField?.find(field => field.name === 'baseRate')
  const amount = baseRate?.total ?? baseRate?.value
  return typeof amount === 'number' && Number.isFinite(amount) && amount >= 0 ? amount : null
}
