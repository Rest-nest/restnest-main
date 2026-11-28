import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { getAllBlogPosts, type BlogPost } from '../lib/queries';
import { usePageSEO } from '../hooks/useSEO';

export default function Blog() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/blog');

  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<string>('all');

  useEffect(() => {
    window.scrollTo(0, 0);
    loadBlogPosts();
  }, []);

  const loadBlogPosts = async () => {
    try {
      const data = await getAllBlogPosts();
      setBlogPosts(data);
    } catch (error) {
      console.error('Error loading blog posts:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString: string): string => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  // Get unique categories
  const categories = [...new Set(blogPosts.map(p => p.category).filter(Boolean))];

  // Filter posts by category
  const filteredPosts = activeCategory === 'all'
    ? blogPosts
    : blogPosts.filter(post => post.category?.toLowerCase() === activeCategory.toLowerCase());

  const featuredPosts = blogPosts.filter(p => p.is_featured);

  return (
    <Layout
      title={seoSettings?.meta_title}
      description={seoSettings?.meta_description}
      ogTitle={seoSettings?.og_title}
      ogDescription={seoSettings?.og_description}
      ogImage={seoSettings?.og_image_url}
      keywords={seoSettings?.keywords}
      canonicalUrl={seoSettings?.canonical_url || 'https://restnest.ca/blog'}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Hero Section */}
      <section className="relative min-h-[50vh] flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1486312338219-ce68d2c6f44d?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury travel insights"
            className="w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative text-center">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
            Luxury Living <span className="text-gold">Insights</span>
          </h1>

          <div className="h-px w-16 bg-gold mx-auto my-8"></div>

          <p className="text-white/90 text-lg md:text-xl mb-8 fadeIn max-w-2xl mx-auto leading-relaxed">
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
              className={`px-6 py-3 border-2 transition-colors duration-300 ${
                activeCategory === 'all'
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
                className={`px-6 py-3 border-2 transition-colors duration-300 ${
                  activeCategory === category?.toLowerCase()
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
                  <div className="h-60 overflow-hidden">
                    {post.featured_image_url && (
                      <img
                        src={post.featured_image_url}
                        alt={post.title}
                        className="w-full h-full object-cover transition-transform duration-1000 hover:scale-110"
                        loading="lazy"
                      />
                    )}
                  </div>
                  <div className="p-6 md:p-8">
                    <div className="flex items-center mb-4">
                      {post.category && (
                        <span className="text-gold text-sm uppercase tracking-wider">{post.category}</span>
                      )}
                      <span className="mx-2 text-dark/30">•</span>
                      <span className="text-dark/60 text-sm">{formatDate(post.publish_date)}</span>
                    </div>
                    <h3 className="text-xl md:text-2xl font-light text-dark mb-4">{post.title}</h3>
                    {post.excerpt && (
                      <p className="text-dark/70 mb-6 line-clamp-3">{post.excerpt}</p>
                    )}
                    <div className="flex justify-between items-center">
                      <span className="text-dark/60 text-sm">By {post.author}</span>
                      <Link to={`/blog/${post.slug}`} className="text-gold hover:underline">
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

          {loading ? (
            <div className="text-center py-16">
              <p className="text-xl text-dark/60">Loading blog posts...</p>
            </div>
          ) : filteredPosts.length === 0 ? (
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
                  <div className="h-48 overflow-hidden">
                    {post.featured_image_url && (
                      <img
                        src={post.featured_image_url}
                        alt={post.title}
                        className="w-full h-full object-cover transition-transform duration-1000 hover:scale-110"
                        loading="lazy"
                      />
                    )}
                  </div>
                  <div className="p-6">
                    <div className="flex items-center mb-4">
                      {post.category && (
                        <span className="text-gold text-sm uppercase tracking-wider">{post.category}</span>
                      )}
                      <span className="mx-2 text-dark/30">•</span>
                      <span className="text-dark/60 text-sm">{formatDate(post.publish_date)}</span>
                    </div>
                    <h3 className="text-xl font-light text-dark mb-4">{post.title}</h3>
                    {post.excerpt && (
                      <p className="text-dark/70 mb-6 line-clamp-2">{post.excerpt}</p>
                    )}
                    <div className="flex justify-between items-center">
                      <span className="text-dark/60 text-sm">By {post.author}</span>
                      <Link to={`/blog/${post.slug}`} className="text-gold hover:underline">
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

      <Footer />
    </Layout>
  );
}
