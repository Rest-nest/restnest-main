import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'
import { syncProvider, type AnalyticsProvider } from '@/lib/server/analytics-integrations'

export const runtime = 'nodejs'

const PROVIDERS: AnalyticsProvider[] = ['ga4', 'gsc', 'meta']

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  let body: { provider?: string; startDate?: string; endDate?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (!body.provider || !PROVIDERS.includes(body.provider as AnalyticsProvider)) {
    return NextResponse.json({ error: 'Unsupported provider' }, { status: 400 })
  }
  const provider = body.provider as AnalyticsProvider

  const { data: job, error: jobError } = await auth.client
    .from('analytics_sync_jobs')
    .insert({
      provider,
      sync_type: 'daily_metrics',
      start_date: body.startDate || null,
      end_date: body.endDate || null,
      status: 'running',
      attempts: 1,
    })
    .select('id')
    .single()

  if (jobError || !job) {
    return NextResponse.json({ error: 'Could not start sync job' }, { status: 500 })
  }

  const result = await syncProvider(provider, body.startDate, body.endDate)
  const date = (body.endDate || new Date().toISOString().slice(0, 10))
  const labelPrefix = `third_party:${provider}:`

  if (result.metrics.length > 0) {
    const rows = result.metrics.map((metric) => ({
      date,
      dimension_type: 'integration',
      dimension_key: provider,
      metric_name: `${labelPrefix}${metric.name}`,
      metric_value: metric.value,
      aggregation_version: 1,
    }))
    await auth.client.from('analytics_daily_aggregates').upsert(rows, {
      onConflict: 'date,dimension_type,dimension_key,metric_name,aggregation_version',
    })
  }

  const syncStatus = result.status === 'success' ? 'success' : result.status === 'skipped' ? 'partial' : 'failed'
  await auth.client
    .from('analytics_sync_jobs')
    .update({
      status: syncStatus,
      last_error: result.error || result.detail.reason || null,
      details: result.detail,
      completed_at: new Date().toISOString(),
    })
    .eq('id', job.id)

  await auth.client
    .from('analytics_integrations')
    .upsert({
      provider,
      status: result.status === 'success' ? 'healthy' : result.status === 'skipped' ? 'not_configured' : 'error',
      last_sync_at: new Date().toISOString(),
      last_success_at: result.status === 'success' ? new Date().toISOString() : null,
      last_error: result.error || result.detail.reason || null,
      configuration: result.detail,
    }, { onConflict: 'provider' })

  return NextResponse.json(result, { status: result.status === 'failed' ? 502 : 200 })
}
