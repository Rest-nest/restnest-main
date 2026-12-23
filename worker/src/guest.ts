const GUEST_COOKIE = 'restnest_guest_session'
const CODE_LIFETIME_SECONDS = 10 * 60
const SESSION_LIFETIME_SECONDS = 12 * 60 * 60
const GUEST_PROPERTY_TIME_ZONE = 'America/Vancouver'

export { GUEST_COOKIE, CODE_LIFETIME_SECONDS, SESSION_LIFETIME_SECONDS }

function textEncoder() {
  return new TextEncoder()
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder().encode(value))
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function newCode(): string {
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000
  return String(value).padStart(6, '0')
}

export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export async function codeHash(challengeId: string, code: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', textEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder().encode(`${challengeId}:${code}`))
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function validDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value
}

function localParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const read = (name: string) => Number(parts.find((part) => part.type === name)?.value)
  return { year: read('year'), month: read('month'), day: read('day'), hour: read('hour') }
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
  return result.year === year && result.month === month && result.day === day && result.hour === hour ? new Date(candidate) : null
}

function reservationUtcHourToLocal(date: string | null | undefined, utcHour: number | null | undefined): number | null {
  if (!date || !validDateOnly(date) || !Number.isInteger(utcHour) || utcHour! < 0 || utcHour! > 23) return null
  const [year, month, day] = date.split('-').map(Number)
  for (const dayOffset of [-1, 0, 1]) {
    const parts = localParts(new Date(Date.UTC(year, month - 1, day + dayOffset, utcHour!)), GUEST_PROPERTY_TIME_ZONE)
    if (`${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}` === date) return parts.hour
  }
  return null
}

function stayAccessExpiresAt(departureDate: string | null | undefined, checkOutHour: number | null | undefined, datesUnspecified: number | null | undefined): Date | null {
  if (datesUnspecified === 1 || checkOutHour == null) return null
  return localHourToUtc(departureDate ?? '', checkOutHour, GUEST_PROPERTY_TIME_ZONE)
}

interface GuestReservation {
  id: number
  reservationId?: string | null
  confirmationCode?: string | null
  guestEmail?: string | null
  status?: string | null
  departureDate?: string | null
  checkOutTime?: number | null
  isDatesUnspecified?: number | null
  listingMapId?: number | null
}

const HISTORY_STATUSES = new Set(['new', 'modified', 'cancelled'])

function bookingMatchesIdentity(booking: GuestReservation, email: string, number: string): boolean {
  const normalizedEmail = email.trim().toLowerCase()
  const normalizedNumber = number.trim().toLowerCase()
  if (!normalizedEmail || !normalizedNumber || !['new', 'modified'].includes(booking.status ?? '')) return false
  return booking.guestEmail?.trim().toLowerCase() === normalizedEmail
    && [booking.id, booking.reservationId, booking.confirmationCode].some((value) => value != null && String(value).trim().toLowerCase() === normalizedNumber)
}

let tokenCache: { value: string; expiresAt: number } | null = null

export async function hostawayAccessToken(env: Env): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 300_000) return tokenCache.value
  const id = env.HOSTAWAY_CLIENT_ID
  const secret = env.HOSTAWAY_CLIENT_SECRET
  if (!id || !secret) throw new Error('Hostaway server credentials are missing')
  const response = await fetch('https://api.hostaway.com/v1/accessTokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret, scope: 'general' }),
  })
  if (!response.ok) throw new Error('Hostaway authentication failed')
  const data = await response.json() as { access_token?: string; expires_in?: number }
  if (!data.access_token) throw new Error('Hostaway token is missing')
  tokenCache = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 }
  return data.access_token
}

async function hostawayGet<T>(env: Env, path: string): Promise<T> {
  const token = await hostawayAccessToken(env)
  const response = await fetch(`https://api.hostaway.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Hostaway request failed (${response.status})`)
  const data = await response.json() as { result?: T }
  if (!data.result) throw new Error('Hostaway returned no result')
  return data.result
}

async function stayIsCurrent(env: Env, reservation: GuestReservation): Promise<boolean> {
  if (reservation.isDatesUnspecified === 1 || !reservation.departureDate) return false
  let checkOutHour = reservationUtcHourToLocal(reservation.departureDate, reservation.checkOutTime)
  if (reservation.checkOutTime != null && checkOutHour == null) return false
  if (!Number.isInteger(checkOutHour)) {
    if (!reservation.listingMapId) return false
    try {
      const listing = await hostawayGet<{ checkOutTime?: number | null }>(env, `listings/${reservation.listingMapId}`)
      checkOutHour = listing.checkOutTime ?? null
    } catch {
      return false
    }
  }
  const expiry = stayAccessExpiresAt(reservation.departureDate, checkOutHour, reservation.isDatesUnspecified)
  if (!expiry) return false
  const checkoutHours = 0
  return Date.now() < expiry.getTime() + checkoutHours * 60 * 60 * 1000
}

