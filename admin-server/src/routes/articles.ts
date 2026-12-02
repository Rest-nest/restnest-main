import { assertTransition, type ContentState } from '../content/state-machine.ts'
import type { HandlerInput, HandlerResult } from '../http.ts'
import { revalidateBlog } from '../revalidation.ts'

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

type TransitionBody = {
  action?: string
  comments?: string
  title?: string
  body?: string
  scheduledAt?: string
}

const ACTIONS = new Set(['submit', 'request_revision', 'reject', 'revise', 'approve', 'schedule', 'publish'])

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export async function listArticles({ auth }: HandlerInput): Promise<HandlerResult> {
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

  if (error) return { status: 500, body: { error: 'Could not load articles' } }
  return { body: { articles: data || [] } }
}

export async function getArticle({ auth, params }: HandlerInput): Promise<HandlerResult> {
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
    .eq('id', params.id)
    .single()

  if (error || !data) return { status: 404, body: { error: 'Article not found' } }
  return { body: { article: data } }
}

export async function transitionArticle({ auth, params, body }: HandlerInput): Promise<HandlerResult> {
  const id = params.id
  const input: TransitionBody = {
    action: text(body.action),
    comments: text(body.comments),
    title: text(body.title),
    body: text(body.body),
    scheduledAt: text(body.scheduledAt),
  }
  if (!input.action || !ACTIONS.has(input.action)) {
    return { status: 400, body: { error: 'Unsupported action' } }
  }

  const { data: articleData, error: articleError } = await auth.client
    .from('content_articles')
    .select('id, title, slug, body, status, approved_by, approved_at, blog_post_id, published_at')
    .eq('id', id)
    .single()

  if (articleError || !articleData) {
    return { status: 404, body: { error: 'Article not found' } }
  }
  const article = articleData as ArticleRow

  const { data: settings } = await auth.client
    .from('content_automation_settings')
    .select('approval_required')
    .eq('id', 'default')
    .maybeSingle()

  if (settings?.approval_required === false) {
    return {
      status: 409,
      body: { error: 'ADR-004 requires human approval; settings cannot disable it' },
    }
  }

  const action = input.action
  const actor = action === 'submit' || action === 'schedule' ? 'automation' : 'human'
  const hasApproval = Boolean(article.approved_by && article.approved_at)
  const reviewerId = actor === 'human' ? auth.user.id : null
  const now = new Date().toISOString()
  let to: ContentState = article.status
  const updates: Record<string, unknown> = { updated_at: now }
  let revalidation: Awaited<ReturnType<typeof revalidateBlog>> | undefined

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
        comments: input.comments || null,
      })
    } else if (action === 'reject') {
      assertTransition(article.status, 'REJECTED', 'human', { reviewerId })
      to = 'REJECTED'
      await auth.client.from('content_reviews').insert({
        article_id: id,
        reviewer_id: reviewerId,
        status: 'rejected',
        comments: input.comments || null,
      })
    } else if (action === 'revise') {
      assertTransition(article.status, 'DRAFT', 'human', { reviewerId })
      to = 'DRAFT'
      if (input.title?.trim() || input.body?.trim()) {
        const { data: revisions } = await auth.client
          .from('content_article_revisions')
          .select('revision_number')
          .eq('article_id', id)
          .order('revision_number', { ascending: false })
          .limit(1)
        const next = Number(revisions?.[0]?.revision_number || 0) + 1
        updates.title = input.title?.trim() || article.title
        updates.body = input.body || article.body
        await auth.client.from('content_article_revisions').insert({
          article_id: id,
          revision_number: next,
          title: updates.title,
          body: updates.body,
          editor_id: reviewerId,
          change_summary: input.comments || 'Human revision',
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
        comments: input.comments || null,
      })
    } else if (action === 'schedule') {
      assertTransition(article.status, 'SCHEDULED', 'automation', { hasApproval })
      to = 'SCHEDULED'
      updates.scheduled_at = input.scheduledAt && !Number.isNaN(Date.parse(input.scheduledAt))
        ? new Date(input.scheduledAt).toISOString()
        : now
    } else if (action === 'publish') {
      if (!hasApproval) {
        return { status: 409, body: { error: 'Article has no human approval' } }
      }
      if (article.status === 'APPROVED') {
        assertTransition('APPROVED', 'SCHEDULED', 'human', { hasApproval })
      }
      assertTransition(
        article.status === 'APPROVED' ? 'SCHEDULED' : article.status,
        'PUBLISHED',
        'human',
        { hasApproval }
      )
      to = 'PUBLISHED'
      updates.published_at = now

      if (!article.blog_post_id) {
        return { status: 409, body: { error: 'Article is not linked to a blog_posts row' } }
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
        return { status: 500, body: { error: 'Could not publish blog post' } }
      }

      await auth.client.from('content_publication_jobs').insert({
        article_id: id,
        scheduled_at: now,
        status: 'success',
        attempts: 1,
        published_at: now,
        idempotency_key: `publish-${id}-${now}`,
      })
    }

    updates.status = to
    const { error: updateError } = await auth.client
      .from('content_articles')
      .update(updates)
      .eq('id', id)

    if (updateError) {
      return { status: 500, body: { error: 'Could not update article' } }
    }

    if (action === 'publish') {
      revalidation = await revalidateBlog(article.slug)
    }

    return { body: { ok: true, articleId: id, status: to, actor, revalidation } }
  } catch (error) {
    return {
      status: 409,
      body: { error: error instanceof Error ? error.message : 'Transition failed' },
    }
  }
}
