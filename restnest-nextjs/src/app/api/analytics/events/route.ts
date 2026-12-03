import { NextRequest, NextResponse } from 'next/server'
import { apiPost } from '@/lib/restnest-api'
import { eventDeduplicationKey, hasValidAnalyticsConsent, isOptedOut, validateEventPayload } from '@/lib/analytics/validation'

export const runtime = 'nodejs'

const RATE_LIMIT = 30
const RATE_WINDOW_MS = 60 * 1000
const hits = new Map<string, number[]>()

function allowedOrigins(request: NextRequest): string[] {
  const configured = (process.env.ANALYTICS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  return [...new Set([request.nextUrl.origin, ...configured])]
}

function isOriginAllowed(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return true // same-origin fetch may omit Origin; server-to-server always does
  if (allowedOrigins(request).includes(origin)) return true
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
}

function corsHeaders(request: NextRequest): Record<string, string> {
  const origin = request.headers.get('origin')
  if (!origin || !isOriginAllowed(request)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  }
}

function rateLimited(visitorId: string): boolean {
  const now = Date.now()
  const recent = (hits.get(visitorId) || []).filter((time) => now - time < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    hits.set(visitorId, recent)
    return true
  }
  recent.push(now)
  hits.set(visitorId, recent)
  return false
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) })
}

export async function POST(request: NextRequest) {
  const headers = corsHeaders(request)
  if (!isOriginAllowed(request)) {
    return NextResponse.json({ error: 'Origin not allowed' }, { status: 403, headers })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400, headers })
  }

  const validated = validateEventPayload(body)
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400, headers })
  }

  if (isOptedOut(validated.value)) {
    return NextResponse.json({ ok: true, ignored: 'analytics opt-out' }, { status: 202, headers })
  }
  if (!hasValidAnalyticsConsent(validated.value)) {
    return NextResponse.json({ ok: true, ignored: 'no current analytics consent' }, { status: 202, headers })
  }

  if (rateLimited(validated.value.visitorId)) {
    return NextResponse.json({ error: 'Too many events' }, { status: 429, headers })
  }

  const event = validated.value
  const pageView = event.eventName === 'page_view'
    ? {
        pagePath: event.pagePath,
        pageTitle: typeof event.properties.title === 'string' ? event.properties.title.slice(0, 300) : null,
        entityType: typeof event.properties.entityType === 'string' ? event.properties.entityType : null,
        entityId: typeof event.properties.entityId === 'string' ? event.properties.entityId : null,
        userAgent: (request.headers.get('user-agent') || '').slice(0, 300) || null,
      }
    : null

  try {
    const result = await apiPost<{ ok?: boolean; duplicate?: boolean }>('/api/analytics/events', {
      eventName: event.eventName,
      eventVersion: event.eventVersion,
      occurredAt: event.occurredAt,
      visitorId: event.visitorId,
      sessionId: event.sessionId,
      pagePath: event.pagePath,
      referrer: event.referrer ?? null,
      source: event.source ?? null,
      medium: event.medium ?? null,
      campaign: event.campaign ?? null,
      propertyId: event.propertyId ?? null,
      articleId: event.articleId ?? null,
      eventProperties: event.properties,
      consent: event.consent,
      deduplicationKey: eventDeduplicationKey(event),
      pageView,
    })
    if (result.duplicate) {
      return NextResponse.json({ ok: true, ignored: 'duplicate event' }, { status: 202, headers })
    }
  } catch (error) {
    console.error('Could not record analytics event:', error)
    return NextResponse.json({ error: 'Could not record event' }, { status: 500, headers })
  }

  return NextResponse.json({ ok: true }, { status: 202, headers })
}
