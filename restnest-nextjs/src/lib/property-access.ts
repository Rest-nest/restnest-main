import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

export const PROPERTY_ACCESS_LIFETIME_SECONDS = 12 * 60 * 60

export function propertyAccessStore() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) throw new Error('Property access database credentials are missing')

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
export function propertyAccessCookieName(propertyId: string): string {
  return `restnest_property_${propertyId.replaceAll('-', '')}`
}

export function newPropertyAccessToken(): string {
  return randomBytes(32).toString('base64url')
}

export function propertyAccessTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function allowPropertyAccessAttempt(identifier: string): Promise<boolean> {
  const { data, error } = await propertyAccessStore().rpc('allow_property_access_attempt', {
    submitted_identifier_hash: createHash('sha256').update(identifier).digest('hex'),
    maximum_attempts: 12,
    window_seconds: 15 * 60,
  })
  if (error) throw error
  return data === true
}

export async function hasPropertyAccess(propertyId: string, token?: string): Promise<boolean> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false

  const { data, error } = await propertyAccessStore()
    .from('property_access_sessions')
    .select('property_id,expires_at')
    .eq('token_hash', propertyAccessTokenHash(token))
    .eq('property_id', propertyId)
    .maybeSingle()

  if (error) throw error
  return Boolean(data && new Date(data.expires_at).getTime() > Date.now())
}
