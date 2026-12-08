import 'server-only'
import { reservationUtcHourToLocal, stayAccessExpiresAt } from './access-window'
import { bookingMatchesDirectInquiry, bookingMatchesIdentity, bookingMatchesLocalTestInquiry } from './booking-identity'
import { guestAccessPolicy } from './policy'
import { guestGuideStore } from './store'
import { invitedInquiryIds } from './inquiry-invitations'

export interface GuestReservation {
  id: number | string
  reservationId?: string | null
  confirmationCode?: string | null
  reservationDate?: string | null
  isStagingEtransfer?: boolean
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
  source?: string | null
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
  cancellationPolicy?: string | null
  cancellationPolicyDetails?: { name?: string | null } | null
  accessExpiresAt?: string
}

export interface GuestCharge {
  id: number
  reservationId?: number | string | null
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

export interface HostawayListingGuide {
  contactName?: string | null
  contactPhone?: string | null
  contactEmail?: string | null
  name: string | null
  city: string | null
  personCapacity: number | null
  address: string | null
  publicAddress: string | null
  description: string | null
  accessInstructions: string | null
  cleaningInstruction: string | null
  houseManual: string | null
  houseRules: string | null
  wifiUsername: string | null
  wifiPassword: string | null
  doorSecurityCode: string | null
  checkInTimeStart: number | null
  checkOutTime: number | null
}

export interface HostawayAdminListing {
  id: number
  name: string
  address: string | null
  city: string | null
  state: string | null
  countryCode: string | null
  zipcode: string | null
  bedrooms: number | null
  bathrooms: number | null
  maxGuests: number | null
  propertyTypeId: number | null
  status: string | null
}

const HISTORY_STATUSES = new Set(['new', 'modified', 'cancelled'])
let tokenCache: { value: string; expiresAt: number } | null = null
let tokenRequest: Promise<string> | null = null
const stagingEnabled = () => process.env.GUEST_PORTAL_STAGING_BOOKINGS === 'true'
const isStagingReference = (value: string) => /^RN-STG-[A-F0-9]{10}$/.test(value)

type StagingBookingRow = {
  confirmation_code: string
  created_at: string | null
  payment_method: string | null
  check_in_date: string
  check_out_date: string
  guests_adults: number | null
  guests_children: number | null
  total_price: number | null
  base_price: number | null
  currency: string | null
  deposit_amount: number | null
  payment_status: string | null
  status: string | null
  booking_property_title?: string | null
  guest?: { first_name?: string | null; last_name?: string | null; email?: string | null; phone?: string | null } | null
  property?: { title?: string | null; hostaway_listing_id?: number | null } | null
}

function stagingReservation(row: StagingBookingRow): GuestReservation {
  const first = row.guest?.first_name?.trim() || 'Guest'
  const last = row.guest?.last_name?.trim() || ''
  return {
    id: row.confirmation_code,
    reservationId: row.confirmation_code,
    confirmationCode: row.confirmation_code,
    reservationDate: row.created_at,
    isStagingEtransfer: row.payment_method === 'etransfer',
    guestName: `${first} ${last}`.trim(), guestFirstName: first, guestLastName: last,
    guestEmail: row.guest?.email ?? null, guestPhone: row.guest?.phone ?? null,
    arrivalDate: row.check_in_date, departureDate: row.check_out_date,
    checkInTime: 16, checkOutTime: 10, isDatesUnspecified: 0,
    listingMapId: row.property?.hostaway_listing_id ?? null,
    status: row.status === 'cancelled' ? 'cancelled' : row.status === 'confirmed' ? 'new' : 'inquiry',
    currency: row.currency || 'CAD', totalPrice: row.total_price ?? 0,
    remainingBalance: row.payment_status === 'paid' ? 0 : Math.max(0, (row.total_price ?? 0) - (row.payment_status === 'partial' ? row.deposit_amount ?? 0 : 0)),
    paymentStatus: row.payment_status, channelId: 2000, channelName: 'RestNest Staging',
    numberOfGuests: (row.guests_adults ?? 0) + (row.guests_children ?? 0),
    adults: row.guests_adults ?? 0, children: row.guests_children ?? 0,
    financeField: [{ name: 'baseRate', total: row.base_price }],
  }
}

const stagingSelect = `confirmation_code,created_at,payment_method,check_in_date,check_out_date,guests_adults,guests_children,total_price,base_price,currency,deposit_amount,payment_status,status,booking_property_title,
  guest:guest_id(first_name,last_name,email,phone),property:property_id(title,hostaway_listing_id)`

async function getStagingReservation(email: string, reference: string): Promise<GuestReservation | null> {
  if (!stagingEnabled() || !isStagingReference(reference)) return null
  const { data, error } = await guestGuideStore().from('bookings').select(stagingSelect)
    .eq('confirmation_code', reference).maybeSingle()
  if (error) throw error
  const row = data as unknown as StagingBookingRow | null
  if (!row || row.guest?.email?.trim().toLowerCase() !== email.trim().toLowerCase()) return null
  return stagingReservation(row)
}

async function getStagingReservations(email: string): Promise<GuestReservation[]> {
  if (!stagingEnabled()) return []
  const db = guestGuideStore()
  const guest = await db.from('guests').select('id').eq('email', email.trim().toLowerCase()).maybeSingle()
  if (guest.error) throw guest.error
  if (!guest.data?.id) return []
  const bookings: GuestReservation[] = []
  const batchSize = 100
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await db.from('bookings').select(stagingSelect).eq('guest_id', guest.data.id)
      .eq('platform', 'restnest_staging').order('created_at', { ascending: false }).order('id')
      .range(offset, offset + batchSize - 1)
    if (error) throw error
    const rows = (data ?? []) as unknown as StagingBookingRow[]
    for (const row of rows) bookings.push(stagingReservation(row))
    if (rows.length < batchSize) return bookings
  }
}