export async function findGuestReservation(env: Env, email: string, number?: string): Promise<GuestReservation | null> {
  const normalizedEmail = email.trim().toLowerCase()
  if (!number) {
    let emailCursor: number | null = null
    let historicalBooking: GuestReservation | null = null
    for (let page = 0; page < 5; page++) {
      const params = new URLSearchParams({ guestEmail: email, limit: '100' })
      if (emailCursor) params.set('afterId', String(emailCursor))
      const reservations = await hostawayGet<GuestReservation[]>(env, `reservations?${params}`)
      for (const reservation of reservations) {
        if (reservation.guestEmail?.trim().toLowerCase() !== normalizedEmail) continue
        if (!HISTORY_STATUSES.has(reservation.status ?? '') && !bookingMatchesIdentity(reservation, email, String(reservation.id))) continue
        if (reservation.status !== 'cancelled' && await stayIsCurrent(env, reservation)) return reservation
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
      const reservation = await hostawayGet<GuestReservation>(env, `reservations/${number}`)
      if (reservation.guestEmail?.trim().toLowerCase() === normalizedEmail && (HISTORY_STATUSES.has(reservation.status ?? '') || bookingMatchesIdentity(reservation, email, number))) {
        if (await stayIsCurrent(env, reservation)) return reservation
      }
    } catch (error) {
      if (!(error instanceof Error) || !/\((403|404)\)/.test(error.message)) throw error
    }
  }

  let afterId: number | null = null
  for (let page = 0; page < 5; page++) {
    const params = new URLSearchParams({ guestEmail: email, limit: '100' })
    if (afterId) params.set('afterId', String(afterId))
    const reservations = await hostawayGet<GuestReservation[]>(env, `reservations?${params}`)
    const found = reservations.find((reservation) => bookingMatchesIdentity(reservation, email, number))
    if (found && (HISTORY_STATUSES.has(found.status ?? '') || bookingMatchesIdentity(found, email, number)) && await stayIsCurrent(env, found)) {
      return found
    }
    if (reservations.length < 100) break
    afterId = reservations[reservations.length - 1]?.id ?? null
    if (!afterId) break
  }
  return null
}

export async function getVerifiedReservation(env: Env, id: string, email: string): Promise<GuestReservation | null> {
  const reservation = await hostawayGet<GuestReservation>(env, `reservations/${encodeURIComponent(id)}`)
  const owned = reservation.guestEmail?.trim().toLowerCase() === email.trim().toLowerCase()
  return owned && (HISTORY_STATUSES.has(reservation.status ?? '') || bookingMatchesIdentity(reservation, email, id)) ? reservation : null
}

export async function sendGuestCode(env: Env, to: string, code: string): Promise<void> {
  const provider = env.GUEST_PORTAL_EMAIL_PROVIDER ?? 'mailgun'
  const sender = env.GUEST_PORTAL_FROM_EMAIL
  const subject = 'Your RestNest verification code'
  const text = `Your RestNest verification code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`
  const html = `<p>Your RestNest verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`
  if (provider === 'resend') {
    const key = env.RESEND_API_KEY
    if (!key || !sender) throw new Error('Guest portal email delivery is not configured')
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: sender, to: [to], subject, text, html }),
    })
    if (!response.ok) throw new Error('Verification email delivery failed')
    return
  }
  if (provider !== 'mailgun') throw new Error('Guest portal email provider is not supported')
  const apiKey = env.MAILGUN_API_KEY
  const domain = env.MAILGUN_DOMAIN
  const from = env.GUEST_PORTAL_FROM_EMAIL
  if (!apiKey || !domain || !from) throw new Error('Guest portal email delivery is not configured')
  const region = env.MAILGUN_REGION === 'EU' ? 'api.eu.mailgun.net' : 'api.mailgun.net'
  const body = new FormData()
  body.set('from', from)
  body.set('to', to)
  body.set('subject', subject)
  body.set('text', text)
  body.set('html', html)
  const response = await fetch(`https://${region}/v3/${encodeURIComponent(domain)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`api:${apiKey}`)}` },
    body,
  })
  if (!response.ok) throw new Error('Verification email delivery failed')
}
