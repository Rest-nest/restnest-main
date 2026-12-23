import { getBlogPostBySlug, getAllBlogPosts, getAllProperties } from '@/app/actions'
import { notFound } from 'next/navigation'
import ClientBlogPost from './ClientBlogPost'
import { getEntityMetadata } from '@/lib/seo'

interface BlogPostPageProps {
  params: Promise<{ slug: string }>
}

/**
 * Which property pages an article actually links to. blog_posts.content is HTML
 * written through dangerouslySetInnerHTML, so the same hrefs the reader can click
 * are the ones that decide what the "Where to stay" cards show -- no second list to
 * keep in sync, and a post that links nothing shows nothing.
 */
function linkedPropertySlugs(html?: string | null): string[] {
  const found: string[] = []
  for (const match of String(html || '').matchAll(/href="(?:https?:\/\/[^"/]+)?\/properties\/([a-z0-9-]+)"/gi)) {
    const slug = match[1].replace(/-+$/, '').toLowerCase()
    if (slug && !found.includes(slug)) found.push(slug)
  }
  return found
}

// Generate metadata for SEO
export async function generateMetadata({ params }: BlogPostPageProps) {
  const { slug } = await params
  const post = await getBlogPostBySlug(slug)

  if (!post) {
    return {
      title: 'Blog Post Not Found | RestNest',
    }
  }

  const defaultDescription = post.excerpt || `Read ${post.title} on the RestNest blog.`
  const defaultImage = post.featured_image_url || '/hero.avif'

  return getEntityMetadata('blog', post.id, {
    title: `${post.title} | RestNest Blog`,
    description: defaultDescription,
    keywords: `${post.title}, RestNest, luxury travel, ${post.category || 'travel'}, British Columbia`,
    path: `/blog/${post.slug}`,
    type: 'article',
    image: defaultImage,
  })
}

// Generate static params for all blog posts at build time
export async function generateStaticParams() {
  const posts = await getAllBlogPosts()
  return posts.map((post) => ({ slug: post.slug }))
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params
  const post = await getBlogPostBySlug(slug)
  const allPosts = await getAllBlogPosts()

  if (!post) {
    notFound()
  }

  // Fetch related posts (latest 3 posts excluding current)
  const relatedPosts = allPosts
    .filter(p => p.id !== post.id && p.status === 'Published')
    .slice(0, 3)

  const slugs = linkedPropertySlugs(post.content)
  let linkedProperties: { slug: string; title: string; imageUrl: string | null; place: string | null }[] = []
  if (slugs.length > 0) {
    const properties = await getAllProperties().catch(() => [])
    const bySlug = new Map((properties as Array<Record<string, unknown>>).map((property) => [String(property.slug), property]))
    linkedProperties = slugs.slice(0, 3).flatMap((propertySlug) => {
      const property = bySlug.get(propertySlug)
      if (!property) return []
      const location = property.location as { name?: string } | null
      return [{
        slug: propertySlug,
        title: String(property.title || propertySlug),
        imageUrl: property.featured_image_url ? String(property.featured_image_url) : null,
        place: location?.name ? String(location.name) : null,
      }]
    })
  }

  return <ClientBlogPost post={post} relatedPosts={relatedPosts} linkedProperties={linkedProperties} />
}
