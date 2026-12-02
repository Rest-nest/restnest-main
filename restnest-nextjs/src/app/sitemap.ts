import { MetadataRoute } from 'next'
import { createServerClient } from '@/lib/supabase-server'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createServerClient()
  const baseUrl = 'https://restnest.ca'

  // Static routes
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${baseUrl}/properties`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/experiences`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/journey`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/collective-rentals`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/management`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/faq`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/booking-policy`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/privacy-policy`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/travel-insurance`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    {
      url: `${baseUrl}/get-travel-insurance`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.4,
    },
  ]

  try {
    // Fetch dynamic routes from Supabase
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
        .select('slug, updated_at')
        .eq('status', 'Published'),
    ])

    // Property routes
    const propertyRoutes: MetadataRoute.Sitemap =
      propertiesResult.data?.map((property) => ({
        url: `${baseUrl}/properties/${property.slug}`,
        lastModified: new Date(property.updated_at),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })) || []

    // Experience routes
    const experienceRoutes: MetadataRoute.Sitemap =
      experiencesResult.data?.map((experience) => ({
        url: `${baseUrl}/experiences/${experience.slug}`,
        lastModified: new Date(experience.updated_at),
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })) || []

    // Blog routes
    const blogRoutes: MetadataRoute.Sitemap =
      blogPostsResult.data?.map((post) => ({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: new Date(post.updated_at),
        changeFrequency: 'monthly' as const,
        priority: 0.6,
      })) || []

    return [...staticRoutes, ...propertyRoutes, ...experienceRoutes, ...blogRoutes]
  } catch (error) {
    console.error('Error generating sitemap:', error)
    // Return static routes only if there's an error
    return staticRoutes
  }
}
