import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import Breadcrumbs from '../components/Breadcrumbs';
import StructuredData, { getBlogPostSchema } from '../components/StructuredData';
import { getBlogPostBySlug, getAllBlogPosts, getSEOByEntity, type BlogPost, type SEOSetting } from '../lib/queries';

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [seoSettings, setSeoSettings] = useState<SEOSetting | null>(null);
  const [relatedPosts, setRelatedPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.scrollTo(0, 0);
    loadBlogPost();
  }, [slug]);

  // Force helmet update when SEO data changes (must be before early returns)
  useEffect(() => {
    if (post) {
      const seoTitle = (seoSettings?.meta_title?.trim() || null) || `${post.title} | RestNest Blog`;
      if (seoTitle) {
        document.title = seoTitle;
      }
    }
  }, [post, seoSettings]);

  const loadBlogPost = async () => {
    if (!slug) {
      navigate('/blog');
      return;
    }

    try {
      const data = await getBlogPostBySlug(slug);

      if (!data) {
        navigate('/blog');
        return;
      }

      setPost(data);

      // Fetch SEO settings for this blog post
      const seo = await getSEOByEntity('blog', data.id);
      setSeoSettings(seo);

      // Fetch related posts (latest 4 posts, then filter out current to get 3)
      const allRecentPosts = await getAllBlogPosts();
      const related = allRecentPosts
        .filter(p => p.id !== data.id && p.status === 'Published')
        .slice(0, 3);

      setRelatedPosts(related);
    } catch (error) {
      console.error('Error loading blog post:', error);
      navigate('/blog');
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-gold mb-4"></div>
          <p className="text-dark/60 text-lg">Loading blog post...</p>
        </div>
      </div>
    );
  }

  if (!post) {
    return null;
  }

  // SEO fallbacks - handle both null and empty string values
  const defaultTitle = `${post.title} | RestNest Blog`;
  const defaultDescription = post.excerpt || `Read ${post.title} on the RestNest blog.`;
  const defaultImage = post.featured_image_url || '/hero.avif';

  const pageTitle = (seoSettings?.meta_title?.trim() || null) || defaultTitle;
  const pageDescription = (seoSettings?.meta_description?.trim() || null) || defaultDescription;
  const ogTitle = (seoSettings?.og_title?.trim() || null) || pageTitle;
  const ogDescription = (seoSettings?.og_description?.trim() || null) || pageDescription;
  const ogImage = (seoSettings?.og_image_url?.trim() || null) || defaultImage;
  const keywords = (seoSettings?.keywords?.trim() || null) || `${post.title}, RestNest, luxury travel, ${post.category || 'travel'}, British Columbia`;
  const canonicalUrl = (seoSettings?.canonical_url?.trim() || null) || `https://restnest.ca/blog/${post.slug}`;

  return (
    <Layout
      title={pageTitle}
      description={pageDescription}
      ogTitle={ogTitle}
      ogDescription={ogDescription}
      ogImage={ogImage}
      keywords={keywords}
      canonicalUrl={canonicalUrl}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Article Structured Data */}
      <StructuredData
        data={getBlogPostSchema({
          title: post.title,
          description: pageDescription,
          url: canonicalUrl,
          image: ogImage,
          author: post.author || 'RestNest Team',
          publishDate: post.publish_date,
          modifiedDate: post.updated_at || undefined,
          category: post.category || undefined,
        })}
      />

      {/* Breadcrumbs */}
      <div className="bg-white border-b border-gray-100">
        <div className="container mx-auto px-4 md:px-8 py-3">
          <Breadcrumbs
            items={[
              { label: 'Home', href: '/' },
              { label: 'Blog', href: '/blog' },
              { label: post.title },
            ]}
          />
        </div>
      </div>

      {/* Blog header */}
      <div className="h-[60vh] min-h-[400px] w-full relative">
        {post.featured_image_url && (
          <img
            src={post.featured_image_url}
            alt={post.title}
            className="w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-dark to-transparent opacity-70"></div>
        <div className="absolute bottom-0 left-0 w-full p-8 md:p-16">
          <div className="container mx-auto">
            <Link to="/blog" className="inline-flex items-center text-white/80 hover:text-white group mb-6">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 mr-2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
              </svg>
              <span>BACK TO BLOG</span>
            </Link>
            <h1 className="text-3xl md:text-4xl lg:text-5xl text-white font-light max-w-4xl">
              {post.title}
            </h1>
            <div className="flex items-center mt-6">
              <img
                src={post.author_image || '/assets/Restnest-gold.svg'}
                alt={post.author}
                className="w-12 h-12 object-cover mr-4"
              />
              <div>
                <div className="text-white font-medium">{post.author}</div>
                <div className="text-white/70 text-sm">{post.author_title || 'Content Author'} • {formatDate(post.publish_date)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Blog content */}
      <article className="container mx-auto px-4 md:px-8 py-12 md:py-20">
        <div className="max-w-3xl mx-auto">
          <div className="mb-8 pb-6 border-b border-dark/10">
            {post.category && (
              <Link
                to={`/blog?category=${post.category}`}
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
            className="blog-content text-dark/80 leading-relaxed"
            dangerouslySetInnerHTML={{ __html: post.content || '' }}
          />

          {/* Author section */}
          <div className="mt-12 pt-8 border-t border-dark/10">
            <div className="flex items-center">
              <img
                src={post.author_image || '/assets/Restnest-gold.svg'}
                alt={post.author}
                className="w-16 h-16 object-cover mr-5"
              />
              <div>
                <div className="text-dark font-medium text-lg">{post.author}</div>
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
            <h2 className="text-2xl md:text-3xl font-light mb-10 text-center">Related Articles</h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {relatedPosts.map((relatedPost) => (
                <Link key={relatedPost.id} to={`/blog/${relatedPost.slug}`} className="group">
                  <div className="relative h-48 mb-4 overflow-hidden">
                    <img
                      src={relatedPost.featured_image_url || ''}
                      alt={relatedPost.title}
                      className="w-full h-full object-cover"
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

      <Footer />

      <style>{`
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
          border-left: 4px solid var(--gold);
          padding-left: 1rem;
          font-style: italic;
          margin: 1rem 0;
        }

        .blog-content a {
          color: var(--gold);
          text-decoration: underline;
        }
      `}</style>
    </Layout>
  );
}
