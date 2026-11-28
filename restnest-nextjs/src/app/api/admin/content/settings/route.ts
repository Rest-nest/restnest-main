import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const { data, error } = await auth.client
    .from('content_automation_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle()

  if (error) return NextResponse.json({ error: 'Could not load settings' }, { status: 500 })
  return NextResponse.json({ settings: data || null })
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (body.approval_required === false) {
    return NextResponse.json({ error: 'ADR-004 requires approval to stay enabled' }, { status: 409 })
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: auth.user.id }
  const stringArray = (value: unknown) => Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').slice(0, 30)
    : undefined

  if (typeof body.weekly_target === 'number') updates.weekly_target = Math.min(50, Math.max(0, Math.floor(body.weekly_target)))
  if (typeof body.generation_enabled === 'boolean') updates.generation_enabled = body.generation_enabled
  if (typeof body.default_language === 'string') updates.default_language = body.default_language.slice(0, 20)
  if (typeof body.brand_voice === 'string') updates.brand_voice = body.brand_voice.slice(0, 2000)
  if (typeof body.image_license === 'string') updates.image_license = body.image_license.slice(0, 500)
  if (typeof body.cost_limit === 'number') updates.cost_limit = Math.max(0, body.cost_limit)
  const categories = stringArray(body.preferred_categories)
  const domains = stringArray(body.approved_source_domains)
  if (categories) updates.preferred_categories = categories
  if (domains) updates.approved_source_domains = domains

  const { data, error } = await auth.client
    .from('content_automation_settings')
    .update(updates)
    .eq('id', 'default')
    .select('*')
    .single()

  if (error) return NextResponse.json({ error: 'Could not update settings' }, { status: 500 })
  return NextResponse.json({ settings: data })
}
