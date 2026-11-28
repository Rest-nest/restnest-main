// Browser-side first-party collector. Disabled unless explicitly enabled so
// local builds, CI and staging cannot emit events unexpectedly.

type ExtraFields = {
  referrer?: string | null
  source?: string | null
  medium?: string | null
  campaign?: string | null
  propertyId?: string | null
  articleId?: string | null
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function getVisitorId(): string {
  if (typeof window === 'undefined') return 'server'
  try {
    const existing = window.localStorage.getItem('restnest_visitor_id')
    if (existing) return existing
    const created = randomId()
    window.localStorage.setItem('restnest_visitor_id', created)
    return created
  } catch {
    return randomId()
  }
}

export function getSessionId(): string {
  if (typeof window === 'undefined') return 'server'
  try {
    const existing = window.sessionStorage.getItem('restnest_session_id')
    if (existing) return existing
    const created = randomId()
    window.sessionStorage.setItem('restnest_session_id', created)
    return created
  } catch {
    return randomId()
  }
}

function readConsent(): Record<string, unknown> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem('restnest_consent')
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function sendFirstPartyEvent(
  eventName: string,
  properties: Record<string, unknown> = {},
  extra: ExtraFields = {}
): void {
  if (typeof window === 'undefined') return
  if (process.env.NEXT_PUBLIC_FIRST_PARTY_ANALYTICS_ENABLED !== 'true') return

  const body = {
    eventName,
    eventVersion: 1,
    occurredAt: new Date().toISOString(),
    visitorId: getVisitorId(),
    sessionId: getSessionId(),
    pagePath: window.location.pathname,
    referrer: extra.referrer ?? document.referrer ?? null,
    source: extra.source ?? null,
    medium: extra.medium ?? null,
    campaign: extra.campaign ?? null,
    propertyId: extra.propertyId ?? null,
    articleId: extra.articleId ?? null,
    properties,
    consent: readConsent(),
  }

  try {
    void fetch('/api/analytics/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: 'same-origin',
    })
  } catch {
    // Analytics must never break the page.
  }
}
