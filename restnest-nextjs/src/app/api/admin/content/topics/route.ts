import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/admin'
import { loadSettings } from '@/lib/content/service'

export const runtime = 'nodejs'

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

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const { data, error } = await auth.client
    .from('content_topics')
    .select('id, title, target_keyword, status, planned_date, created_at, opportunity_score')
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) return NextResponse.json({ error: 'Could not load topics' }, { status: 500 })
  return NextResponse.json({ topics: data || [] })
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  let body: {
    title?: string
    description?: string
    targetKeyword?: string
    supportingKeywords?: string[]
    searchIntent?: string
    sources?: SourceInput[]
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (!body.title?.trim()) {
    return NextResponse.json({ error: 'title is required' }, { status: 400 })
  }

  const settings = await loadSettings(auth.client)
  const approvedDomains = settings.approved_source_domains || []
  const { data: topic, error } = await auth.client
    .from('content_topics')
    .insert({
      title: body.title.trim().slice(0, 200),
      description: (body.description || '').slice(0, 2000),
      target_keyword: body.targetKeyword?.trim() || null,
      supporting_keywords: Array.isArray(body.supportingKeywords) ? body.supportingKeywords.slice(0, 20) : [],
      search_intent: body.searchIntent?.trim() || null,
      status: 'IDEA',
    })
    .select('id')
    .single()

  if (error || !topic) {
    return NextResponse.json({ error: 'Could not create topic' }, { status: 500 })
  }

  const warnings: string[] = []
  const sources = Array.isArray(body.sources) ? body.sources.slice(0, 10) : []
  const rows: Array<{ topic_id: string; source_title: string; source_url: string; publisher: string | null; claim_summary: string | null; verification_status: string }> = []

  for (const source of sources) {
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

  return NextResponse.json({ topicId: topic.id, warnings, approvedDomains }, { status: 201 })
}
