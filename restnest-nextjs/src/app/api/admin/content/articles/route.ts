import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const { data, error } = await auth.client
    .from('content_articles')
    .select(`
      id, title, slug, status, source_type, language, created_at, updated_at,
      approved_by, approved_at, published_at, blog_post_id,
      generated_by_job_id, content_generation_jobs (provider, model, status),
      content_topics (title, target_keyword),
      content_reviews (status, reviewed_at)
    `)
    .order('updated_at', { ascending: false })
    .limit(100)

  if (error) return NextResponse.json({ error: 'Could not load articles' }, { status: 500 })
  return NextResponse.json({ articles: data || [] })
}
