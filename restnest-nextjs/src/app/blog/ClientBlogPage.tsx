'use client'

import { useState, useEffect } from 'react'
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
  publish_date?: string
  published_at?: string
  is_featured?: boolean
}

interface ClientBlogPageProps {
  posts: BlogPost[]
}

export default function ClientBlogPage({ posts }: ClientBlogPageProps) {
  const [activeCategory, setActiveCategory] = useState<string>('all')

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

  // Get unique categories
  const categories = [...new Set(posts.map(p => p.category).filter(Boolean))]

  // Filter posts by category
  const filteredPosts = activeCategory === 'all'
    ? posts
    : posts.filter(post => post.category?.toLowerCase() === activeCategory.toLowerCase())

  const featuredPosts = posts.filter(p => p.is_featured)

  return (
    <main className="min-h-screen">
      {/* Hero Section */}
      <section className="relative min-h-[50vh] flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <Image
            src="https://images.unsplash.com/photo-1486312338219-ce68d2c6f44d?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury travel insights"
            fill
            sizes="100vw"
            className="object-cover"
            priority
            style={{ borderRadius: '0' }}
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative text-center">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
            Luxury Living <span className="text-gold">Insights</span>
          </h1>

          <div className="h-px w-16 bg-gold mx-auto my-8"></div>

          <p className="text-white/90 text-lg md:text-xl mb-8 max-w-2xl mx-auto leading-relaxed fadeIn">
            Explore our collection of articles on luxury travel, exclusive experiences, and exceptional properties
          </p>
        </div>
      </section>

      {/* Category Filters */}
      <section className="py-12 bg-white border-b border-gray-100">
        <div className="container mx-auto px-4 md:px-8">
          <div className="flex flex-wrap justify-center gap-3 md:gap-6 fadeIn">
            <button
              onClick={() => setActiveCategory('all')}
              className={`px-6 py-3 border-2 transition-colors duration-300 ${activeCategory === 'all'
                  ? 'border-gold bg-gold text-white'
                  : 'border-dark/20 text-dark hover:border-gold hover:text-gold'
                }`}
            >
              All Topics
            </button>
            {categories.map(category => (
              <button
                key={category}
                onClick={() => setActiveCategory(category?.toLowerCase() || 'all')}
                className={`px-6 py-3 border-2 transition-colors duration-300 ${activeCategory === category?.toLowerCase()
                    ? 'border-gold bg-gold text-white'
                    : 'border-dark/20 text-dark hover:border-gold hover:text-gold'
                  }`}
              >
                {category}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Posts Section */}
      {featuredPosts.length > 0 && activeCategory === 'all' && (
        <section className="py-16 md:py-24 bg-gray-50">
          <div className="container mx-auto px-4 md:px-8">
            <h2 className="text-2xl md:text-3xl font-light mb-12 text-dark text-center reveal-text">Featured Articles</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-6xl mx-auto">
              {featuredPosts.map((post, index) => (
                <div
                  key={post.id}
                  className="bg-white shadow-lg overflow-hidden transition-transform duration-300 hover:-translate-y-2 fadeIn"
                  style={{ transitionDelay: `${0.1 * index}s` }}
                >
                  <div className="h-60 overflow-hidden relative">
                    {post.featured_image_url ? (
                      <Image
                        src={getSupabaseTransformedImageUrl(post.featured_image_url, {
                          width: 900,
                          quality: 40,
                        })}
                        alt={post.title}
                        fill
                        style={{ borderRadius: '0' }}
                        sizes="(max-width: 768px) 100vw, 50vw"
                        className="object-cover transition-transform duration-1000 hover:scale-110"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gray-200">
                        <span className="text-gray-400">No image</span>
                      </div>
                    )}
                  </div>
                  <div className="p-6 md:p-8">
                    <div className="flex items-center mb-4">
                      {post.category && (
                        <span className="text-gold text-sm uppercase tracking-wider">{post.category}</span>
                      )}
                      <span className="mx-2 text-dark/30">•</span>
                      <span className="text-dark/60 text-sm">{formatDate(post.publish_date || post.published_at)}</span>
                    </div>
                    <h3 className="text-xl md:text-2xl font-light text-dark mb-4">{post.title}</h3>
                    {post.excerpt && (
                      <p className="text-dark/70 mb-6 line-clamp-3">{post.excerpt}</p>
                    )}
                    <div className="flex justify-between items-center">
                      <span className="text-dark/60 text-sm">By {post.author || 'RestNest Team'}</span>
                      <Link href={`/blog/${post.slug}`} className="text-gold hover:underline">
                        Read More
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* All Blog Posts Grid */}
      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <h2 className="text-2xl md:text-3xl font-light mb-12 text-dark text-center reveal-text">
            {activeCategory === 'all' ? 'Latest Articles' : `${categories.find(c => c?.toLowerCase() === activeCategory)} Articles`}
          </h2>

          {filteredPosts.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-xl text-dark/60">No blog posts available at the moment.</p>
              <p className="text-dark/50 mt-2">Check back soon for new content!</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
              {filteredPosts.map((post, index) => (
                <div
                  key={post.id}
                  className="bg-white shadow-md overflow-hidden transition-transform duration-300 hover:-translate-y-2 fadeIn"
                  style={{ transitionDelay: `${0.1 * index}s` }}
                >
                  <div className="h-48 overflow-hidden relative">
                    {post.featured_image_url ? (
                      <Image
                        src={getSupabaseTransformedImageUrl(post.featured_image_url, {
                          width: 720,
                          quality: 40,
                        })}
                        alt={post.title}
                        fill
                        style={{ borderRadius: '0' }}
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        className="object-cover transition-transform duration-1000 hover:scale-110"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gray-200">
                        <span className="text-gray-400">No image</span>
                      </div>
                    )}
                  </div>
                  <div className="p-6">
                    <div className="flex items-center mb-4">
                      {post.category && (
                        <span className="text-gold text-sm uppercase tracking-wider">{post.category}</span>
                      )}
                      <span className="mx-2 text-dark/30">•</span>
                      <span className="text-dark/60 text-sm">{formatDate(post.publish_date || post.published_at)}</span>
                    </div>
                    <h3 className="text-xl font-light text-dark mb-4">{post.title}</h3>
                    {post.excerpt && (
                      <p className="text-dark/70 mb-6 line-clamp-2">{post.excerpt}</p>
                    )}
                    <div className="flex justify-between items-center">
                      <span className="text-dark/60 text-sm">By {post.author || 'RestNest Team'}</span>
                      <Link href={`/blog/${post.slug}`} className="text-gold hover:underline">
                        Read More
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
