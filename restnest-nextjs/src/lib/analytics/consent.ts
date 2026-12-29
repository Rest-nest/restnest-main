// Browser-side consent state for first-party and third-party analytics.
// Nothing is collected until the visitor makes an explicit choice. The policy
// version is duplicated deliberately in validation.ts so the server can reject
// stale decisions; validation.test.mjs asserts the two constants stay equal.

export const CONSENT_STORAGE_KEY = 'restnest_consent'
export const CONSENT_POLICY_VERSION = '2026-11-28'
export const CONSENT_EVENT = 'restnest:consent'

export type AnalyticsConsent = {
  analytics: boolean
  policyVersion: string
  updatedAt: string
}

export function readConsent(): AnalyticsConsent | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const value = parsed as Partial<AnalyticsConsent>
    if (typeof value.analytics !== 'boolean' || typeof value.policyVersion !== 'string' || typeof value.updatedAt !== 'string') {
      return null
    }
    return value as AnalyticsConsent
  } catch {
    return null
  }
}

export function hasConsentDecision(): boolean {
  return readConsent()?.policyVersion === CONSENT_POLICY_VERSION
}

export function hasAnalyticsConsent(): boolean {
  const consent = readConsent()
  return consent?.analytics === true && consent.policyVersion === CONSENT_POLICY_VERSION
}

export function setAnalyticsConsent(granted: boolean): AnalyticsConsent {
  const consent: AnalyticsConsent = {
    analytics: granted,
    policyVersion: CONSENT_POLICY_VERSION,
    updatedAt: new Date().toISOString(),
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent))
    } catch {
      // A blocked storage API must not prevent the current page from respecting
      // the choice; the banner closes and no events are sent.
    }
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: consent }))
  }
  return consent
}
