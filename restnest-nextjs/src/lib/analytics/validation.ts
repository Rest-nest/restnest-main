// Validation and privacy filtering for the public first-party event endpoint.
// Kept free of Next.js/Supabase imports so it can be unit tested directly.

import { createHash } from 'node:crypto'

export const FIRST_PARTY_EVENTS = [
  'page_view',
  'property_view',
  'experience_view',
  'content_view',
  'search',
  'availability_search',
  'booking_click',
  'booking_started',
  'inquiry_start',
  'inquiry_submit',
  'booking_confirmed',
  'content_cta_click',
  'gallery_viewed',
  'phone_click',
  'email_click',
] as const

export type FirstPartyEventName = (typeof FIRST_PARTY_EVENTS)[number]

// Keep in sync with CONSENT_POLICY_VERSION in consent.ts; the test suite asserts this.
export const ANALYTICS_CONSENT_POLICY_VERSION = '2026-11-28'

export interface FirstPartyEventInput {
  eventName: FirstPartyEventName
  eventVersion: number
  occurredAt: string
  visitorId: string
  sessionId: string
  pagePath: string
  referrer?: string | null
  source?: string | null
  medium?: string | null
  campaign?: string | null
  propertyId?: string | null
  articleId?: string | null
  properties: Record<string, unknown>
  consent: Record<string, unknown>
}

type ValidationResult =
  | { ok: true; value: FirstPartyEventInput }
  | { ok: false; error: string }

export interface ConsentDecision {
  visitorId: string
  analytics: boolean
  policyVersion: string
}

type ConsentValidationResult =
  | { ok: true; value: ConsentDecision }
  | { ok: false; error: string }

const MAX_BODY_BYTES = 8 * 1024
const MAX_STRING = 300
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/
const SAFE_PATH_RE = /^\/[a-z0-9\-/_~.%]*$/i
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PII_KEY_RE = /^(email|phone|telephone|mobile|address|full_?name|first_?name|last_?name|ip|ip_address|dob|birth)/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cleanString(value: unknown, max = MAX_STRING): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, max)
}

function sanitizeProperties(input: unknown): Record<string, unknown> {
  if (!isRecord(input)) return {}
  const output: Record<string, unknown> = {}
  for (const [rawKey, rawValue] of Object.entries(input).slice(0, 30)) {
    const key = rawKey.slice(0, 60)
    if (PII_KEY_RE.test(key)) continue
    if (typeof rawValue === 'string') {
      const value = rawValue.slice(0, MAX_STRING)
      if (EMAIL_RE.test(value) || PHONE_RE.test(value)) continue
      output[key] = value
    } else if (typeof rawValue === 'number' || typeof rawValue === 'boolean') {
      output[key] = rawValue
    } else if (rawValue === null) {
      output[key] = null
    }
  }
  return output
}

