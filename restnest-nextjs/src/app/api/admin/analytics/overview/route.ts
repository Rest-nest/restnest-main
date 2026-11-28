import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'

export const runtime = 'nodejs'

function validDate(value: string | null, fallback: string): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return fallback
  return value
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const today = new Date().toISOString().slice(0, 10)
  const thirtyDaysAgo = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const startDate = validDate(request.nextUrl.searchParams.get('from'), thirtyDaysAgo)
  const endDate = validDate(request.nextUrl.searchParams.get('to'), today)

  const { data: aggregates, error: aggregateError } = await auth.client
    .from('analytics_daily_aggregates')
    .select('date, dimension_type, dimension_key, metric_name, metric_value')
    .gte('date', startDate)
    .lte('date', endDate)
    .order('date', { ascending: true })

  if (aggregateError) {
    return NextResponse.json({ error: 'Could not read analytics aggregates' }, { status: 500 })
  }

  const rows = aggregates || []
  const sum = (predicate: (row: (typeof rows)[number]) => boolean) =>
    rows.filter(predicate).reduce((total, row) => total + Number(row.metric_value || 0), 0)

  const top = (dimensionType: string, limit = 10) => {
    const totals = new Map<string, number>()
    rows
      .filter((row) => row.dimension_type === dimensionType && row.metric_name === 'events' || row.dimension_type === dimensionType && row.metric_name === 'views')
      .forEach((row) => totals.set(row.dimension_key, (totals.get(row.dimension_key) || 0) + Number(row.metric_value || 0)))
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([key, value]) => ({ key, value }))
  }

  const { data: integrations } = await auth.client
    .from('analytics_integrations')
    .select('provider, status, last_sync_at, last_success_at, last_error')
    .order('provider')

  const { data: syncJobs } = await auth.client
    .from('analytics_sync_jobs')
    .select('id, provider, status, started_at, completed_at, last_error')
    .order('started_at', { ascending: false })
    .limit(10)

  return NextResponse.json({
    range: { startDate, endDate },
    firstParty: {
      events: sum((row) => row.dimension_type === 'event' && row.metric_name === 'events'),
      uniqueVisitors: sum((row) => row.dimension_type === 'event' && row.metric_name === 'unique_visitors'),
      pageViews: sum((row) => row.dimension_type === 'page' && row.metric_name === 'views'),
      topEvents: top('event'),
      topPages: top('page'),
      sources: top('source'),
    },
    thirdParty: {
      metrics: rows
        .filter((row) => row.dimension_type === 'integration')
        .map((row) => ({ provider: row.dimension_key, name: row.metric_name, value: Number(row.metric_value) })),
      note: 'Third-party metrics are provider-labelled and are never added to first-party totals.',
    },
    integrations: integrations || [],
    syncJobs: syncJobs || [],
  })
}
