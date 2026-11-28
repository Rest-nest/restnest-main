export type SitemapChangeFrequency =
  | 'always'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'never'

export interface SitemapEntry {
  url: string
  lastModified?: Date
  changeFrequency?: SitemapChangeFrequency
  priority?: number
}

interface DynamicSitemapRow {
  slug?: string | null
  updated_at?: string | null
  published_at?: string | null
}

const DEFAULT_BASE_URL = 'https://restnest.ca'

/** Normalize a public site origin; fall back to production for invalid values. */
export function normalizeBaseUrl(value?: string | null): string {
  if (!value || typeof value !== 'string') return DEFAULT_BASE_URL

  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return DEFAULT_BASE_URL
    return url.origin
  } catch {
    return DEFAULT_BASE_URL
  }
}

function parseLastModified(value?: string | null): Date | undefined {
  if (!value || typeof value !== 'string') return undefined
  const timestamp = Date.parse(value)
  return Number.isNaN(timestamp) ? undefined : new Date(timestamp)
}

function normalizeSlug(value?: string | null): string | undefined {
  if (!value || typeof value !== 'string') return undefined
  const slug = value.trim()
  if (
    !slug ||
    slug === '.' ||
    slug === '..' ||
    slug.includes('/') ||
    slug.includes('\\') ||
    slug.includes('?') ||
    slug.includes('#')
  ) {
    return undefined
  }
  return encodeURIComponent(slug)
}

/** Build sitemap entries from Supabase rows without trusting slug or date values. */
export function buildDynamicRoutes(
  rows: Array<DynamicSitemapRow | null> | null | undefined,
  baseUrl: string,
  pathPrefix: string,
  options: { changeFrequency: SitemapChangeFrequency; priority: number }
): SitemapEntry[] {
  if (!Array.isArray(rows)) return []

  const routes: SitemapEntry[] = []
  for (const row of rows) {
    const slug = normalizeSlug(row?.slug)
    if (!slug) continue

    const lastModified = parseLastModified(row?.published_at || row?.updated_at)
    routes.push({
      url: `${baseUrl}${pathPrefix}/${slug}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: options.changeFrequency,
      priority: options.priority,
    })
  }
  return routes
}

/** Deduplicate by URL, preferring an entry that carries a usable last-modified date. */
export function mergeSitemapRoutes(routes: SitemapEntry[]): SitemapEntry[] {
  const byUrl = new Map<string, SitemapEntry>()

  for (const route of routes) {
    const existing = byUrl.get(route.url)
    if (!existing || (!existing.lastModified && route.lastModified)) {
      byUrl.set(route.url, route)
    }
  }

  return [...byUrl.values()]
}
