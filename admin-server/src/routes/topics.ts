import { loadSettings } from '../content/service.ts'
import type { HandlerInput, HandlerResult } from '../http.ts'

type SourceInput = { title?: string; url?: string; publisher?: string; claimSummary?: string }

function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString()
  } catch {
    return null
  }
}

function isApprovedDomain(url: string, domains: string[]): boolean {
  if (domains.length === 0) return false
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  return domains.some((domain) => {
    const clean = domain.toLowerCase().replace(/^www\./, '')
    return host === clean || host.endsWith(`.${clean}`)
  })
}

export async function listTopics({ auth }: HandlerInput): Promise<HandlerResult> {
  const { data, error } = await auth.client
    .from('content_topics')
    .select('id, title, target_keyword, status, planned_date, created_at, opportunity_score')
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) return { status: 500, body: { error: 'Could not load topics' } }
  return { body: { topics: data || [] } }
}

export async function createTopic({ auth, body }: HandlerInput): Promise<HandlerResult> {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title) return { status: 400, body: { error: 'title is required' } }

  const settings = await loadSettings(auth.client)
  const approvedDomains = settings.approved_source_domains || []
  const supportingKeywords = Array.isArray(body.supportingKeywords)
    ? body.supportingKeywords.filter((item): item is string => typeof item === 'string').slice(0, 20)
    : []

  const { data: topic, error } = await auth.client
    .from('content_topics')
    .insert({
      title: title.slice(0, 200),
      description: (typeof body.description === 'string' ? body.description : '').slice(0, 2000),
      target_keyword: typeof body.targetKeyword === 'string' && body.targetKeyword.trim()
        ? body.targetKeyword.trim()
        : null,
      supporting_keywords: supportingKeywords,
      search_intent: typeof body.searchIntent === 'string' && body.searchIntent.trim()
        ? body.searchIntent.trim()
        : null,
      status: 'IDEA',
    })
    .select('id')
    .single()

  if (error || !topic) return { status: 500, body: { error: 'Could not create topic' } }

  const warnings: string[] = []
  const sources = Array.isArray(body.sources) ? body.sources.slice(0, 10) : []
  const rows: Array<{
    topic_id: string
    source_title: string
    source_url: string
    publisher: string | null
    claim_summary: string | null
    verification_status: string
  }> = []

  for (const candidate of sources) {
    const source = (candidate && typeof candidate === 'object' ? candidate : {}) as SourceInput
    const url = safeUrl(source.url)
    if (!url) {
      warnings.push('A research source was skipped because its URL was invalid.')
      continue
    }
    const approved = isApprovedDomain(url, approvedDomains)
    if (!approved) {
      warnings.push(`Source held for review (domain not approved): ${new URL(url).hostname}`)
    }
    rows.push({
      topic_id: topic.id,
      source_title: (source.title || new URL(url).hostname).slice(0, 200),
      source_url: url,
      publisher: source.publisher?.slice(0, 120) || null,
      claim_summary: source.claimSummary?.slice(0, 1000) || null,
      verification_status: approved ? 'verified' : 'pending',
    })
  }

  if (rows.length > 0) {
    const { error: sourceError } = await auth.client.from('content_research_sources').insert(rows)
    if (sourceError) warnings.push('Research sources could not be saved.')
  }

  return { status: 201, body: { topicId: topic.id, warnings, approvedDomains } }
}
