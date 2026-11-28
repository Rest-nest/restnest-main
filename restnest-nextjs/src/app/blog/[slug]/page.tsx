import { getBlogPostBySlug, getAllBlogPosts } from '@/app/actions'
import { notFound } from 'next/navigation'
import ClientBlogPost from './ClientBlogPost'
import { getEntityMetadata } from '@/lib/seo'

interface BlogPostPageProps {
  params: Promise<{ slug: string }>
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
  const supabase = await import('@/lib/supabase-server').then(m => m.createServerClient())
  const { data: posts } = await supabase
    .from('blog_posts')
    .select('slug')
    .eq('status', 'Published')

  return posts?.map((post) => ({
    slug: post.slug,
  })) || []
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

  return <ClientBlogPost post={post} relatedPosts={relatedPosts} />
}
