import { getAllBlogPosts } from '@/app/actions'
import ClientBlogPage from './ClientBlogPage'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/blog', {
    title: 'Blog | RestNest Luxury Rentals',
    description:
      'Discover travel tips, local guides, and insights about luxury vacation rentals in British Columbia. Expert advice for your perfect getaway.',
    keywords:
      'travel blog, British Columbia travel, vacation rental tips, Kelowna guide, Whistler travel, Vancouver experiences',
    image: '/hero.avif',
  })
}

export default async function BlogPage() {
  const posts = await getAllBlogPosts()

  return <ClientBlogPage posts={posts} />
}
