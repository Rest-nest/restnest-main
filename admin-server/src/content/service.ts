// Admin-owned draft pipeline (restnest-main admin-server).
import type { SupabaseClient } from '@supabase/supabase-js'
import { generateDraft, type ResearchSource } from './provider'

type ContentSettings = {
  default_language?: string | null
  brand_voice?: string | null
  approved_source_domains?: string[] | null
  image_license?: string | null
  preferred_word_count?: number | null
}

type TopicRow = {
  id: string
  title: string
  description: string | null
  target_keyword: string | null
  supporting_keywords: string[] | null
  status: string
}

type SourceRow = {
  source_title: string
  source_url: string
  publisher: string | null
  claim_summary: string | null
  verification_status: string
}

export async function loadSettings(client: SupabaseClient): Promise<ContentSettings> {
  const { data } = await client
    .from('content_automation_settings')
    .select('default_language, brand_voice, approved_source_domains, image_license, preferred_word_count')
    .eq('id', 'default')
    .maybeSingle()
  return (data as ContentSettings | null) || {}
}

export async function generateArticleFromTopic(
  client: SupabaseClient,
  topicId: string,
  settings: ContentSettings = {}
): Promise<{ articleId: string; jobId: string; warnings: string[] }> {
  const { data: topicData, error: topicError } = await client
    .from('content_topics')
    .select('id, title, description, target_keyword, supporting_keywords, status')
    .eq('id', topicId)
    .single()

  if (topicError || !topicData) {
    throw new Error('Topic not found')
  }

  const topic = topicData as TopicRow
  const { data: sourceData } = await client
    .from('content_research_sources')
    .select('source_title, source_url, publisher, claim_summary, verification_status')
    .eq('topic_id', topicId)
    .eq('verification_status', 'verified')

  const sources: ResearchSource[] = ((sourceData || []) as SourceRow[]).map((source) => ({
    title: source.source_title,
    url: source.source_url,
    publisher: source.publisher,
    claimSummary: source.claim_summary,
    verificationStatus: source.verification_status,
  }))

  const draft = await generateDraft({
    title: topic.title,
    description: topic.description || '',
    targetKeyword: topic.target_keyword,
    supportingKeywords: topic.supporting_keywords || [],
    language: settings.default_language,
    brandVoice: settings.brand_voice,
    imageLicense: settings.image_license,
    approvedSourceDomains: settings.approved_source_domains || [],
    sources,
  })

  const { data: job, error: jobError } = await client
    .from('content_generation_jobs')
    .insert({
      topic_id: topicId,
      status: 'running',
      provider: draft.provider,
      model: draft.model,
      prompt_version: draft.promptVersion,
      attempt_count: 1,
      token_usage: draft.tokenUsage,
      estimated_cost: draft.estimatedCost,
    })
    .select('id')
    .single()

  if (jobError || !job) {
    throw new Error(`Could not create generation job: ${jobError?.message || 'unknown error'}`)
  }

  const { data: article, error: articleError } = await client
    .from('content_articles')
    .insert({
      topic_id: topicId,
      title: draft.title,
      slug: draft.slug,
      excerpt: draft.excerpt,
      body: draft.body,
      category: null,
      target_keyword: topic.target_keyword,
      supporting_keywords: topic.supporting_keywords || [],
      meta_title: draft.metaTitle,
      meta_description: draft.metaDescription,
      status: 'DRAFT',
      source_type: 'automation',
      generated_by_job_id: job.id,
      language: settings.default_language || 'en',
      brand_voice: settings.brand_voice || null,
      image_license: settings.image_license || null,
    })
    .select('id')
    .single()

  if (articleError || !article) {
    await client.from('content_generation_jobs').update({
      status: 'failed',
      last_error: articleError?.message || 'Could not create article',
      completed_at: new Date().toISOString(),
    }).eq('id', job.id)
    throw new Error('Could not create article')
  }

  await client.from('content_article_revisions').insert({
    article_id: article.id,
    revision_number: 1,
    title: draft.title,
    body: draft.body,
    seo_metadata: { metaTitle: draft.metaTitle, metaDescription: draft.metaDescription },
    change_summary: 'Initial generated draft',
  })

  await client.from('content_generation_jobs').update({
    article_id: article.id,
    status: 'success',
    completed_at: new Date().toISOString(),
  }).eq('id', job.id)

  await client.from('content_topics').update({
    status: 'PLANNED',
    updated_at: new Date().toISOString(),
  }).eq('id', topicId)

  await client.from('content_research_sources').update({
    article_id: article.id,
  }).eq('topic_id', topicId)

  const { error: blogError } = await client.from('blog_posts').insert({
    title: draft.title,
    slug: draft.slug,
    excerpt: draft.excerpt,
    content: draft.body,
    author: 'AI Draft — awaiting human approval',
    category: null,
    tags: topic.supporting_keywords || [],
    featured_image_url: null,
    publish_date: null,
    is_featured: false,
    status: 'Draft',
  })

  if (blogError) {
    draft.warnings.push(`Draft created, but the linked blog_posts row failed: ${blogError.message}`)
  } else {
    const { data: blogPost } = await client
      .from('blog_posts')
      .select('id')
      .eq('slug', draft.slug)
      .single()
    if (blogPost) {
      await client.from('content_articles').update({ blog_post_id: blogPost.id }).eq('id', article.id)
    }
  }

  return { articleId: article.id, jobId: job.id, warnings: draft.warnings }
}
