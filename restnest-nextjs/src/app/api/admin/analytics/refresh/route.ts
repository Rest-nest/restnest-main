import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  let body: { startDate?: string; endDate?: string } = {}
  try {
    body = await request.json()
  } catch {
    // Empty body uses the default 30-day window.
  }

  const endDate = body.endDate && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate)
    ? body.endDate
    : new Date().toISOString().slice(0, 10)
  const startDate = body.startDate && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate)
    ? body.startDate
    : new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const { data, error } = await auth.client.rpc('refresh_analytics_daily_aggregates', {
    p_start: startDate,
    p_end: endDate,
  })

  if (error) {
    return NextResponse.json({ error: 'Aggregate refresh failed', detail: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, startDate, endDate, rows: data })
}
