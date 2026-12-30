import type {
  BlogPost,
  Experience,
  Property,
} from '@/lib/supabase-server'

export const workerOrigin = process.env.RESTNEST_API_ORIGIN?.trim().replace(/\/$/, '')

async function apiFetch<T>(path: string): Promise<T> {
  if (!workerOrigin) throw new Error('RESTNEST_API_ORIGIN is required for Worker requests')
  const response = await fetch(`${workerOrigin}${path}`, {
    // Matches the page-level `revalidate = 60` so marketing pages stay
    // statically generated instead of becoming request-time dynamic.
    next: { revalidate: 60 },
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`RestNest API ${path} failed: ${response.status}`)
  return (await response.json()) as T
}

export async function apiPost<T>(path: string, body: unknown, origin = workerOrigin): Promise<T> {
  if (!origin) throw new Error('RESTNEST_API_ORIGIN is required for Worker requests')
  const response = await fetch(`${origin}${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(`RestNest API ${path} failed: ${response.status}`)
    ;(error as Error & { status?: number; data?: unknown }).status = response.status
    ;(error as Error & { status?: number; data?: unknown }).data = data
    throw error
  }
  return data as T
}

function compareNullableNumber(asc: boolean) {
  return (a: unknown, b: unknown) => {
    const av = typeof a === 'number' ? a : Number.MAX_SAFE_INTEGER
    const bv = typeof b === 'number' ? b : Number.MAX_SAFE_INTEGER
    return asc ? av - bv : bv - av
  }
}

function compareDateDesc(a: unknown, b: unknown) {
  return Date.parse(String(b ?? '')) - Date.parse(String(a ?? ''))
}

async function fetchProperties(limit = 100): Promise<Property[]> {
  const data = await apiFetch<{ rows?: Property[] }>(`/api/properties?limit=${limit}&include=images,amenities`)
  return Array.isArray(data.rows) ? data.rows : []
}

function publishedProperties(rows: Property[]): Property[] {
  return rows
    .filter((row) => row.status === 'Published' && !row.hidden)
    .sort((a, b) => compareNullableNumber(true)(a.display_order, b.display_order) || compareDateDesc(a.created_at, b.created_at))
}

export async function getAllProperties(): Promise<Property[]> {
  try {
    return publishedProperties(await fetchProperties())
  } catch (error) {
    console.error('Error fetching properties:', error)
    return []
  }
}

export async function getPropertiesForHome() {
  return getAllProperties()
}

export async function getExtraordinaryProperties() {
  return (await getAllProperties()).filter((property) => property.is_extraordinary)
}

export async function getPropertyBySlug(slug: string): Promise<Property | null> {
  try {
    const data = await apiFetch<{ row?: Property }>(`/api/properties/${encodeURIComponent(slug)}`)
    const property = data.row
    if (!property || property.status !== 'Published') return null
    return property
  } catch (error) {
    if ((error as Error).message?.includes('404')) return null
    console.error('Error fetching property by slug:', error)
    return null
  }
}

export async function getFeaturedProperties(limit = 3): Promise<Property[]> {
  return (await getAllProperties()).slice(0, limit)
}

export async function getAllExperiences(): Promise<Experience[]> {
  try {
    const data = await apiFetch<{ rows?: Experience[] }>('/api/experiences?limit=100&include=images')
    return (Array.isArray(data.rows) ? data.rows : [])
      .filter((row) => row.status === 'Published')
      .sort((a, b) => compareDateDesc(a.created_at, b.created_at))
  } catch (error) {
    console.error('Error fetching experiences:', error)
    return []
  }
}

export async function getExperienceBySlug(slug: string): Promise<Experience | null> {
  try {
    const data = await apiFetch<{ row?: Experience }>(`/api/experiences/${encodeURIComponent(slug)}`)
    const experience = data.row
    if (!experience || experience.status !== 'Published') return null
    return experience
  } catch (error) {
    if ((error as Error).message?.includes('404')) return null
    console.error('Error fetching experience by slug:', error)
    return null
  }
}

export async function getFeaturedExperiences(limit = 3): Promise<Experience[]> {
  return (await getAllExperiences()).slice(0, limit)
}

export async function getAllBlogPosts(): Promise<BlogPost[]> {
  try {
    const data = await apiFetch<{ rows?: (BlogPost & { publish_date?: string })[] }>('/api/blog-posts?limit=100')
    return (Array.isArray(data.rows) ? data.rows : [])
      .filter((row) => row.status === 'Published')
      .sort((a, b) => compareDateDesc(a.publish_date ?? a.published_at, b.publish_date ?? b.published_at) || compareDateDesc(a.created_at, b.created_at))
  } catch (error) {
    console.error('Error fetching blog posts:', error)
    return []
  }
}

export async function getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  try {
    const data = await apiFetch<{ row?: BlogPost }>(`/api/blog-posts/${encodeURIComponent(slug)}`)
    const post = data.row
    if (!post || post.status !== 'Published') return null
    return post
  } catch (error) {
    if ((error as Error).message?.includes('404')) return null
    console.error('Error fetching blog post by slug:', error)
    return null
  }
}

export async function getFeaturedBlogPosts(limit = 3): Promise<BlogPost[]> {
  return (await getAllBlogPosts()).slice(0, limit)
}

export async function getAllSeoSettings(): Promise<Record<string, unknown>[]> {
  try {
    const data = await apiFetch<{ rows?: Record<string, unknown>[] }>('/api/seo-settings')
    return Array.isArray(data.rows) ? data.rows : []
  } catch (error) {
    console.error('Error fetching SEO settings:', error)
    return []
  }
}

export async function getSitemapContent() {
  if (!workerOrigin) {
    const db = await import('./supabase-content')
    const [properties, experiences, blogPosts] = await Promise.all([
      db.getAllProperties(), db.getAllExperiences(), db.getAllBlogPosts(),
    ])
    return { properties, experiences, blogPosts }
  }
  const [properties, experiences, blogPosts] = await Promise.all([
    getAllProperties(),
    getAllExperiences(),
    getAllBlogPosts(),
  ])
  return { properties, experiences, blogPosts }
}
