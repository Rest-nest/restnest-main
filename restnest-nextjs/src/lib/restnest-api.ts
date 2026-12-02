const API_ORIGIN = process.env.RESTNEST_API_ORIGIN?.replace(/\/$/, '')

export function restnestApiEnabled(): boolean {
  return Boolean(API_ORIGIN)
}

export async function fetchPropertiesFromApi(limit = 100, offset = 0): Promise<any[]> {
  if (!API_ORIGIN) return []
  const response = await fetch(`${API_ORIGIN}/api/properties?limit=${limit}&offset=${offset}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`RestNest API property list failed: ${response.status}`)
  const data = await response.json() as { rows?: unknown[] }
  return Array.isArray(data.rows) ? data.rows : []
}

export async function fetchPropertyBySlugFromApi(slug: string): Promise<any | null> {
  if (!API_ORIGIN) return null
  const response = await fetch(`${API_ORIGIN}/api/properties/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`RestNest API property detail failed: ${response.status}`)
  const data = await response.json() as { row?: unknown }
  return data.row ?? null
}

export async function fetchExperiencesFromApi(limit = 100, offset = 0): Promise<any[]> {
  if (!API_ORIGIN) return []
  const response = await fetch(`${API_ORIGIN}/api/experiences?limit=${limit}&offset=${offset}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`RestNest API experience list failed: ${response.status}`)
  const data = await response.json() as { rows?: unknown[] }
  return Array.isArray(data.rows) ? data.rows : []
}

export async function fetchExperienceBySlugFromApi(slug: string): Promise<any | null> {
  if (!API_ORIGIN) return null
  const response = await fetch(`${API_ORIGIN}/api/experiences/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`RestNest API experience detail failed: ${response.status}`)
  const data = await response.json() as { row?: unknown }
  return data.row ?? null
}

export async function fetchBlogPostsFromApi(limit = 100, offset = 0): Promise<any[]> {
  if (!API_ORIGIN) return []
  const response = await fetch(`${API_ORIGIN}/api/blog-posts?limit=${limit}&offset=${offset}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`RestNest API blog list failed: ${response.status}`)
  const data = await response.json() as { rows?: unknown[] }
  return Array.isArray(data.rows) ? data.rows : []
}

export async function fetchBlogPostBySlugFromApi(slug: string): Promise<any | null> {
  if (!API_ORIGIN) return null
  const response = await fetch(`${API_ORIGIN}/api/blog-posts/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`RestNest API blog detail failed: ${response.status}`)
  const data = await response.json() as { row?: unknown }
  return data.row ?? null
}
