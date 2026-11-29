import type { HandlerInput, HandlerResult } from '../http.ts'

export async function getSettings({ auth }: HandlerInput): Promise<HandlerResult> {
  const { data, error } = await auth.client
    .from('content_automation_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle()

  if (error) return { status: 500, body: { error: 'Could not load settings' } }
  return { body: { settings: data || null } }
}

export async function updateSettings({ auth, body }: HandlerInput): Promise<HandlerResult> {
  if (body.approval_required === false) {
    return {
      status: 409,
      body: { error: 'ADR-004 requires approval to stay enabled' },
    }
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    updated_by: auth.user.id,
  }
  const stringArray = (value: unknown) => Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').slice(0, 30)
    : undefined

  if (typeof body.weekly_target === 'number') {
    updates.weekly_target = Math.min(50, Math.max(0, Math.floor(body.weekly_target)))
  }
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

  if (error) return { status: 500, body: { error: 'Could not update settings' } }
  return { body: { settings: data } }
}
