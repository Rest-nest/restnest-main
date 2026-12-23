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

interface LinkedProperty {
  slug: string
  title: string
  imageUrl: string | null
  place: string | null
}

interface ClientBlogPostProps {
  post: BlogPost
  relatedPosts: BlogPost[]
  linkedProperties?: LinkedProperty[]
}

/**
 * Strips the markup the CMS stores so the reading-time figure counts words a
 * reader will actually read, not tag names.
 */
function plainText(html?: string | null): string {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export default function ClientBlogPost({ post, relatedPosts, linkedProperties = [] }: ClientBlogPostProps) {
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

  const words = plainText(post.content).split(' ').filter(Boolean).length
  const readingMinutes = Math.max(1, Math.round(words / 225))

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
                <div className="text-white/70 text-sm">
                  {post.author_title || 'Content Author'} • {formatDate(post.publish_date || post.published_at)}
                  {words > 0 && <> • {readingMinutes} min read</>}
                </div>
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

          {/* Where to stay — the properties this article links to */}
          {linkedProperties.length > 0 && (
            <aside className="mt-14 fadeIn" aria-label="Properties mentioned in this article">
              <div className="flex items-baseline justify-between gap-4 mb-6">
                <h2 className="text-xl md:text-2xl font-light text-dark">Where to stay</h2>
                <Link href="/properties" className="text-sm text-gold hover:underline whitespace-nowrap">
                  All properties
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {linkedProperties.map((property) => (
                  <Link
                    key={property.slug}
                    href={`/properties/${property.slug}`}
                    className="group block border border-dark/10 hover:border-gold/60 transition-colors bg-white"
                  >
                    <div className="relative h-40 overflow-hidden">
                      {property.imageUrl ? (
                        <Image
                          src={getSupabaseTransformedImageUrl(property.imageUrl, { width: 640, quality: 50 })}
                          alt={property.title}
                          fill
                          sizes="(max-width: 640px) 100vw, 50vw"
                          className="object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="w-full h-full bg-light" />
                      )}
                    </div>
                    <div className="p-4">
                      <div className="text-dark font-medium group-hover:text-gold transition-colors">{property.title}</div>
                      {property.place && <div className="text-dark/60 text-sm mt-0.5">{property.place}</div>}
                    </div>
                  </Link>
                ))}
              </div>
            </aside>
          )}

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
                <p className="text-dark/60 text-sm mt-2 max-w-xl">
                  Written for travellers comparing stays across British Columbia. Availability and rates are shown on
                  each property page, never here.
                </p>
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

      {/*
       * jsx global, not plain jsx. A scoped <style jsx> compiles ".blog-content h2"
       * into a hash-qualified selector, and the author HTML injected through
       * dangerouslySetInnerHTML carries no styled-jsx class -- so every rule below
       * would silently miss its target. Verified on staging: the scoped build left
       * the paragraphs of /blog/monthly-luxury-rentals-in-kelowna-a-complete-guide
       * at preflight spacing with unbulleted list items. Safety comes from every
       * rule here being prefixed .blog-content.
       */}
      <style jsx global>{`
        /*
         * blog_posts.content is author HTML rendered through
         * dangerouslySetInnerHTML, and Tailwind's preflight resets every one of these
         * elements to "no list style, no margins" -- so the 340 <li> counted across the
         * 37 Published posts on staging (2026-12-05) render as unindented, unbulleted
         * text. These rules exist for the content that is already published, not only
         * for the drafts the engine writes.
         */
        .blog-content {
          font-size: 1.0625rem;
          line-height: 1.85;
          color: rgba(34, 41, 51, 0.85);
        }

        .blog-content h1,
        .blog-content h2 {
          font-size: 1.75rem;
          font-weight: 300;
          line-height: 1.3;
          margin: 2.5rem 0 1rem;
          color: #222933;
        }

        /* An author-written <h1> inside the body sits under the page's real h1. */
        .blog-content h1 {
          font-size: 1.9rem;
        }

        .blog-content h3 {
          font-size: 1.25rem;
          font-weight: 500;
          margin: 2rem 0 0.75rem;
          color: #222933;
        }

        .blog-content h4 {
          font-size: 1.0625rem;
          font-weight: 600;
          letter-spacing: 0.02em;
          margin: 1.75rem 0 0.5rem;
          color: #222933;
        }

        .blog-content > :first-child {
          margin-top: 0;
        }

        .blog-content p {
          margin-bottom: 1.25rem;
        }

        .blog-content p.lead {
          font-size: 1.25rem;
          line-height: 1.6;
          margin-bottom: 2rem;
        }

        .blog-content ul,
        .blog-content ol {
          margin: 1.4rem 0 1.6rem;
          padding-left: 1.5rem;
        }

        .blog-content ul {
          list-style: disc;
        }

        .blog-content ol {
          list-style: decimal;
        }

        .blog-content li {
          margin-bottom: 0.55rem;
          padding-left: 0.35rem;
          line-height: 1.7;
        }

        .blog-content li::marker {
          color: #ac9576;
        }

        .blog-content ul ul,
        .blog-content ol ol {
          margin: 0.55rem 0 0;
        }

        .blog-content ul ul {
          list-style: circle;
        }

        .blog-content strong {
          font-weight: 600;
          color: #222933;
        }

        .blog-content em {
          font-style: italic;
        }

        .blog-content blockquote {
          border-left: 3px solid #ac9576;
          padding: 0.25rem 0 0.25rem 1.25rem;
          margin: 1.75rem 0;
          font-style: italic;
          color: #222933;
        }

        .blog-content a {
          color: #ac9576;
          font-weight: 500;
          text-decoration: underline;
          text-underline-offset: 3px;
          text-decoration-thickness: 1px;
        }

        .blog-content a:hover {
          color: #8d7455;
        }

        .blog-content hr {
          border: 0;
          border-top: 1px solid rgba(34, 41, 51, 0.15);
          width: 120px;
          margin: 2.5rem 0;
        }

        .blog-content img {
          display: block;
          width: 100%;
          height: auto;
          margin: 1.75rem 0;
        }

        .blog-content code {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 0.9em;
          background: rgba(172, 149, 118, 0.12);
          padding: 0.15rem 0.4rem;
          border-radius: 2px;
        }

        .blog-content pre {
          background: #222933;
          color: #f5f3f0;
          padding: 1rem 1.25rem;
          overflow-x: auto;
          margin: 1.5rem 0;
        }

        .blog-content pre code {
          background: none;
          padding: 0;
          color: inherit;
        }

        .blog-content table {
          width: 100%;
          border-collapse: collapse;
          margin: 1.5rem 0;
          font-size: 0.95rem;
        }

        .blog-content th,
        .blog-content td {
          border-bottom: 1px solid rgba(34, 41, 51, 0.12);
          padding: 0.6rem 0.5rem;
          text-align: left;
        }
      `}</style>
    </main>
  )
}
