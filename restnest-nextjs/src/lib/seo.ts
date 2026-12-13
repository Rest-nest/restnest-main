import type { Metadata } from 'next'
import type { SEOSetting } from '@/app/actions'
import { getSEOByEntity, getSEOByPath } from '@/app/actions'
// The origin every absolute URL below is resolved against: `canonical`, `og:url`,
// `metadataBase` and any relative `og_image_url`. It was a hard-coded literal here, and
// `src/app/sitemap.ts` held a second copy of the same one, so a staging build emitted
// production URLs. See `src/lib/site-url.js` for what that cost and why the default is
// unchanged — a build with no override behaves exactly as it did before.
import { SITE_URL } from '@/lib/site-url'

export { SITE_URL }
export const DEFAULT_TITLE = 'RestNest | Luxury Vacation Rentals in British Columbia'
export const DEFAULT_DESCRIPTION =
  "Discover British Columbia's premier luxury vacation rentals. RestNest offers exquisite properties in Kelowna, Whistler & Vancouver with exceptional amenities, concierge services, and unforgettable experiences."
export const DEFAULT_IMAGE = '/hero.avif'

interface MetadataFallback {
  title: string
  description: string
  keywords?: string
  path?: string
  type?: 'website' | 'article'
  image?: string | null
}

function toAbsoluteUrl(url?: string | null) {
  if (!url) return undefined
  if (url.startsWith('http://') || url.startsWith('https://')) return url
  return `${SITE_URL}${url.startsWith('/') ? url : `/${url}`}`
}

function normalizeKeywords(keywords?: string | null) {
  return keywords && keywords.trim().length > 0 ? keywords : undefined
}

export function buildMetadataFromSEO(seo: SEOSetting | null, fallback: MetadataFallback): Metadata {
  // Resolved, not emitted raw. `toAbsoluteUrl` passes an absolute value through untouched and
  // prefixes a relative one with SITE_URL, so wrapping it lets the column hold either shape while
  // keeping the origin in one place. This line used to read `seo?.canonical_url || ...`, which put
  // whatever the column held straight into `canonical` and `og:url` -- and every staging row held
  // an absolute production URL, so a preview build told search engines the page lived on the live
  // site whatever NEXT_PUBLIC_SITE_URL said. `scripts/update-seo-canonical-urls.sh` rewrites those
  // rows to paths; until it has run this wrap changes nothing, because an absolute value still
  // passes through unchanged. That is deliberate: the code and the data can land in either order.
  const canonical = toAbsoluteUrl(seo?.canonical_url) || (fallback.path ? `${SITE_URL}${fallback.path}` : SITE_URL)
  const title = seo?.meta_title || fallback.title
  const description = seo?.meta_description || fallback.description
  const image = toAbsoluteUrl(seo?.og_image_url || fallback.image || DEFAULT_IMAGE)
  const keywords = normalizeKeywords(seo?.keywords || fallback.keywords)

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical,
    },
    robots: {
      index: seo?.noindex ? false : true,
      follow: seo?.nofollow ? false : true,
    },
    openGraph: {
      title: seo?.og_title || title,
      description: seo?.og_description || description,
      url: canonical,
      type: fallback.type || 'website',
      siteName: 'RestNest',
      locale: 'en_CA',
      images: image
        ? [
            {
              url: image,
              width: 1200,
              height: 630,
            },
          ]
        : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: seo?.og_title || title,
      description: seo?.og_description || description,
      images: image ? [image] : undefined,
    },
    other: {
      author: 'RestNest',
      'geo.region': 'CA-BC',
      'geo.placename': 'British Columbia',
    },
  }
}

export async function getPageMetadata(path: string, fallback: MetadataFallback): Promise<Metadata> {
  const seo = await getSEOByPath(path)
  return buildMetadataFromSEO(seo, { ...fallback, path })
}

export async function getEntityMetadata(
  entityType: string,
  entityId: string,
  fallback: MetadataFallback
): Promise<Metadata> {
  const seo = await getSEOByEntity(entityType, entityId)
  return buildMetadataFromSEO(seo, fallback)
}
