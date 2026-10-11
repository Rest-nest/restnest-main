import 'server-only'
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto'
import { NextRequest } from 'next/server'
import { guestPortalStore } from './store'

export const GUEST_COOKIE = 'restnest_guest_session'
export const CODE_LIFETIME_SECONDS = 10 * 60
export const SESSION_LIFETIME_SECONDS = 12 * 60 * 60

export function hashValue(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

export function codeHash(challengeId: string, code: string): string {
  const secret = process.env.GUEST_PORTAL_OTP_SECRET
  if (!secret || secret.length < 32) throw new Error('Guest portal OTP secret is missing or too short')
  return createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex')
}

export function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (!origin || !host) return false
  try {
    const parsed = new URL(origin)
    const configuredOrigin = process.env.GUEST_PORTAL_ORIGIN
    if (configuredOrigin) return parsed.origin === configuredOrigin
    return parsed.host === host && (process.env.NODE_ENV !== 'production' || parsed.protocol === 'https:')
  } catch {
    return false
  }
}

export function noStoreHeaders(): HeadersInit {
  return { 'Cache-Control': 'no-store', 'Pragma': 'no-cache' }
}

export async function allowAttempt(value: string, max: number, window: string): Promise<boolean> {
  const { data, error } = await guestPortalStore().rpc('allow_guest_login_attempt', {
    identifier_hash: hashValue(value), maximum_attempts: max, window_duration: window,
  })
  if (error) throw error
  return data === true
}

export async function guestSession(request: NextRequest): Promise<{ email: string; reservationId: string; expiresAt: string } | null> {
  const raw = request.cookies.get(GUEST_COOKIE)?.value
  if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return null
  const { data, error } = await guestPortalStore()
    .from('guest_login_sessions')
    .select('email,reservation_id,expires_at,revoked_at')
    .eq('token_hash', hashValue(raw))
    .maybeSingle()
  if (error) throw error
  if (!data || data.revoked_at || new Date(data.expires_at).getTime() <= Date.now()) return null
  return { email: data.email, reservationId: data.reservation_id, expiresAt: data.expires_at }
}

export function clientIp(request: NextRequest): string {
  // The deployment proxy sets x-forwarded-for. Never use this alone for identity.
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}
