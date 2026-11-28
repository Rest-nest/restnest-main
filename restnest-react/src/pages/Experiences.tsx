import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { getAllExperiences, type Experience } from '../lib/queries';
import { usePageSEO } from '../hooks/useSEO';

export default function Experiences() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/experiences');

  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSeason, setActiveSeason] = useState<string>('winter');

  useEffect(() => {
    window.scrollTo(0, 0);
    loadExperiences();
  }, []);

  const loadExperiences = async () => {
    try {
      // Fetch experiences
      const data = await getAllExperiences();

      // Remove duplicates by slug
      const uniqueExperiences: Experience[] = [];
      const slugs = new Set<string>();

      data.forEach(exp => {
        if (!slugs.has(exp.slug)) {
          slugs.add(exp.slug);
          uniqueExperiences.push(exp);
        }
      });

      setExperiences(uniqueExperiences);
    } catch (error) {
      console.error('Error loading experiences:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatSeasons = (season: string | null): string => {
    if (!season) return 'ALL SEASONS';
    return season.toUpperCase();
  };

  const experienceBelongsInSeason = (exp: Experience, seasonName: string): boolean => {
    if (seasonName === 'all') return true;
    if (!exp.season) return false;
    return exp.season.toLowerCase() === seasonName.toLowerCase();
  };

  const signatureExperiences = experiences.filter(exp => exp.is_featured);

  const getSeasonExperiences = (seasonName: string) => {
    if (seasonName === 'all') return experiences;
    return experiences.filter(exp => experienceBelongsInSeason(exp, seasonName));
  };

  const seasonExperiences = getSeasonExperiences(activeSeason);

  return (
    <Layout
      title={seoSettings?.meta_title}
      description={seoSettings?.meta_description}
      ogTitle={seoSettings?.og_title}
      ogDescription={seoSettings?.og_description}
      ogImage={seoSettings?.og_image_url}
      keywords={seoSettings?.keywords}
      canonicalUrl={seoSettings?.canonical_url || 'https://restnest.ca/experiences'}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Hero Section */}
      <section className="relative h-screen flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=85"
            alt="Luxury helicopter experience"
            className="w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-60"></div>
        </div>

        <div className="container mx-auto px-4 relative text-center">
          <h1 className="text-4xl md:text-5xl lg:text-7xl font-light mb-4 tracking-wider leading-tight text-white reveal-text">
            EXTRAORDINARY <span className="font-light italic">EXPERIENCES</span>
          </h1>
          <div className="h-px w-24 bg-gold my-8 mx-auto"></div>
          <p className="text-white/90 text-lg md:text-xl max-w-3xl mx-auto mb-12 fadeIn">
            Bespoke adventures and unforgettable moments, curated by our expert concierge team
          </p>
          <a
            href="#experiences"
            className="inline-block border-2 border-white text-white px-8 py-3 hover:bg-white hover:text-dark transition-all duration-300"
          >
            EXPLORE EXPERIENCES
          </a>
        </div>
      </section>

      {/* Introduction Section */}
      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto text-center">
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-light mb-8 reveal-text">
              A World Where Adventure Meets Luxury
            </h2>

            <div className="space-y-6 text-dark/80 leading-relaxed text-lg">
              <p className="fadeIn">
                Welcome to British Columbia, the ultimate playground for those who crave unforgettable experiences. At RestNest, our dedicated Concierge Team specializes in crafting once-in-a-lifetime adventures, curating every detail to your personal taste.
              </p>
              <p className="fadeIn" style={{ transitionDelay: '0.1s' }}>
                Whether you're carving pristine powder on world-class slopes in Whistler, sailing through Okanagan's vineyard-lined lakes, exploring Vancouver's vibrant urban scene, or discovering Victoria's coastal charm—each experience is uniquely tailored to highlight British Columbia's extraordinary landscape and culture.
              </p>
              <p className="fadeIn" style={{ transitionDelay: '0.2s' }}>
                It's our commitment to personalized, premium service that transforms every visit into a truly exceptional journey, creating memories that will last a lifetime.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Signature Experiences Showcase */}
      <section id="experiences" className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <h2 className="text-3xl md:text-4xl font-light mb-4 reveal-text">Signature Experiences</h2>
          <div className="h-px w-16 bg-gold mb-16"></div>

          {loading ? (
            <div className="text-center py-12">
              <p className="text-dark/60 text-lg">Loading experiences...</p>
            </div>
          ) : signatureExperiences.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10">
              {signatureExperiences.map((experience, index) => (
                <div
                  key={experience.id}
                  className="relative h-[400px] lg:h-[500px] shadow-lg fadeIn"
                  style={{ transitionDelay: `${0.1 * (index + 1)}s` }}
                >
                  <Link
                    to={`/experiences/${experience.slug}`}
                    className="group relative overflow-hidden block h-full w-full"
                  >
                    <img
                      src={experience.featured_image_url || 'https://images.unsplash.com/photo-1464207687429-7505649dae38?ixlib=rb-4.0.3&w=800&q=80'}
                      alt={experience.title}
                      className="absolute inset-0 w-full h-full object-cover"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-dark to-transparent opacity-70"></div>

                    <div className="absolute bottom-0 left-0 p-6 md:p-8 text-white">
                      <h3 className="text-2xl md:text-3xl font-light mb-3">{experience.title}</h3>
                      <p className="text-white/90 mb-6 max-w-md">{experience.short_description || experience.description}</p>
                      <span className="inline-block border-2 border-white text-white px-6 py-2 text-sm hover:bg-white hover:text-dark transition-all duration-300">
                        DISCOVER
                      </span>
                    </div>

                    {/* Season badge */}
                    {experience.season && (
                      <div className="absolute top-4 right-4 bg-gold py-1 px-3 text-white text-xs uppercase tracking-wider">
                        {formatSeasons(experience.season)}
                      </div>
                    )}
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12">
              <p className="text-dark/60 text-lg">No signature experiences available at the moment.</p>
            </div>
          )}

          {/* More Experiences */}
          <div className="mt-16 text-center">
            <p className="text-dark/70 mb-8 text-lg max-w-3xl mx-auto fadeIn">
              These signature experiences represent just a small selection of what we can arrange. Our concierge team specializes in creating bespoke adventures tailored to your interests and preferences.
            </p>
            <a href="#seasonal-activities" className="inline-flex items-center text-dark group fadeIn" style={{ transitionDelay: '0.2s' }}>
              <span className="mr-4 text-lg tracking-wider group-hover:text-gold transition-colors">DISCOVER MORE ACTIVITIES</span>
              <span className="w-12 h-px bg-gold transition-all duration-300 group-hover:w-24"></span>
            </a>
          </div>
        </div>
      </section>

      {/* Testimonial Section */}
      <section className="py-16 md:py-24 bg-white relative overflow-hidden">
        <div className="absolute inset-0 opacity-5 bg-pattern"></div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-12">
              <div className="text-gold mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" className="w-10 h-10 md:w-16 md:h-16 opacity-40 mx-auto" viewBox="0 0 24 24">
                  <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z"/>
                </svg>
              </div>
              <p className="text-xl md:text-3xl lg:text-4xl font-light mb-8 leading-relaxed text-dark reveal-text">
                The helicopter wine tour was beyond our expectations. RestNest's concierge handled every detail, and our pilot was incredibly knowledgeable about the region. This day was the highlight of our trip to BC.
              </p>
              <div className="flex items-center justify-center">
                <div className="h-px w-12 bg-gold mr-4"></div>
                <p className="text-dark/70">Michael & Stephanie, Vancouver</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Seasonal Activities Section */}
      <section id="seasonal-activities" className="py-16 md:py-32 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-12 md:mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 reveal-text">Activities by Season</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-dark/70 text-lg max-w-3xl mx-auto">
              British Columbia offers distinct seasonal experiences. Explore our curated selection of activities for each time of year.
            </p>
          </div>

          {/* Season Tabs */}
          <div className="mb-12">
            <div className="flex flex-wrap justify-center gap-3 md:gap-6">
              {['winter', 'spring', 'summer', 'fall', 'all'].map((season) => (
                <button
                  key={season}
                  onClick={() => setActiveSeason(season)}
                  className={`px-6 md:px-10 py-3 border-2 transition-colors duration-300 ${
                    activeSeason === season
                      ? 'border-gold bg-gold text-white'
                      : 'border-dark/20 text-dark hover:border-gold hover:text-gold'
                  }`}
                >
                  {season === 'all' ? 'All Seasons' : season.charAt(0).toUpperCase() + season.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Season Content */}
          <div id="season-content">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {seasonExperiences.length > 0 ? (
                seasonExperiences.map((experience, index) => (
                  <Link
                    key={experience.id}
                    to={`/experiences/${experience.slug}`}
                    className="bg-white group p-6 shadow-md fadeIn hover:shadow-lg transition-all duration-300"
                    style={{ transitionDelay: `${0.1 * index}s` }}
                  >
                    <div className="mb-4 text-gold">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-8 h-8">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008z" />
                      </svg>
                    </div>
                    <h3 className="text-xl font-medium mb-3 group-hover:text-gold transition-colors">{experience.title}</h3>
                    <p className="text-dark/70 mb-4">{experience.short_description || experience.description}</p>
                    <div className="flex items-center justify-between">
                      <p className="text-gold text-sm">{formatSeasons(experience.season)}</p>
                      <span className="text-dark/60 text-sm group-hover:text-gold transition-colors">View Details →</span>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="col-span-3 text-center py-12">
                  <p className="text-dark/60 italic">No experiences found for this season.</p>
                  <p className="mt-4">
                    <button
                      onClick={() => setActiveSeason('all')}
                      className="text-gold hover:underline"
                    >
                      View all experiences
                    </button>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Custom Experience Section */}
      <section className="relative py-24 min-h-[70vh]">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1519302959554-a75be0afc82a?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1736&q=80"
            alt="British Columbia landscape"
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-dark opacity-60"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-3xl ml-auto">
            <h2 className="text-3xl md:text-5xl font-light mb-6 text-white reveal-text">
              Beyond the Ordinary
            </h2>
            <div className="h-px w-16 bg-gold mb-8"></div>
            <div className="bg-white/10 backdrop-blur-md p-8 md:p-12 fadeIn">
              <p className="text-white/90 text-lg mb-6 leading-relaxed">
                At RestNest, we believe the most extraordinary experiences are those crafted specifically for you. Our concierge team specializes in creating bespoke adventures tailored to your interests, preferences, and dreams.
              </p>

              <p className="text-white/90 text-lg mb-8 leading-relaxed">
                From helicopter proposals atop glacial peaks to private concerts in ancient forests, from exclusive access to renowned artists' studios to cooking classes with celebrity chefs—the possibilities are limited only by imagination.
              </p>

              <div className="flex flex-col sm:flex-row gap-4 sm:gap-6">
                <Link
                  to="/contact"
                  className="inline-block bg-gold text-white px-8 py-3 hover:bg-opacity-90 transition-all duration-300 text-center"
                >
                  INQUIRE NOW
                </Link>
                <a
                  href="tel:+17785550142"
                  className="inline-block border-2 border-white text-white px-8 py-3 hover:bg-white hover:text-dark transition-all duration-300 text-center"
                >
                  CALL OUR CONCIERGE
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </Layout>
  );
}
