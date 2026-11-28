import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/server/admin'
import { assertTransition, type ContentState } from '@/lib/content/state-machine'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

type ArticleRow = {
  id: string
  title: string
  slug: string
  body: string
  status: ContentState
  approved_by: string | null
  approved_at: string | null
  blog_post_id: string | null
  published_at: string | null
}

const ACTIONS = new Set(['submit', 'request_revision', 'reject', 'revise', 'approve', 'schedule', 'publish'])

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const { id } = await context.params
  let body: { action?: string; comments?: string; title?: string; body?: string; scheduledAt?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }
  if (!body.action || !ACTIONS.has(body.action)) {
    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 })
  }

  const { data: articleData, error: articleError } = await auth.client
    .from('content_articles')
    .select('id, title, slug, body, status, approved_by, approved_at, blog_post_id, published_at')
    .eq('id', id)
    .single()

  if (articleError || !articleData) {
    return NextResponse.json({ error: 'Article not found' }, { status: 404 })
  }
  const article = articleData as ArticleRow

  const { data: settings } = await auth.client
    .from('content_automation_settings')
    .select('approval_required')
    .eq('id', 'default')
    .maybeSingle()

  if (settings?.approval_required === false) {
    return NextResponse.json({ error: 'ADR-004 requires human approval; settings cannot disable it' }, { status: 409 })
  }

  const action = body.action
  const actor = action === 'submit' || action === 'schedule' ? 'automation' : 'human'
  const hasApproval = Boolean(article.approved_by && article.approved_at)
  const reviewerId = actor === 'human' ? auth.user.id : null
  const now = new Date().toISOString()
  let to: ContentState = article.status
  const updates: Record<string, unknown> = { updated_at: now }

  try {
    if (action === 'submit') {
      if (article.status === 'DRAFT') {
        assertTransition('DRAFT', 'VALIDATING', 'automation')
        assertTransition('VALIDATING', 'READY_FOR_REVIEW', 'automation')
      } else if (article.status === 'VALIDATING') {
        assertTransition('VALIDATING', 'READY_FOR_REVIEW', 'automation')
      } else {
        throw new Error('Only DRAFT or VALIDATING articles can be submitted for review')
      }
      to = 'READY_FOR_REVIEW'
    } else if (action === 'request_revision') {
      assertTransition(article.status, 'REVISION_REQUESTED', 'human', { reviewerId })
      to = 'REVISION_REQUESTED'
      await auth.client.from('content_reviews').insert({
        article_id: id,
        reviewer_id: reviewerId,
        status: 'revision_requested',
        comments: body.comments || null,
      })
    } else if (action === 'reject') {
      assertTransition(article.status, 'REJECTED', 'human', { reviewerId })
      to = 'REJECTED'
      await auth.client.from('content_reviews').insert({
        article_id: id,
        reviewer_id: reviewerId,
        status: 'rejected',
        comments: body.comments || null,
      })
    } else if (action === 'revise') {
      assertTransition(article.status, 'DRAFT', 'human', { reviewerId })
      to = 'DRAFT'
      if (body.title?.trim() || body.body?.trim()) {
        const { data: revisions } = await auth.client
          .from('content_article_revisions')
          .select('revision_number')
          .eq('article_id', id)
          .order('revision_number', { ascending: false })
          .limit(1)
        const next = Number(revisions?.[0]?.revision_number || 0) + 1
        updates.title = body.title?.trim() || article.title
        updates.body = body.body || article.body
        await auth.client.from('content_article_revisions').insert({
          article_id: id,
          revision_number: next,
          title: updates.title,
          body: updates.body,
          editor_id: reviewerId,
          change_summary: body.comments || 'Human revision',
        })
      }
    } else if (action === 'approve') {
      assertTransition(article.status, 'APPROVED', 'human', { reviewerId })
      to = 'APPROVED'
      updates.approved_by = reviewerId
      updates.approved_at = now
      await auth.client.from('content_reviews').insert({
        article_id: id,
        reviewer_id: reviewerId,
        status: 'approved',
        comments: body.comments || null,
      })
    } else if (action === 'schedule') {
      assertTransition(article.status, 'SCHEDULED', 'automation', { hasApproval })
      to = 'SCHEDULED'
      updates.scheduled_at = body.scheduledAt && !Number.isNaN(Date.parse(body.scheduledAt))
        ? new Date(body.scheduledAt).toISOString()
        : now
    } else if (action === 'publish') {
      if (!hasApproval) {
        return NextResponse.json({ error: 'Article has no human approval' }, { status: 409 })
      }
      if (article.status === 'APPROVED') {
        assertTransition('APPROVED', 'SCHEDULED', 'human', { hasApproval })
      }
      assertTransition(article.status === 'APPROVED' ? 'SCHEDULED' : article.status, 'PUBLISHED', 'human', { hasApproval })
      to = 'PUBLISHED'
      updates.published_at = now

      if (!article.blog_post_id) {
        return NextResponse.json({ error: 'Article is not linked to a blog_posts row' }, { status: 409 })
      }

      const { error: blogError } = await auth.client
        .from('blog_posts')
        .update({
          title: updates.title || article.title,
          content: updates.body || article.body,
          status: 'Published',
          publish_date: now.slice(0, 10),
          updated_at: now,
        })
        .eq('id', article.blog_post_id)

      if (blogError) {
        return NextResponse.json({ error: 'Could not publish blog post' }, { status: 500 })
      }

      await auth.client.from('content_publication_jobs').insert({
        article_id: id,
        scheduled_at: now,
        status: 'success',
        attempts: 1,
        published_at: now,
        idempotency_key: `publish-${id}-${now}`,
      })

      revalidatePath('/blog')
      revalidatePath(`/blog/${article.slug}`)
    }

    updates.status = to
    const { error: updateError } = await auth.client
      .from('content_articles')
      .update(updates)
      .eq('id', id)

    if (updateError) {
      return NextResponse.json({ error: 'Could not update article' }, { status: 500 })
    }

    return NextResponse.json({ ok: true, articleId: id, status: to, actor })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Transition failed' },
      { status: 409 }
    )
  }
}
