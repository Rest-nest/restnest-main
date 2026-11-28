import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'
import { generateArticleFromTopic, loadSettings } from '@/lib/content/service'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const { data: settingsRow } = await auth.client
    .from('content_automation_settings')
    .select('weekly_target, generation_enabled')
    .eq('id', 'default')
    .maybeSingle()

  if (!settingsRow?.generation_enabled) {
    return NextResponse.json({ skipped: 'generation disabled', generated: 0 })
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
    return NextResponse.json({ skipped: 'weekly target met', generated: 0 })
  }

  const { data: topics } = await auth.client
    .from('content_topics')
    .select('id')
    .in('status', ['IDEA', 'PLANNED'])
    .order('created_at', { ascending: true })
    .limit(remaining)

  if (!topics || topics.length === 0) {
    return NextResponse.json({ skipped: 'no eligible topics', generated: 0 })
  }

  const settings = await loadSettings(auth.client)
  const results: Array<{ topicId: string; articleId?: string; error?: string }> = []
  for (const topic of topics) {
    try {
      const result = await generateArticleFromTopic(auth.client, topic.id, settings)
      results.push({ topicId: topic.id, articleId: result.articleId })
    } catch (error) {
      results.push({ topicId: topic.id, error: error instanceof Error ? error.message : 'Generation failed' })
    }
  }

  return NextResponse.json({ generated: results.filter((r) => r.articleId).length, results })
}
