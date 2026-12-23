import { generateArticleFromTopic, loadSettings } from '../content/service.ts'
import type { HandlerInput, HandlerResult } from '../http.ts'

export async function generateDraftForTopic({ auth, body }: HandlerInput): Promise<HandlerResult> {
  const topicId = typeof body.topicId === 'string' ? body.topicId : ''
  if (!topicId) return { status: 400, body: { error: 'topicId is required' } }

  try {
    const settings = await loadSettings(auth.client)
    const result = await generateArticleFromTopic(auth.client, topicId, settings)
    return { status: 201, body: result }
  } catch (error) {
    return {
      status: 500,
      body: { error: error instanceof Error ? error.message : 'Generation failed' },
    }
  }
}

export async function generateWeekly({ auth }: HandlerInput): Promise<HandlerResult> {
  const { data: settingsRow } = await auth.client
    .from('content_automation_settings')
    .select('weekly_target, generation_enabled')
    .eq('id', 'default')
    .maybeSingle()

  if (!settingsRow?.generation_enabled) {
    return { body: { skipped: 'generation disabled', generated: 0 } }
  }

  const weekStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { count } = await auth.client
    .from('content_articles')
    .select('id', { count: 'exact', head: true })
    .eq('source_type', 'automation')
    .gte('created_at', weekStart)

  const target = Number(settingsRow.weekly_target || 5)
  const remaining = Math.max(0, target - Number(count || 0))
  if (remaining === 0) {
    return { body: { skipped: 'weekly target met', generated: 0 } }
  }

  const { data: topics } = await auth.client
    .from('content_topics')
    .select('id')
    .in('status', ['IDEA', 'PLANNED'])
    .order('created_at', { ascending: true })
    .limit(remaining)

  if (!topics || topics.length === 0) {
    return { body: { skipped: 'no eligible topics', generated: 0 } }
  }

  const settings = await loadSettings(auth.client)
  const results: Array<{ topicId: string; articleId?: string; error?: string }> = []
  for (const topic of topics) {
    try {
      const result = await generateArticleFromTopic(auth.client, topic.id, settings)
      results.push({ topicId: topic.id, articleId: result.articleId })
    } catch (error) {
      results.push({
        topicId: topic.id,
        error: error instanceof Error ? error.message : 'Generation failed',
      })
    }
  }

  return { body: { generated: results.filter((result) => result.articleId).length, results } }
}
