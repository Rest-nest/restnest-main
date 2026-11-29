// Admin-owned content generation provider abstraction (restnest-main admin-server).
// With no provider credentials the deterministic local generator produces a
// clearly-labelled mock draft so the full editorial workflow can be exercised
// without inventing live AI output or publishing anything automatically.

export interface ResearchSource {
  title: string
  url: string
  publisher?: string | null
  claimSummary?: string | null
  verificationStatus?: string | null
}

export interface GenerateInput {
  title: string
  description: string
  targetKeyword?: string | null
  supportingKeywords?: string[]
  category?: string | null
  language?: string | null
  brandVoice?: string | null
  imageLicense?: string | null
  approvedSourceDomains?: string[]
  sources: ResearchSource[]
}

export interface GeneratedDraft {
  title: string
  slug: string
  excerpt: string
  body: string
  metaTitle: string
  metaDescription: string
  provider: string
  model: string
  promptVersion: string
  tokenUsage: number
  estimatedCost: number
  warnings: string[]
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
}

function uniqueSlug(base: string): string {
  const suffix = Date.now().toString(36).slice(-6)
  return `${base || 'article'}-${suffix}`
}

function approvedSources(input: GenerateInput): ResearchSource[] {
  const domains = (input.approvedSourceDomains ?? []).map((d) => d.toLowerCase().replace(/^www\./, ''))
  if (domains.length === 0) return []
  return input.sources.filter((source) => {
    try {
      const host = new URL(source.url).hostname.toLowerCase().replace(/^www\./, '')
      return domains.some((domain) => host === domain || host.endsWith(`.${domain}`))
    } catch {
      return false
    }
  })
}

function mockDraft(input: GenerateInput, warnings: string[]): GeneratedDraft {
  const keyword = input.targetKeyword?.trim() || input.title
  const title = input.title.trim() || keyword
  const slug = uniqueSlug(slugify(title))
  const sources = approvedSources(input)
  if (sources.length === 0) {
    warnings.push('No approved research sources supplied; draft contains no external claims.')
  }

  const sourceLines = sources
    .map((source) => `- ${source.title} (${source.publisher || new URL(source.url).hostname})${source.claimSummary ? `: ${source.claimSummary}` : ''}`)
    .join('\n')

  const body = [
    `# ${title}`,
    '',
    input.description.trim() || `An overview of ${keyword} for RestNest guests and owners.`,
    '',
    '## Why this matters',
    '',
    `This draft explores ${keyword} in the context of RestNest stays, property operations and guest experience. It is generated from the topic brief only; no unverified factual claims have been added.`,
    '',
    '## What to check before publication',
    '',
    '- Confirm every property-specific detail with the owner or operations team.',
    '- Replace this structure with reviewed, sourced editorial copy.',
    '- Verify image attribution and license status before adding media.',
    '',
    sources.length > 0 ? `## Approved research sources\n\n${sourceLines}` : '## Research note\n\nNo approved sources were supplied for this draft.',
    '',
    `<!-- mock draft · language=${input.language || 'en'} · voice=${input.brandVoice || 'default'} -->`,
  ].join('\n')

  const excerpt = (input.description.trim() || `A practical guide to ${keyword}.`).slice(0, 240)
  return {
    title,
    slug,
    excerpt,
    body,
    metaTitle: title.slice(0, 60),
    metaDescription: excerpt.slice(0, 155),
    provider: 'mock',
    model: 'deterministic-local',
    promptVersion: '2026-11-28',
    tokenUsage: 0,
    estimatedCost: 0,
    warnings,
  }
}

async function providerDraft(input: GenerateInput, warnings: string[]): Promise<GeneratedDraft> {
  const baseUrl = process.env.CONTENT_AI_BASE_URL?.replace(/\/$/, '')
  const apiKey = process.env.CONTENT_AI_API_KEY
  const model = process.env.CONTENT_AI_MODEL || 'gpt-4o-mini'
  if (!baseUrl || !apiKey) return mockDraft(input, warnings)

  const sources = approvedSources(input)
  const system = [
    `Write in ${input.language || 'en'}.`,
    `Brand voice: ${input.brandVoice || 'Warm, precise, locally informed.'}.`,
    'Use only the supplied approved research sources for factual claims.',
    'Never invent property details, prices, availability or reviews.',
    'Return strict JSON with title, excerpt, body, metaTitle and metaDescription.',
  ].join(' ')

  const user = JSON.stringify({
    title: input.title,
    description: input.description,
    targetKeyword: input.targetKeyword,
    supportingKeywords: input.supportingKeywords,
    category: input.category,
    approvedSources: sources,
    imageLicense: input.imageLicense,
  })

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 3000,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  })

  if (!response.ok) {
    warnings.push(`Provider returned ${response.status}; falling back to the mock draft.`)
    return mockDraft(input, warnings)
  }

  type ProviderDraftPayload = {
    title?: unknown
    body?: unknown
    excerpt?: unknown
    metaTitle?: unknown
    metaDescription?: unknown
  }
  let parsed: ProviderDraftPayload | null = null
  let tokenUsage = 0
  try {
    const payload: unknown = await response.json()
    if (payload && typeof payload === 'object') {
      const record = payload as Record<string, unknown>
      const usage = record.usage
      if (usage && typeof usage === 'object') {
        const totalTokens = (usage as Record<string, unknown>).total_tokens
        if (typeof totalTokens === 'number') tokenUsage = totalTokens
      }
      const choices = Array.isArray(record.choices) ? record.choices : []
      const first = choices[0]
      const message = first && typeof first === 'object'
        ? (first as Record<string, unknown>).message
        : undefined
      const content = message && typeof message === 'object'
        ? (message as Record<string, unknown>).content
        : undefined
      if (typeof content === 'string') {
        const value: unknown = JSON.parse(content.replace(/^```json\s*|\s*```$/g, ''))
        if (value && typeof value === 'object') parsed = value as ProviderDraftPayload
      }
    }
  } catch {
    parsed = null
    tokenUsage = 0
  }
  if (!parsed || typeof parsed.title !== 'string' || typeof parsed.body !== 'string') {
    warnings.push('Provider output was not valid JSON; falling back to the mock draft.')
    return mockDraft(input, warnings)
  }

  return {
    title: parsed.title.slice(0, 200),
    slug: uniqueSlug(slugify(parsed.title || input.title)),
    excerpt: String(parsed.excerpt || '').slice(0, 240),
    body: String(parsed.body),
    metaTitle: String(parsed.metaTitle || parsed.title).slice(0, 60),
    metaDescription: String(parsed.metaDescription || parsed.excerpt || '').slice(0, 155),
    provider: 'openai-compatible',
    model,
    promptVersion: '2026-11-28',
    tokenUsage,
    estimatedCost: 0,
    warnings,
  }
}

export async function generateDraft(input: GenerateInput): Promise<GeneratedDraft> {
  const warnings: string[] = []
  return providerDraft(input, warnings)
}
