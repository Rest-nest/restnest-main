import { useEffect, useState, memo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Popover, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { createPortal } from 'react-dom';
import { getFeaturedProperties, getFeaturedExperiences, type Property, type Experience } from '../lib/queries';
import { getCardImageUrl } from '../lib/imageUtils';
import { getLocationDetails } from '../lib/supabase';

interface HeaderProps {
  transparent?: boolean;
  disableMegaMenus?: boolean;
}

function Header({ transparent = true, disableMegaMenus = true }: HeaderProps) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [propertiesMenuOpen, setPropertiesMenuOpen] = useState(false);
  const [experiencesMenuOpen, setExperiencesMenuOpen] = useState(false);
  const [featuredProperties, setFeaturedProperties] = useState<Property[]>([]);
  const [featuredExperiences, setFeaturedExperiences] = useState<Experience[]>([]);
  const location = useLocation();

  // Fetch featured items on mount with caching
  useEffect(() => {
    const CACHE_KEY_PROPERTIES = 'featured_properties_cache';
    const CACHE_KEY_EXPERIENCES = 'featured_experiences_cache';
    const CACHE_DURATION = 15 * 60 * 1000; // 15 minutes in milliseconds

    const getCachedData = (key: string) => {
      try {
        const cached = localStorage.getItem(key);
        if (cached) {
          const { data, timestamp } = JSON.parse(cached);
          const isExpired = Date.now() - timestamp > CACHE_DURATION;
          if (!isExpired) {
            return data;
          }
        }
      } catch (error) {
        console.error('Error reading cache:', error);
      }
      return null;
    };

    const setCachedData = (key: string, data: any) => {
      try {
        localStorage.setItem(key, JSON.stringify({
          data,
          timestamp: Date.now()
        }));
      } catch (error) {
        console.error('Error setting cache:', error);
      }
    };

    const fetchFeaturedItems = async () => {
      try {
        // Check cache first
        const cachedProperties = getCachedData(CACHE_KEY_PROPERTIES);
        const cachedExperiences = getCachedData(CACHE_KEY_EXPERIENCES);

        if (cachedProperties) {
          setFeaturedProperties(cachedProperties);
        }
        if (cachedExperiences) {
          setFeaturedExperiences(cachedExperiences);
        }

        // If both are cached, no need to fetch
        if (cachedProperties && cachedExperiences) {
          return;
        }

        // Fetch only what's not cached
        const [properties, experiences] = await Promise.all([
          cachedProperties ? Promise.resolve(cachedProperties) : getFeaturedProperties(4),
          cachedExperiences ? Promise.resolve(cachedExperiences) : getFeaturedExperiences(4)
        ]);

        setFeaturedProperties(properties);
        setFeaturedExperiences(experiences);

        // Cache the results
        if (!cachedProperties) {
          setCachedData(CACHE_KEY_PROPERTIES, properties);
        }
        if (!cachedExperiences) {
          setCachedData(CACHE_KEY_EXPERIENCES, experiences);
        }
      } catch (error) {
        console.error('Error fetching featured items:', error);
      }
    };

    fetchFeaturedItems();
  }, []);

  useEffect(() => {
    if (!transparent) return;

    const handleScroll = () => {
      if (window.scrollY > 50) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };

    window.addEventListener('scroll', handleScroll);

    // Check initial scroll position
    if (window.scrollY > 50) {
      setIsScrolled(true);
    }

    return () => window.removeEventListener('scroll', handleScroll);
  }, [transparent]);

  const headerClasses = `w-full z-[999999999999999999999999999999999999999999999999] transition-all duration-500 border-b ${
    transparent ? 'absolute top-0 left-0 border-white/10' : 'bg-white shadow-sm border-dark/5'
  } ${isScrolled && transparent ? 'bg-white/95 backdrop-blur-md shadow-sm border-dark/5' : ''}`;

  const logoSrc = transparent && !isScrolled ? '/assets/Restnest.svg' : '/assets/Restnest-gold.svg';

  const linkClasses = (path: string) => {
    const isActive = location.pathname === path;
    const baseClasses = 'hover:text-gold transition-all duration-300 relative after:absolute after:bottom-0 after:left-0 after:w-full after:h-0.5 after:bg-gold after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-300';
    const colorClasses =
      transparent && !isScrolled ? 'text-white' : 'text-dark';
    const activeClasses = isActive ? 'text-gold after:scale-x-100' : '';
    return `${baseClasses} ${colorClasses} ${activeClasses}`;
  };

  const toggleMobileMenu = () => {
    const event = new CustomEvent('toggleMobileMenu');
    window.dispatchEvent(event);
  };

  return (
    <>
      <header className={headerClasses} id="header">
        <div className="container mx-auto px-6 md:px-10 py-3 md:py-4 flex items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex-shrink-0 z-10 transition-transform hover:scale-105 duration-300">
            <img id="header-logo" src={logoSrc} alt="RestNest - Luxury Vacation Rentals" className="h-10 md:h-11" />
          </Link>

          {/* Main Navigation */}
          <nav className="hidden lg:flex items-center gap-2 absolute left-1/2 -translate-x-1/2">
            <Link
              to="/"
              className={`${linkClasses('/')} px-5 py-2.5 font-semibold text-sm tracking-wide uppercase`}
            >
              Home
            </Link>

            {/* Properties - Conditionally render as link or mega menu */}
            {disableMegaMenus ? (
              <Link
                to="/properties"
                className={`${linkClasses('/properties')} px-5 py-2.5 font-semibold text-sm tracking-wide uppercase`}
              >
                Properties
              </Link>
            ) : (
              <Popover className="relative">
                {({ close }) => (
                  <div
                    onMouseEnter={() => setPropertiesMenuOpen(true)}
                    onMouseLeave={() => setPropertiesMenuOpen(false)}
                  >
                    <Popover.Button
                      as="div"
                      className={`${linkClasses('/properties')} px-5 py-2.5 flex items-center gap-1.5 outline-none cursor-pointer font-semibold text-sm tracking-wide uppercase`}
                    >
                      <span>Properties</span>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="2.5"
                        stroke="currentColor"
                        className={`w-3.5 h-3.5 transition-transform duration-300 ${propertiesMenuOpen ? 'rotate-180' : ''}`}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                      </svg>
                    </Popover.Button>

                    {propertiesMenuOpen && createPortal(
                    <Transition
                      show={propertiesMenuOpen}
                      as={Fragment}
                      enter="transition ease-out duration-300"
                      enterFrom="opacity-0 translate-y-2 scale-95"
                      enterTo="opacity-100 translate-y-0 scale-100"
                      leave="transition ease-in duration-200"
                      leaveFrom="opacity-100 translate-y-0 scale-100"
                      leaveTo="opacity-0 translate-y-2 scale-95"
                    >
                      <Popover.Panel
                        className="fixed inset-x-0 top-[60px] z-[2147483647] pointer-events-auto"
                        onMouseEnter={() => setPropertiesMenuOpen(true)}
                        onMouseLeave={() => setPropertiesMenuOpen(false)}
                      >
                        {/* Invisible bridge to prevent gap hover issue */}
                        <div className="h-[12px]"></div>
                        <div className="w-[90vw] max-w-7xl mx-auto px-6">
                          <div className="overflow-hidden bg-white shadow-2xl border border-dark/5">
                            <div className="px-8 py-7">
                              <div className="flex items-start justify-between mb-6 pb-5 border-b border-gold/20">
                                <div>
                                  <h3 className="text-lg font-semibold text-dark mb-1.5">Featured Properties</h3>
                                  <p className="text-sm text-dark/60 font-light">Handpicked luxury vacation rentals across British Columbia</p>
                                </div>
                                <Link
                                  to="/properties"
                                  onClick={() => {
                                    setPropertiesMenuOpen(false);
                                    close();
                                  }}
                                  className="text-gold hover:bg-gold hover:text-white transition-all px-5 py-2.5 border border-gold flex items-center gap-2 text-sm font-medium tracking-wide group"
                                >
                                  Browse All Properties
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-4 h-4 group-hover:translate-x-0.5 transition-transform">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                                  </svg>
                                </Link>
                              </div>

                              <div className="grid grid-cols-4 gap-6">
                                {featuredProperties.map((property) => {
                                  // Use same logic as homepage - sort by order_index and get first image
                                  let imageUrl = '';
                                  if (property.property_images && property.property_images.length > 0) {
                                    const sortedImages = [...property.property_images].sort((a: any, b: any) => a.order_index - b.order_index);
                                    imageUrl = getCardImageUrl(sortedImages[0].image_url);
                                  } else if (property.featured_image_url) {
                                    imageUrl = getCardImageUrl(property.featured_image_url);
                                  } else {
                                    imageUrl = getCardImageUrl('https://images.unsplash.com/photo-1600585154340-be6161a56a0c');
                                  }

                                  return (
                                  <Link
                                    key={property.id}
                                    to={`/properties/${property.slug}`}
                                    className="group block"
                                    onClick={() => {
                                      setPropertiesMenuOpen(false);
                                      close();
                                    }}
                                  >
                                    <div className="relative overflow-hidden mb-3 aspect-[4/3] bg-gray-100 shadow-sm">
                                      <img
                                        src={imageUrl}
                                        alt={property.title}
                                        className="w-full h-full object-cover group-hover:scale-110 transition-all duration-500 ease-out"
                                      />
                                      <div className="absolute inset-0 bg-gradient-to-t from-dark/60 via-dark/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                      {property.is_featured && (
                                        <div className="absolute top-2 left-2 bg-gold text-white text-[10px] font-semibold px-2 py-1 uppercase tracking-wider">
                                          Featured
                                        </div>
                                      )}
                                    </div>
                                    <h4 className="font-semibold text-dark group-hover:text-gold transition-colors mb-1.5 line-clamp-1 text-sm">
                                      {property.title}
                                    </h4>
                                    <p className="text-xs text-dark/60 mb-2 flex items-center gap-1">
                                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-gold">
                                        <path fillRule="evenodd" d="M9.69 18.933l.003.001C9.89 19.02 10 19 10 19s.11.02.308-.066l.002-.001.006-.003.018-.008a5.741 5.741 0 00.281-.14c.186-.096.446-.24.757-.433.62-.384 1.445-.966 2.274-1.765C15.302 14.988 17 12.493 17 9A7 7 0 103 9c0 3.492 1.698 5.988 3.355 7.584a13.731 13.731 0 002.273 1.765 11.842 11.842 0 00.976.544l.062.029.018.008.006.003zM10 11.25a2.25 2.25 0 100-4.5 2.25 2.25 0 000 4.5z" clipRule="evenodd" />
                                      </svg>
                                      {getLocationDetails(property.location).name}
                                    </p>
                                    <div className="flex items-baseline gap-1">
                                      <p className="text-base font-bold text-gold">
                                        ${property.price_per_night?.toLocaleString()}
                                      </p>
                                      <span className="text-xs text-dark/50">/ {property.price_type === 'month' ? 'month' : 'night'}</span>
                                    </div>
                                  </Link>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      </Popover.Panel>
                    </Transition>,
                    document.body
                    )}
                  </div>
                )}
              </Popover>
            )}

            {/* Experiences - Conditionally render as link or mega menu */}
            {disableMegaMenus ? (
              <Link
                to="/experiences"
                className={`${linkClasses('/experiences')} px-5 py-2.5 font-semibold text-sm tracking-wide uppercase`}
              >
                Experiences
              </Link>
            ) : (
              <Popover className="relative">
                {({ close }) => (
                  <div
                    onMouseEnter={() => setExperiencesMenuOpen(true)}
                    onMouseLeave={() => setExperiencesMenuOpen(false)}
                  >
                    <Popover.Button
                      as="div"
                      className={`${linkClasses('/experiences')} px-5 py-2.5 flex items-center gap-1.5 outline-none cursor-pointer font-semibold text-sm tracking-wide uppercase`}
                    >
                      <span>Experiences</span>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="2.5"
                        stroke="currentColor"
                        className={`w-3.5 h-3.5 transition-transform duration-300 ${experiencesMenuOpen ? 'rotate-180' : ''}`}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                      </svg>
                    </Popover.Button>

                    {experiencesMenuOpen && createPortal(
                    <Transition
                      show={experiencesMenuOpen}
                      as={Fragment}
                      enter="transition ease-out duration-300"
                      enterFrom="opacity-0 translate-y-2 scale-95"
                      enterTo="opacity-100 translate-y-0 scale-100"
                      leave="transition ease-in duration-200"
                      leaveFrom="opacity-100 translate-y-0 scale-100"
                      leaveTo="opacity-0 translate-y-2 scale-95"
                    >
                      <Popover.Panel
                        className="fixed inset-x-0 top-[60px] z-[2147483647] pointer-events-auto"
                        onMouseEnter={() => setExperiencesMenuOpen(true)}
                        onMouseLeave={() => setExperiencesMenuOpen(false)}
                      >
                        {/* Invisible bridge to prevent gap hover issue */}
                        <div className="h-[12px]"></div>
                        <div className="w-[85vw] max-w-6xl mx-auto px-6">
                          <div className="overflow-hidden bg-white shadow-2xl border border-dark/5">
                            <div className="px-8 py-7">
                              <div className="flex items-start justify-between mb-6 pb-5 border-b border-gold/20">
                                <div>
                                  <h3 className="text-lg font-semibold text-dark mb-1.5">Curated Experiences</h3>
                                  <p className="text-sm text-dark/60 font-light">Exclusive activities and adventures for discerning travelers</p>
                                </div>
                                <Link
                                  to="/experiences"
                                  onClick={() => {
                                    setExperiencesMenuOpen(false);
                                    close();
                                  }}
                                  className="text-gold hover:bg-gold hover:text-white transition-all px-5 py-2.5 border border-gold flex items-center gap-2 text-sm font-medium tracking-wide group"
                                >
                                  Explore All Experiences
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-4 h-4 group-hover:translate-x-0.5 transition-transform">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                                  </svg>
                                </Link>
                              </div>

                              <div className="grid grid-cols-4 gap-6">
                                {featuredExperiences.map((experience) => {
                                  // Use same logic as properties - sort by order_index and get first image
                                  let imageUrl = '';
                                  if (experience.experience_images && experience.experience_images.length > 0) {
                                    const sortedImages = [...experience.experience_images].sort((a: any, b: any) => a.order_index - b.order_index);
                                    imageUrl = getCardImageUrl(sortedImages[0].image_url);
                                  } else if (experience.featured_image_url) {
                                    imageUrl = getCardImageUrl(experience.featured_image_url);
                                  } else {
                                    imageUrl = getCardImageUrl('https://images.unsplash.com/photo-1600585154340-be6161a56a0c');
                                  }

                                  return (
                                  <Link
                                    key={experience.id}
                                    to={`/experiences/${experience.slug}`}
                                    className="group block"
                                    onClick={() => {
                                      setExperiencesMenuOpen(false);
                                      close();
                                    }}
                                  >
                                    <div className="relative overflow-hidden mb-3 aspect-[4/3] bg-gray-100 shadow-sm">
                                      <img
                                        src={imageUrl}
                                        alt={experience.title}
                                        className="w-full h-full object-cover group-hover:scale-110 transition-all duration-500 ease-out"
                                      />
                                      <div className="absolute inset-0 bg-gradient-to-t from-dark/60 via-dark/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                      {experience.is_featured && (
                                        <div className="absolute top-2 right-2 bg-gold text-white text-[10px] font-semibold px-2 py-1 uppercase tracking-wider">
                                          Popular
                                        </div>
                                      )}
                                    </div>
                                    <h4 className="font-semibold text-dark group-hover:text-gold transition-colors mb-1.5 line-clamp-1 text-sm">
                                      {experience.title}
                                    </h4>
                                    <p className="text-xs text-dark/60 line-clamp-2 leading-relaxed">
                                      {experience.short_description}
                                    </p>
                                  </Link>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      </Popover.Panel>
                    </Transition>,
                    document.body
                    )}
                  </div>
                )}
              </Popover>
            )}

            <Link
              to="/blog"
              className={`${linkClasses('/blog')} px-5 py-2.5 font-semibold text-sm tracking-wide uppercase`}
            >
              Journal
            </Link>

            <Link
              to="/contact"
              className={`${linkClasses('/contact')} px-5 py-2.5 font-semibold text-sm tracking-wide uppercase`}
            >
              Contact
            </Link>
          </nav>

          {/* CTA Button */}
          <div className="hidden lg:flex items-center gap-4">
            <Link
              to="/properties"
              className="bg-gold hover:bg-gold/90 text-white px-6 py-3 text-sm font-bold tracking-wider transition-all duration-300 shadow-md hover:shadow-lg uppercase border-2 border-gold hover:border-gold/90"
            >
              Book Your Stay
            </Link>
          </div>

          {/* Mobile Menu Button */}
          <button
            onClick={toggleMobileMenu}
            className={`lg:hidden p-2 ${transparent && !isScrolled ? 'text-white' : 'text-dark'}`}
            aria-label="Open navigation menu"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.5"
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>
        </div>
      </header>

      <style>{`
        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </>
  );
}

export default memo(Header, (prevProps, nextProps) => {
  return prevProps.transparent === nextProps.transparent &&
         prevProps.disableMegaMenus === nextProps.disableMegaMenus;
});
