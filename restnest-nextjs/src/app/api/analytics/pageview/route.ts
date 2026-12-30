import { CONSENT_POLICY_VERSION } from '@/lib/analytics/consent'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import {
  buildPageViewRow,
  intersectColumns,
  isBot,
  publicPagePath,
  referrerOrigin,
  PAGE_VIEW_COLUMNS,
} from '@/lib/analytics-track'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('analytics pageview: Supabase service client unconfigured')
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Best effort only. A duration update must never count as a second visit.
export async function POST(request: NextRequest) {
  const empty = () => new NextResponse(null, { status: 204 })
  if (process.env.NEXT_PUBLIC_FIRST_PARTY_ANALYTICS_ENABLED !== 'true') return empty()
  const origin = request.headers.get('origin')
  const allowed = (process.env.ANALYTICS_ALLOWED_ORIGINS || '').split(',').map(s => s.trim())
  if (!origin || (origin !== request.nextUrl.origin && !allowed.includes(origin))) return empty()
  if (isBot(request.headers.get('user-agent')) ||
      !request.headers.get('content-type')?.startsWith('application/json') ||
      Number(request.headers.get('content-length') ?? Infinity) > 8192) return empty()

  try {
    const body = await request.json().catch(() => null)
    if (body?.consent?.analytics !== true || body.consent.policyVersion !== CONSENT_POLICY_VERSION) return empty()
    const path = publicPagePath(body.page_path)
    if (!path || ![body.id, body.session_id, body.visitor_id].every(id => typeof id === 'string' && uuid.test(id))) return empty()
    const row = buildPageViewRow({ ...body, page_path: path, referrer: referrerOrigin(body.referrer) }, {
      country: request.headers.get('cf-ipcountry'),
      city: request.headers.get('cf-ipcity'),
    })
    if (!row) return empty()
    const table = getServiceClient().from('page_views')
    const { error } = row.duration_seconds === null
      ? await table.insert({ id: body.id, ...intersectColumns(row, PAGE_VIEW_COLUMNS) })
      : await table.update({ duration_seconds: Math.min(row.duration_seconds, 86400) })
          .eq('id', body.id).eq('visitor_id', row.visitor_id).eq('session_id', row.session_id).eq('page_path', path)
    if (error) console.error('Page view write failed', error.code)
  } catch {
    console.error('Page view recorder unavailable')
  }
  return empty()
}
