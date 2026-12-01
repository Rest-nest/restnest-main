import { MetadataRoute } from 'next'
import { createServerClient } from '@/lib/supabase-server'
import {
  fetchBlogPostsFromApi,
  fetchExperiencesFromApi,
  fetchPropertiesFromApi,
  restnestApiEnabled,
} from '@/lib/restnest-api'
import {
  buildDynamicRoutes,
  mergeSitemapRoutes,
  normalizeBaseUrl,
  type SitemapEntry,
} from '@/lib/sitemap'

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = normalizeBaseUrl(process.env.NEXT_PUBLIC_SITE_URL)
  const now = new Date()

  const staticRoutes: SitemapEntry[] = [
    { url: baseUrl, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${baseUrl}/properties`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/experiences`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/blog`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/journey`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/collective-rentals`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/management`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/faq`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/booking-policy`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/privacy-policy`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/travel-insurance`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${baseUrl}/get-travel-insurance`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
  ]

  if (restnestApiEnabled()) {
    try {
      const [properties, experiences, blogPosts] = await Promise.all([
        fetchPropertiesFromApi(1000, 0),
        fetchExperiencesFromApi(1000, 0),
        fetchBlogPostsFromApi(1000, 0),
      ])
      const dynamicRoutes: SitemapEntry[] = [
        ...buildDynamicRoutes(
          properties.filter((row: any) => row?.status === 'Published' && row?.hidden !== true),
          baseUrl,
          '/properties',
          { changeFrequency: 'weekly', priority: 0.8 }
        ),
        ...buildDynamicRoutes(
          experiences.filter((row: any) => row?.status === 'Published'),
          baseUrl,
          '/experiences',
          { changeFrequency: 'weekly', priority: 0.7 }
        ),
        ...buildDynamicRoutes(
          blogPosts.filter((row: any) => row?.status === 'Published'),
          baseUrl,
          '/blog',
          { changeFrequency: 'monthly', priority: 0.6 }
        ),
      ]
      return mergeSitemapRoutes([...staticRoutes, ...dynamicRoutes]) as MetadataRoute.Sitemap
    } catch (error) {
      console.error('Error generating sitemap from RestNest API:', error)
    }
  }

  try {
    const supabase = createServerClient()
    const [propertiesResult, experiencesResult, blogPostsResult] = await Promise.all([
      supabase
        .from('properties')
        .select('slug, updated_at')
        .eq('status', 'Published')
        .eq('hidden', false),
      supabase
        .from('experiences')
        .select('slug, updated_at')
        .eq('status', 'Published'),
      supabase
        .from('blog_posts')
        .select('slug, updated_at, published_at')
        .eq('status', 'Published'),
    ])

    if (propertiesResult.error) {
      console.warn('Sitemap: properties query failed; omitting dynamic property routes.')
    }
    if (experiencesResult.error) {
      console.warn('Sitemap: experiences query failed; omitting dynamic experience routes.')
    }
    if (blogPostsResult.error) {
      console.warn('Sitemap: blog_posts query failed; omitting dynamic blog routes.')
    }

    const dynamicRoutes: SitemapEntry[] = [
      ...buildDynamicRoutes(
        propertiesResult.error ? null : propertiesResult.data,
        baseUrl,
        '/properties',
        { changeFrequency: 'weekly', priority: 0.8 }
      ),
      ...buildDynamicRoutes(
        experiencesResult.error ? null : experiencesResult.data,
        baseUrl,
        '/experiences',
        { changeFrequency: 'weekly', priority: 0.7 }
      ),
      ...buildDynamicRoutes(
        blogPostsResult.error ? null : blogPostsResult.data,
        baseUrl,
        '/blog',
        { changeFrequency: 'monthly', priority: 0.6 }
      ),
    ]

    return mergeSitemapRoutes([...staticRoutes, ...dynamicRoutes]) as MetadataRoute.Sitemap
  } catch (error) {
    console.error('Error generating sitemap:', error)
    return staticRoutes as MetadataRoute.Sitemap
  }
}
