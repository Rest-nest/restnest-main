import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/server/admin'
import { validateConsentPayload } from '@/lib/analytics/validation'

export const runtime = 'nodejs'

const RATE_LIMIT = 10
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
  if (!origin) return true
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

  const validated = validateConsentPayload(body)
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400, headers })
  }
  if (rateLimited(validated.value.visitorId)) {
    return NextResponse.json({ error: 'Too many consent updates' }, { status: 429, headers })
  }

  const supabase = createServiceClient()
  if (!supabase) {
    return NextResponse.json({ error: 'Consent storage is not configured' }, { status: 503, headers })
  }

  const now = new Date().toISOString()
  const { error } = await supabase.from('analytics_consent').upsert({
    consent_identifier: validated.value.visitorId,
    consent_categories: { analytics: validated.value.analytics },
    policy_version: validated.value.policyVersion,
    consented_at: validated.value.analytics ? now : null,
    updated_at: now,
  }, { onConflict: 'consent_identifier' })

  if (error) {
    return NextResponse.json({ error: 'Could not record consent' }, { status: 500, headers })
  }

  return NextResponse.json({ ok: true, policyVersion: validated.value.policyVersion }, { status: 202, headers })
}
