// Analytics recorder: payload handling shared by the pageview route and its
// rehearsal. Pure functions only — the route owns the I/O.
//
// Read contract (admin panel, useAnalytics / useFirstPartyAnalytics):
//   viewed_at, visitor_id, session_id, page_path, page_title, referrer,
//   duration_seconds, country, city, entity_type, entity_id
// Drift guard: rows are built as the intersection of the accepted payload and
// PAGE_VIEW_COLUMNS, so a column that does not exist in the live table is
// dropped here rather than failing the insert.

export const PAGE_VIEW_COLUMNS = [
  'viewed_at',
  'visitor_id',
  'session_id',
  'page_path',
  'page_title',
  'referrer',
  'duration_seconds',
  'country',
  'city',
  'entity_type',
  'entity_id',
] as const

const BOT_UAS = [
  'bot',
  'spider',
  'crawl',
  'slurp',
  'curl',
  'wget',
  'python-requests',
  'httpclient',
  'okhttp',
  'axios',
  'headlesschrome',
  'phantomjs',
  'bytespider',
  'petalbot',
  'googlebot',
  'bingbot',
  'duckduckbot',
  'facebookexternalhit',
  'censys',
  'zgrab',
]

export interface PageViewInput {
  page_path?: unknown
  page_title?: unknown
  referrer?: unknown
  visitor_id?: unknown
  session_id?: unknown
  duration_seconds?: unknown
}

export interface PageViewRow {
  viewed_at: string
  visitor_id: string | null
  session_id: string | null
  page_path: string
  page_title: string | null
  referrer: string | null
  duration_seconds: number | null
  country: string | null
  city: string | null
  entity_type: string | null
  entity_id: string | null
}

export function isBot(userAgent: string | null): boolean {
  if (!userAgent) return true
  const ua = userAgent.toLowerCase()
  return BOT_UAS.some((b) => ua.includes(b))
}

export function mapEntity(pathname: string): { entity_type: string | null; entity_id: string | null } {
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] === 'properties' && parts[1]) return { entity_type: 'property', entity_id: parts[1] }
  if (parts[0] === 'blog' && parts[1]) return { entity_type: 'blog', entity_id: parts[1] }
  if (parts[0] === 'experiences' && parts[1]) return { entity_type: 'experience', entity_id: parts[1] }
  return { entity_type: null, entity_id: null }
}

function str(v: unknown, max = 1024): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().slice(0, max)
  return s === '' ? null : s
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return Math.round(v)
  return null
}

function uuidLike(v: unknown): string | null {
  const s = str(v, 64)
  if (!s) return null
  return /^[0-9a-fA-F-]{8,64}$/.test(s) ? s : null
}

/**
 * Build the row to insert, or null when the payload is not trackable.
 * Entity mapping is server-side only: client-sent entity values are ignored
 * so a visitor cannot poison the panel's property/blog groupings.
 */
export function buildPageViewRow(
  input: PageViewInput | null | undefined,
  extras: { country?: string | null; city?: string | null } = {}
): PageViewRow | null {
  if (!input || typeof input !== 'object') return null

  const page_path = str(input.page_path, 512)
  if (!page_path || !page_path.startsWith('/')) return null

  const mapped = mapEntity(page_path)

  return {
    viewed_at: new Date().toISOString(),
    visitor_id: uuidLike(input.visitor_id),
    session_id: uuidLike(input.session_id),
    page_path,
    page_title: str(input.page_title, 300),
    referrer: str(input.referrer, 1024),
    duration_seconds: num(input.duration_seconds),
    country: str(extras.country, 64),
    city: str(extras.city, 64),
    entity_type: mapped.entity_type,
    entity_id: mapped.entity_id,
  }
}

export function intersectColumns(row: PageViewRow, allowed: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of allowed) {
    if (key in row) out[key] = (row as unknown as Record<string, unknown>)[key]
  }
  return out
}

// Keep private routes, query parameters and fragments out of the analytics table.
export function publicPagePath(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const path = input.split(/[?#]/, 1)[0].replace(/\/$/, '') || (input.startsWith('/') ? '/' : '')
  if (/^\/(?:about|blog|booking-policy|collective-rentals|contact|experiences|faq|get-travel-insurance|journey|management|owners|privacy-policy|properties|terms|travel-insurance)?$/.test(path)) return path
  return /^\/(?:properties|blog|experiences)\/[a-z0-9_-]{1,200}$/i.test(path) ? path : null
}

export function referrerOrigin(value: unknown): string | null {
  try {
    const url = new URL(typeof value === 'string' ? value : '')
    return ['https:', 'http:'].includes(url.protocol) ? url.origin : null
  } catch {
    return null
  }
}