export function validateEventPayload(body: unknown): ValidationResult {
  if (!isRecord(body)) return { ok: false, error: 'Body must be an object' }
  if (JSON.stringify(body).length > MAX_BODY_BYTES) {
    return { ok: false, error: 'Payload too large' }
  }

  const eventName = body.eventName ?? body.event_name
  if (typeof eventName !== 'string' || !FIRST_PARTY_EVENTS.includes(eventName as FirstPartyEventName)) {
    return { ok: false, error: 'Unsupported eventName' }
  }

  const eventVersion = typeof body.eventVersion === 'number' ? body.eventVersion : 1
  if (!Number.isInteger(eventVersion) || eventVersion < 1 || eventVersion > 20) {
    return { ok: false, error: 'Invalid eventVersion' }
  }

  const occurredAt = cleanString(body.occurredAt)
  if (!occurredAt || Number.isNaN(Date.parse(occurredAt))) {
    return { ok: false, error: 'Invalid occurredAt' }
  }
  const ageMs = Date.now() - Date.parse(occurredAt)
  if (ageMs < -5 * 60 * 1000 || ageMs > 24 * 60 * 60 * 1000) {
    return { ok: false, error: 'occurredAt outside accepted window' }
  }

  const visitorId = cleanString(body.visitorId, 100)
  const sessionId = cleanString(body.sessionId, 100)
  if (!visitorId || !sessionId) {
    return { ok: false, error: 'visitorId and sessionId are required' }
  }

  const pagePath = cleanString(body.pagePath, 500)
  if (!pagePath || !SAFE_PATH_RE.test(pagePath)) {
    return { ok: false, error: 'Invalid pagePath' }
  }

  for (const uuidField of ['propertyId', 'articleId'] as const) {
    const value = body[uuidField]
    if (value !== undefined && value !== null && typeof value !== 'string') {
      return { ok: false, error: `Invalid ${uuidField}` }
    }
    if (typeof value === 'string' && !UUID_RE.test(value)) {
      return { ok: false, error: `Invalid ${uuidField}` }
    }
  }

  const rawConsent = isRecord(body.consent) ? body.consent : {}
  const consent: Record<string, unknown> = sanitizeProperties(rawConsent)
  // Consent control fields are not free-form properties: the PII filter would
  // drop the ISO-like policy version because it resembles a phone number.
  if (typeof rawConsent.analytics === 'boolean') consent.analytics = rawConsent.analytics
  const policyVersion = cleanString(rawConsent.policyVersion, 40)
  if (policyVersion) consent.policyVersion = policyVersion
  if (consent.analytics === false) {
    return { ok: true, value: {
      eventName: eventName as FirstPartyEventName,
      eventVersion,
      occurredAt,
      visitorId,
      sessionId,
      pagePath,
      properties: {},
      consent,
    } }
  }

  return {
    ok: true,
    value: {
      eventName: eventName as FirstPartyEventName,
      eventVersion,
      occurredAt,
      visitorId,
      sessionId,
      pagePath,
      referrer: cleanString(body.referrer, 500),
      source: cleanString(body.source, 120),
      medium: cleanString(body.medium, 120),
      campaign: cleanString(body.campaign, 120),
      propertyId: cleanString(body.propertyId, 36) ?? undefined,
      articleId: cleanString(body.articleId, 36) ?? undefined,
      properties: sanitizeProperties(body.properties),
      consent,
    },
  }
}

export function isOptedOut(value: FirstPartyEventInput): boolean {
  return value.consent.analytics === false
}

export function hasValidAnalyticsConsent(value: FirstPartyEventInput): boolean {
  return value.consent.analytics === true && value.consent.policyVersion === ANALYTICS_CONSENT_POLICY_VERSION
}

export function validateConsentPayload(body: unknown): ConsentValidationResult {
  if (!isRecord(body)) return { ok: false, error: 'Body must be an object' }

  const visitorId = cleanString(body.visitorId, 100)
  if (!visitorId) return { ok: false, error: 'visitorId is required' }
  if (typeof body.analytics !== 'boolean') return { ok: false, error: 'analytics decision must be a boolean' }

  const suppliedVersion = cleanString(body.policyVersion, 40)
  if (suppliedVersion && suppliedVersion !== ANALYTICS_CONSENT_POLICY_VERSION) {
    return { ok: false, error: 'Unsupported consent policy version' }
  }
  return {
    ok: true,
    value: { visitorId, analytics: body.analytics, policyVersion: ANALYTICS_CONSENT_POLICY_VERSION },
  }
}

/**
 * Stable key for retry deduplication. It contains no property values or PII,
 * only identifiers already stored on the event row.
 */
export function eventDeduplicationKey(value: FirstPartyEventInput): string {
  const input = [
    value.eventName,
    value.eventVersion,
    value.occurredAt,
    value.visitorId,
    value.sessionId,
    value.pagePath,
    value.propertyId ?? '',
    value.articleId ?? '',
  ].join('|')
  return createHash('sha256').update(input).digest('hex')
}
