import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import Breadcrumbs from '../components/Breadcrumbs';
import StructuredData, { getExperienceSchema } from '../components/StructuredData';
import { getExperienceBySlug, getAllExperiences, getSEOByEntity, type Experience, type ExperienceImage, type SEOSetting } from '../lib/queries';

export default function ExperienceDetail() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [experience, setExperience] = useState<Experience | null>(null);
  const [seoSettings, setSeoSettings] = useState<SEOSetting | null>(null);
  const [relatedExperiences, setRelatedExperiences] = useState<Experience[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.scrollTo(0, 0);
    loadExperience();
  }, [slug]);

  // Force helmet update when SEO data changes (must be before early returns)
  useEffect(() => {
    if (experience) {
      const seoTitle = (seoSettings?.meta_title?.trim() || null) || `${experience.title} | RestNest Luxury Experiences`;
      if (seoTitle) {
        document.title = seoTitle;
      }
    }
  }, [experience, seoSettings]);

  const loadExperience = async () => {
    if (!slug) {
      navigate('/experiences');
      return;
    }

    try {
      const data = await getExperienceBySlug(slug);

      if (!data) {
        navigate('/experiences');
        return;
      }

      setExperience(data);

      // Fetch SEO settings for this experience
      const seo = await getSEOByEntity('experience', data.id);
      setSeoSettings(seo);

      // Fetch related experiences (same category)
      const allExperiences = await getAllExperiences();
      const related = allExperiences
        .filter(exp => exp.id !== data.id && exp.category === data.category && exp.status === 'Published')
        .slice(0, 3);

      setRelatedExperiences(related);
    } catch (error) {
      console.error('Error loading experience:', error);
      navigate('/experiences');
    } finally {
      setLoading(false);
    }
  };

  const formatSeasons = (season: string | null): string => {
    if (!season) return 'ALL SEASONS';
    return season.toUpperCase();
  };

  if (loading) {
    return (
      <Layout title="Loading..." description="Loading experience details">
        <Header transparent={false} />
        <div className="min-h-screen flex items-center justify-center">
          <p className="text-dark/60 text-lg">Loading experience...</p>
        </div>
        <Footer />
      </Layout>
    );
  }

  if (!experience) {
    return null;
  }

  // SEO fallbacks - handle both null and empty string values
  const defaultTitle = `${experience.title} | RestNest Luxury Experiences`;
  const defaultDescription = experience.short_description || `Luxury experience: ${experience.title}. Discover exceptional experiences in British Columbia.`;
  const defaultImage = experience.featured_image_url || '/hero.avif';

  const pageTitle = (seoSettings?.meta_title?.trim() || null) || defaultTitle;
  const pageDescription = (seoSettings?.meta_description?.trim() || null) || defaultDescription;
  const ogTitle = (seoSettings?.og_title?.trim() || null) || pageTitle;
  const ogDescription = (seoSettings?.og_description?.trim() || null) || pageDescription;
  const ogImage = (seoSettings?.og_image_url?.trim() || null) || defaultImage;
  const keywords = (seoSettings?.keywords?.trim() || null) || `${experience.title}, luxury experience, ${experience.category || 'experience'}, ${experience.season || 'all season'}, British Columbia`;
  const canonicalUrl = (seoSettings?.canonical_url?.trim() || null) || `https://restnest.ca/experiences/${experience.slug}`;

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

      {/* Experience Structured Data (TouristAttraction) */}
      <StructuredData
        data={getExperienceSchema({
          name: experience.title,
          description: pageDescription,
          url: canonicalUrl,
          image: ogImage,
          location: experience.location || undefined,
          duration: experience.duration || undefined,
          category: experience.category || undefined,
        })}
      />

      {/* Breadcrumbs */}
      <div className="bg-white/10 backdrop-blur-sm absolute top-[80px] left-0 right-0 z-10">
        <div className="container mx-auto px-4 md:px-8 py-3">
          <Breadcrumbs
            items={[
              { label: 'Home', href: '/' },
              { label: 'Experiences', href: '/experiences' },
              { label: experience.title },
            ]}
            className="text-white/80"
          />
        </div>
      </div>

      {/* Hero Section */}
      <section className="relative min-h-[70vh] flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src={experience.featured_image_url || 'https://placehold.co/800x600?text=Experience+Image'}
            alt={experience.title}
            className="w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-60"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative">
          <div className="max-w-3xl">
            {/* Back to experiences link */}
            <Link to="/experiences" className="inline-flex items-center text-white group mb-8">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 mr-2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
              </svg>
              <span className="group-hover:text-gold transition-colors">BACK TO EXPERIENCES</span>
            </Link>

            <div className="flex items-center gap-3 mb-4">
              {experience.category && (
                <span className="text-gold text-sm uppercase tracking-wider">{experience.category}</span>
              )}
              <span className="text-white/60">•</span>
              <span className="text-white/80 text-sm">{formatSeasons(experience.season)}</span>
              {experience.type === 'Signature Experience' && (
                <>
                  <span className="text-white/60">•</span>
                  <span className="text-gold text-sm uppercase">Signature Experience</span>
                </>
              )}
            </div>

            <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
              {experience.title}
            </h1>

            <div className="h-px w-16 bg-gold my-8"></div>

            <p className="text-white/90 text-lg md:text-xl mb-10 fadeIn max-w-2xl leading-relaxed">
              {experience.short_description}
            </p>

            <a
              href="#booking"
              className="inline-block bg-gold text-white px-8 py-3 hover:bg-opacity-90 transition-all duration-300"
            >
              BOOK THIS EXPERIENCE
            </a>
          </div>
        </div>
      </section>

      {/* Experience Details */}
      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 md:gap-16">
            {/* Left Column - Description */}
            <div className="lg:col-span-2">
              <h2 className="text-2xl md:text-3xl font-light mb-8 reveal-text">About This Experience</h2>
              <div className="space-y-6 text-dark/80 leading-relaxed fadeIn">
                {experience.description && (
                  <div dangerouslySetInnerHTML={{ __html: experience.description }} />
                )}
              </div>

              {/* What's Included */}
              {experience.inclusions && experience.inclusions.length > 0 && (
                <div className="mt-12">
                  <h3 className="text-xl font-light mb-6">What's Included</h3>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {experience.inclusions.map((item: string, index: number) => (
                      <li key={index} className="flex items-center">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold mr-3">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-dark/80">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Right Column - Booking Info */}
            <div className="lg:col-span-1">
              <div className="bg-gray-50 p-6 md:p-8 shadow-sm mb-8">
                <h3 className="text-xl font-light mb-6">Experience Details</h3>

                <div className="space-y-4 divide-y divide-gray-200">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="font-medium">Duration</h4>
                      <p className="text-dark/70">{experience.duration || 'Varies based on customization'}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 pt-4">
                    <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="font-medium">Group Size</h4>
                      <p className="text-dark/70">{experience.group_size || 'Private experience'}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 pt-4">
                    <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="font-medium">Location</h4>
                      <p className="text-dark/70">{experience.location || 'Various locations throughout British Columbia'}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 pt-4">
                    <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="font-medium">Season</h4>
                      <p className="text-dark/70">{formatSeasons(experience.season)}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 pt-4">
                    <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="font-medium">Difficulty</h4>
                      <p className="text-dark/70 capitalize">{experience.difficulty || 'Suitable for all levels'}</p>
                    </div>
                  </div>
                </div>

                <div id="booking" className="mt-8">
                  <Link
                    to="/contact"
                    className="block bg-gold text-white text-center px-8 py-3 hover:bg-opacity-90 transition-all duration-300"
                  >
                    INQUIRE NOW
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Gallery Section */}
      {experience.experience_images && experience.experience_images.length > 0 && (
        <section className="py-16 md:py-24 bg-gray-50">
          <div className="container mx-auto px-4 md:px-8">
            <h2 className="text-2xl md:text-3xl font-light mb-8 reveal-text">Gallery</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {[...experience.experience_images]
                .sort((a, b) => a.order_index - b.order_index)
                .map((image: ExperienceImage, index: number) => (
                  <div
                    key={image.id}
                    className="aspect-[4/3] overflow-hidden fadeIn"
                    style={{ transitionDelay: `${0.1 * index}s` }}
                  >
                    <img
                      src={image.image_url}
                      alt={image.caption || `${experience.title} - Gallery ${index + 1}`}
                      className="w-full h-full object-cover transition-transform duration-700 hover:scale-110"
                      loading="lazy"
                    />
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      {/* Related Experiences */}
      {relatedExperiences.length > 0 && (
        <section className="py-16 md:py-24 bg-white">
          <div className="container mx-auto px-4 md:px-8">
            <h2 className="text-2xl md:text-3xl font-light mb-4 reveal-text">Related Experiences</h2>
            <div className="h-px w-16 bg-gold mb-12"></div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {relatedExperiences.map((relatedExp, index) => (
                <Link
                  key={relatedExp.id}
                  to={`/experiences/${relatedExp.slug}`}
                  className="group block fadeIn"
                  style={{ transitionDelay: `${0.1 * index}s` }}
                >
                  <div className="aspect-[4/3] overflow-hidden mb-4">
                    <img
                      src={relatedExp.featured_image_url || 'https://placehold.co/800x600?text=Experience'}
                      alt={relatedExp.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                  </div>
                  <h3 className="text-xl font-medium mb-2 group-hover:text-gold transition-colors">{relatedExp.title}</h3>
                  <p className="text-dark/70 line-clamp-2">{relatedExp.short_description || 'Discover this amazing experience.'}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Contact CTA */}
      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8 text-center">
          <h2 className="text-2xl md:text-3xl font-light mb-4 reveal-text">Ready to Experience?</h2>
          <p className="text-dark/70 max-w-2xl mx-auto mb-8">
            Our concierge team is available to help you plan every detail of this extraordinary adventure.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link
              to="/contact"
              className="inline-block bg-gold text-white px-8 py-3 hover:bg-opacity-90 transition-all duration-300"
            >
              CONTACT US
            </Link>
            <Link
              to="/experiences"
              className="inline-block border-2 border-dark text-dark px-8 py-3 hover:bg-dark hover:text-white transition-all duration-300"
            >
              EXPLORE MORE EXPERIENCES
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </Layout>
  );
}
