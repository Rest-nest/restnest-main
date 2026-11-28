'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import Image from '@/components/OptimizedImage'
import { getSupabaseTransformedImageUrl } from '@/lib/image-url'

interface BlogPost {
  id: string
  slug: string
  title: string
  excerpt?: string
  featured_image_url?: string
  category?: string
  author?: string
  author_image?: string
  author_title?: string
  publish_date?: string
  published_at?: string
  updated_at?: string
  content?: string
}

interface ClientBlogPostProps {
  post: BlogPost
  relatedPosts: BlogPost[]
}

export default function ClientBlogPost({ post, relatedPosts }: ClientBlogPostProps) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const formatDate = (dateString?: string): string => {
    if (!dateString) return ''
    const date = new Date(dateString)
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
  }

  const defaultImage = getSupabaseTransformedImageUrl(post.featured_image_url || '/hero.avif', {
    width: 1600,
    quality: 52,
  })

  return (
    <main className="min-h-screen">
      {/* Breadcrumbs */}
      <div className="bg-white border-b border-gray-100">
        <div className="container mx-auto px-4 md:px-8 py-3">
          <nav className="text-sm" aria-label="Breadcrumb">
            <ol className="flex items-center flex-wrap gap-2">
              <li className="flex items-center">
                <Link href="/" className="text-dark/60 hover:text-gold transition-colors">
                  Home
                </Link>
              </li>
              <li className="flex items-center">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 mx-2 text-dark/40">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
                <Link href="/blog" className="text-dark/60 hover:text-gold transition-colors">
                  Blog
                </Link>
              </li>
              <li className="flex items-center">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 mx-2 text-dark/40">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
                <span className="text-dark/80 font-medium truncate">{post.title}</span>
              </li>
            </ol>
          </nav>
        </div>
      </div>

      {/* Blog header */}
      <div className="h-[60vh] min-h-[400px] w-full relative">
        <Image
          src={defaultImage}
          alt={post.title}
          fill
          sizes="100vw"
          className="object-cover"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-t from-dark to-transparent opacity-70"></div>
        <div className="absolute bottom-0 left-0 w-full p-8 md:p-16">
          <div className="container mx-auto">
            <Link href="/blog" className="inline-flex items-center text-white/80 hover:text-white group mb-6 fadeIn">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 mr-2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
              </svg>
              <span>BACK TO BLOG</span>
            </Link>
            <h1 className="text-3xl md:text-4xl lg:text-5xl text-white font-light max-w-4xl reveal-text">
              {post.title}
            </h1>
            <div className="flex items-center mt-6 fadeIn">
              <div className="w-12 h-12 relative mr-4 overflow-hidden">
                <Image
                  src={post.author_image || '/assets/Restnest-gold.svg'}
                  alt={post.author || 'RestNest Team'}
                  fill
                  sizes="48px"
                  className="object-cover"
                />
              </div>
              <div>
                <div className="text-white font-medium">{post.author || 'RestNest Team'}</div>
                <div className="text-white/70 text-sm">{post.author_title || 'Content Author'} • {formatDate(post.publish_date || post.published_at)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Blog content */}
      <article className="container mx-auto px-4 md:px-8 py-12 md:py-20">
        <div className="max-w-3xl mx-auto">
          <div className="mb-8 pb-6 border-b border-dark/10 fadeIn">
            {post.category && (
              <Link
                href={`/blog?category=${post.category}`}
                className="inline-block py-1 px-3 bg-gold/10 text-gold text-sm rounded-sm hover:bg-gold/20 transition-colors"
              >
                {post.category}
              </Link>
            )}
            {post.excerpt && (
              <p className="text-xl md:text-2xl mt-4 text-dark/80 leading-relaxed">
                {post.excerpt}
              </p>
            )}
          </div>

          <div
            className="blog-content text-dark/80 leading-relaxed fadeIn"
            dangerouslySetInnerHTML={{ __html: post.content || '' }}
          />

          {/* Author section */}
          <div className="mt-12 pt-8 border-t border-dark/10 fadeIn">
            <div className="flex items-center">
              <div className="w-16 h-16 relative mr-5 overflow-hidden">
                <Image
                  src={post.author_image || '/assets/Restnest-gold.svg'}
                  alt={post.author || 'RestNest Team'}
                  fill
                  sizes="64px"
                  className="object-cover"
                />
              </div>
              <div>
                <div className="text-dark font-medium text-lg">{post.author || 'RestNest Team'}</div>
                <div className="text-dark/70">{post.author_title || 'Content Author'}</div>
              </div>
            </div>
          </div>
        </div>
      </article>

      {/* Related articles */}
      {relatedPosts.length > 0 && (
        <div className="bg-light py-16">
          <div className="container mx-auto px-4 md:px-8">
            <h2 className="text-2xl md:text-3xl font-light mb-10 text-center reveal-text">Related Articles</h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {relatedPosts.map((relatedPost, index) => (
                <Link
                  key={relatedPost.id}
                  href={`/blog/${relatedPost.slug}`}
                  className="group fadeIn"
                  style={{ transitionDelay: `${0.1 * index}s` }}
                >
                  <div className="relative h-48 mb-4 overflow-hidden">
                    <Image
                      src={getSupabaseTransformedImageUrl(relatedPost.featured_image_url || '/hero.avif', {
                        width: 720,
                        quality: 40,
                      })}
                      alt={relatedPost.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 33vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="mb-2">
                    <span className="text-sm text-gold">{relatedPost.category || 'Related'}</span>
                  </div>
                  <h3 className="text-xl font-medium mb-2">{relatedPost.title}</h3>
                  <p className="text-dark/70 text-sm">{relatedPost.excerpt || 'Read more about this topic on our blog.'}</p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        /* Blog content styling */
        .blog-content h2 {
          font-size: 1.75rem;
          font-weight: 300;
          margin: 2rem 0 1rem;
          color: #333;
        }

        .blog-content p {
          margin-bottom: 1.25rem;
        }

        .blog-content p.lead {
          font-size: 1.25rem;
          line-height: 1.6;
          margin-bottom: 2rem;
        }

        .blog-content strong {
          font-weight: 600;
          color: #333;
        }

        .blog-content em {
          font-style: italic;
        }

        .blog-content blockquote {
          border-left: 4px solid #ac9576;
          padding-left: 1rem;
          font-style: italic;
          margin: 1rem 0;
        }

        .blog-content a {
          color: #ac9576;
          text-decoration: underline;
        }
      `}</style>
    </main>
  )
}
