/**
 * Server-to-server call to the public Next.js on-demand revalidation endpoint.
 * The secret is read only from the admin engine environment and is never sent
 * to the browser. If revalidation is not configured, publication still succeeds
 * and the caller receives a warning; the public pages retain their ISR window.
 */
const SAFE_SLUG = /^[a-z0-9-]+$/

export type RevalidationResult = {
  revalidated: boolean
  reason?: string
  response?: unknown
}

export async function revalidateBlog(slug: string): Promise<RevalidationResult> {
  const configuredOrigin = process.env.REVALIDATE_API_ORIGIN
    || process.env.NEXT_PUBLIC_SITE_URL
    || process.env.VITE_PUBLIC_SITE_URL
  const origin = configuredOrigin?.replace(/\/+$/, '')
  const secret = process.env.REVALIDATE_SECRET

  if (!origin || !secret) {
    return {
      revalidated: false,
      reason: 'REVALIDATE_API_ORIGIN (or NEXT_PUBLIC_SITE_URL) and REVALIDATE_SECRET are not configured on the admin engine',
    }
  }
  if (!SAFE_SLUG.test(slug)) {
    return { revalidated: false, reason: 'Unsafe article slug; revalidation skipped' }
  }

  try {
    const response = await fetch(`${origin}/api/revalidate`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-revalidate-secret': secret,
      },
      body: JSON.stringify({ paths: ['/blog', `/blog/${slug}`] }),
      signal: AbortSignal.timeout(8000),
    })
    const payload: unknown = await response.json().catch(() => ({}))
    if (!response.ok) {
      return {
        revalidated: false,
        reason: `Revalidation endpoint returned ${response.status}`,
        response: payload,
      }
    }
    return { revalidated: true, response: payload }
  } catch (error) {
    return {
      revalidated: false,
      reason: error instanceof Error ? error.message : 'Revalidation request failed',
    }
  }
}
