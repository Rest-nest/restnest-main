import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const { id } = await context.params
  const { data, error } = await auth.client
    .from('content_articles')
    .select(`
      id, title, slug, excerpt, body, status, source_type, language,
      meta_title, meta_description, target_keyword, supporting_keywords,
      topic_id, approved_by, approved_at, published_at, blog_post_id,
      scheduled_at, updated_at, image_license,
      content_generation_jobs (provider, model, status),
      content_topics (title, target_keyword),
      content_reviews (status, comments, reviewed_at),
      content_article_revisions (revision_number, change_summary, created_at)
    `)
    .eq('id', id)
    .single()

  if (error || !data) {
    return NextResponse.json({ error: 'Article not found' }, { status: 404 })
  }

  return NextResponse.json({ article: data })
}