export async function hostawayAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 300_000) return tokenCache.value
  if (tokenRequest) return tokenRequest
  tokenRequest = requestHostawayToken()
  try { return await tokenRequest }
  finally { tokenRequest = null }
}

async function requestHostawayToken(): Promise<string> {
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

async function isInvitedInquiry(booking: GuestReservation, email: string, number: string) {
  return String(booking.id) === number && bookingMatchesDirectInquiry(booking, email)
    && (await invitedInquiryIds(email, [booking.id])).has(number)
}

export async function getDirectInquiryForInvite(id: string) {
  const booking = await hostawayGet<GuestReservation>(`reservations/${encodeURIComponent(id)}`)
  const email = booking.guestEmail?.trim().toLowerCase() ?? ''
  return String(booking.id) === id && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    && bookingMatchesDirectInquiry(booking, email) ? { booking, email } : null
}

export async function reservationCheckoutAt(reservation: GuestReservation, listingTiming?: Pick<HostawayListingGuide, 'checkOutTime'>): Promise<Date | null> {
  if (reservation.isDatesUnspecified === 1 || !reservation.departureDate) return null
  let checkOutHour = reservationUtcHourToLocal(reservation.departureDate, reservation.checkOutTime)
  if (reservation.checkOutTime != null && checkOutHour == null) return null
  if (!Number.isInteger(checkOutHour)) {
    if (!reservation.listingMapId) return null
    const listing = listingTiming ?? await hostawayGet<{ checkOutTime?: number | null }>(`listings/${reservation.listingMapId}`)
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
  if (number && isStagingReference(number)) return getStagingReservation(email, number)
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
      const lastId = reservations[reservations.length - 1]?.id
      emailCursor = typeof lastId === 'number' ? lastId : Number(lastId) || null
      if (!emailCursor) break
    }
    return historicalBooking
  }
  if (/^\d{1,12}$/.test(number)) {
    try {
      const reservation = await hostawayGet<GuestReservation>(`reservations/${number}`)
      if (matches(reservation, email, number) || (HISTORY_STATUSES.has(reservation.status ?? '') && reservation.guestEmail?.trim().toLowerCase() === email.trim().toLowerCase() && String(reservation.id) === number)
        || await isInvitedInquiry(reservation, email, number)) return reservation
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
    const lastId = reservations[reservations.length - 1]?.id
    afterId = typeof lastId === 'number' ? lastId : Number(lastId) || null
    if (!afterId) break
  }
  return null
}

export async function getVerifiedReservation(id: string, email: string, includePayments = false, includeResources = false): Promise<GuestReservation | null> {
  if (isStagingReference(id)) return getStagingReservation(email, id)
  const params = new URLSearchParams()
  if (includePayments) params.set('includePayments', '1')
  if (includeResources) params.set('includeResources', '1')
  const queryString = params.toString()
  const query = queryString ? `?${queryString}` : ''
  const reservation = await hostawayGet<GuestReservation>(`reservations/${encodeURIComponent(id)}${query}`).catch(error => {
    if (error instanceof Error && /\((403|404)\)/.test(error.message)) return null
    throw error
  })
  if (!reservation) return null
  const owned = reservation.guestEmail?.trim().toLowerCase() === email.trim().toLowerCase()
  return owned && (HISTORY_STATUSES.has(reservation.status ?? '') || matches(reservation, email, id)
    || await isInvitedInquiry(reservation, email, id)) ? reservation : null
}

export async function getAuthorizedReservation(id: string, email: string, includePayments = false): Promise<GuestReservation | null> {
  const reservation = await getVerifiedReservation(id, email, includePayments)
  if (!reservation || reservation.status === 'cancelled' || reservation.status === 'inquiry') return null
  const expiry = await reservationAccessExpiresAt(reservation)
  return expiry && Date.now() < expiry.getTime() ? { ...reservation, accessExpiresAt: expiry.toISOString() } : null
}

/** Only non-sensitive booking summaries for the already verified email. */
export async function getGuestBookingHistory(email: string, afterId?: string): Promise<{ bookings: GuestReservation[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ guestEmail: email, limit: '50' })
  if (afterId) params.set('afterId', afterId)
  const [staged, reservations] = await Promise.all([
    !afterId ? getStagingReservations(email) : Promise.resolve([]),
    hostawayGet<GuestReservation[]>(`reservations?${params}`).catch(error => {
      if (!stagingEnabled()) throw error
      return [] as GuestReservation[]
    }),
  ])
  const invited = await invitedInquiryIds(email, reservations.filter(reservation => bookingMatchesDirectInquiry(reservation, email)).map(reservation => reservation.id))
  return {
    bookings: [...staged, ...reservations.filter((reservation) =>
      (HISTORY_STATUSES.has(reservation.status ?? '') || matches(reservation, email, String(reservation.id))
        || invited.has(String(reservation.id))) && reservation.guestEmail?.trim().toLowerCase() === email,
    )],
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
  return (await getListingGuestGuide(listingId)).checkInTimeStart
}

const listingText = (value: unknown, limit = 8000) => typeof value === 'string' && value.trim()
  ? value.trim().slice(0, limit)
  : null
const listingInteger = (value: unknown) => {
  const parsed = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value
  return Number.isSafeInteger(parsed) ? Number(parsed) : null
}
const listingHour = (value: unknown) => {
  const hour = typeof value === 'string' && /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(value.trim())
    ? Number(value.split(':')[0])
    : listingInteger(value)
  return hour != null && hour >= 0 && hour <= 23 ? hour : null
}

/**
 * Read-only listing inventory for the Admin Dashboard.
 * Hostaway credentials remain in this server runtime and are never returned.
 */
export async function getHostawayAdminListings(): Promise<HostawayAdminListing[]> {
  const listings = await hostawayGet<Array<Record<string, unknown>>>('listings?limit=100&offset=0')
  return listings.flatMap(listing => {
    const id = listingInteger(listing.id)
    const name = listingText(listing.name, 300)
    if (id == null || id <= 0 || !name) return []

    return [{
      id,
      name,
      address: listingText(listing.address, 1000),
      city: listingText(listing.city, 200),
      state: listingText(listing.state, 200),
      countryCode: listingText(listing.countryCode, 20),
      zipcode: listingText(listing.zipcode, 40),
      bedrooms: listingInteger(listing.bedroomsNumber ?? listing.bedrooms),
      bathrooms: listingInteger(listing.bathroomsNumber ?? listing.bathrooms),
      maxGuests: listingInteger(listing.personCapacity ?? listing.maxGuests),
      propertyTypeId: listingInteger(listing.propertyTypeId),
      status: listingText(listing.status, 100),
    }]
  })
}

/** Read-only Hostaway listing content used by the RestNest stay guide. */
export async function getListingGuestGuide(listingId: number): Promise<HostawayListingGuide> {
  if (!Number.isSafeInteger(listingId) || listingId <= 0) throw new Error('Invalid Hostaway listing')
  const listing = await hostawayGet<Record<string, unknown>>(`listings/${listingId}`)
  return {
    contactName: [listingText(listing.contactName, 150), listingText(listing.contactSurName, 150)].filter(Boolean).join(' ') || null,
    contactPhone: listingText(listing.contactPhone1, 100),
    contactEmail: listingText(listing.contactEmail, 300),
    name: listingText(listing.name, 300),
    city: listingText(listing.city, 200),
    personCapacity: (() => { const value = listingInteger(listing.personCapacity); return value != null && value > 0 ? value : null })(),
    address: listingText(listing.address, 1000),
    publicAddress: listingText(listing.publicAddress, 1000),
    description: listingText(listing.description),
    accessInstructions: listingText(listing.specialInstruction) || listingText(listing.airbnbAccess),
    cleaningInstruction: listingText(listing.cleaningInstruction),
    houseManual: listingText(listing.houseManual),
    houseRules: listingText(listing.houseRules),
    wifiUsername: listingText(listing.wifiUsername, 500),
    wifiPassword: listingText(listing.wifiPassword, 500),
    doorSecurityCode: listingText(listing.doorSecurityCode, 500),
    checkInTimeStart: listingHour(listing.checkInTimeStart),
    checkOutTime: listingHour(listing.checkOutTime),
  }
}

export async function getGuestCharges(reservationId: string): Promise<GuestCharge[]> {
  if (isStagingReference(reservationId)) {
    const { data, error } = await guestGuideStore().from('bookings').select('total_price,deposit_amount,currency,payment_status,payment_date,payment_method')
      .eq('confirmation_code', reservationId).eq('platform', 'restnest_staging').maybeSingle()
    if (error) throw new Error('Could not read staging payment activity')
    if (!data || !['paid', 'partial'].includes(data.payment_status)) return []
    const amount = Number((data.payment_status === 'partial' ? data.deposit_amount : data.total_price) || 0)
    return [{ id: 1, reservationId, type: 'charge', title: data.payment_method === 'etransfer' ? 'Staging e-transfer' : 'RestNest staging payment', currency: data.currency || 'CAD',
      paymentMethod: data.payment_method === 'stripe_test' ? 'Stripe Sandbox' : data.payment_method === 'etransfer' ? 'Interac e-transfer' : 'Staging simulation', amount, capturedAmount: amount,
      status: 'successful', chargeDate: data.payment_date ?? null, paymentProvider: data.payment_method === 'etransfer' ? 'Interac e-transfer' : 'staging' }]
  }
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
