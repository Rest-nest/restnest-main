import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import FilterBar from '../components/FilterBar';
import Newsletter from '../components/Newsletter';
import PropertiesMap from '../components/PropertiesMap';
import { ResponsiveImage } from '../components/ResponsiveImage';
import { getAllProperties, getUniqueLocations, type Property } from '../lib/queries';
import { usePageSEO } from '../hooks/useSEO';
import { getLocationDetails } from '../lib/supabase';
import { trackSearch } from '../utils/metaPixel';

// Declare Swiper on window
declare global {
  interface Window {
    Swiper: any;
  }
}

const PROPERTIES_PER_PAGE = 12;

export default function Properties() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/properties');

  const [searchParams, setSearchParams] = useSearchParams();
  const [properties, setProperties] = useState<Property[]>([]);
  const [cities, setCities] = useState<Array<{ name: string; value: string }>>([]);
  const [_loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [hoveredPropertyId, setHoveredPropertyId] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(true);

  // Memoize filters from URL to prevent unnecessary re-renders
  const filters = useMemo(() => ({
    cityFilters: searchParams.getAll('location'),
    amenityFilters: searchParams.getAll('amenity'),
    minGuests: searchParams.get('minGuests') || '1',
    maxGuests: searchParams.get('maxGuests') || '16',
    sortOption: searchParams.get('sort') || 'recommended',
  }), [searchParams]);

  // Load initial data
  useEffect(() => {
    const fetchData = async () => {
      try {
        const allProperties = await getAllProperties();
        setProperties(allProperties);

        const locations = await getUniqueLocations();
        const cityOptions = locations.map((loc) => ({
          name: loc,
          value: loc.toLowerCase()
        }));
        setCities(cityOptions.length > 0 ? cityOptions : [
          { name: 'Whistler', value: 'whistler' },
          { name: 'Kelowna', value: 'kelowna' },
          { name: 'Vancouver', value: 'vancouver' }
        ]);
      } catch (error) {
        console.error('Error loading properties:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  // Memoized filtered and sorted properties to prevent infinite loops
  const filteredProperties = useMemo(() => {
    if (properties.length === 0) return [];

    let filtered = [...properties];

    // Apply location filters
    if (filters.cityFilters.length > 0) {
      filtered = filtered.filter((property) => {
        const propertyLocation = getLocationDetails(property.location).name.toLowerCase();
        return filters.cityFilters.some(
          (location: string) =>
            propertyLocation.includes(location.toLowerCase()) ||
            location.toLowerCase().includes(propertyLocation)
        );
      });
    }

    // Apply amenity filters
    if (filters.amenityFilters.length > 0) {
      filtered = filtered.filter((property) => {
        if (!property.property_amenities || property.property_amenities.length === 0) return false;
        const propertyAmenities = property.property_amenities.map((a: any) => a.amenities.name.toLowerCase());
        return filters.amenityFilters.some((amenity: string) => propertyAmenities.includes(amenity.toLowerCase()));
      });
    }

    // Apply guest filters
    const minGuestsNum = parseInt(filters.minGuests);
    const maxGuestsNum = parseInt(filters.maxGuests);
    if (minGuestsNum !== 1 || maxGuestsNum !== 16) {
      filtered = filtered.filter((property) => {
        const propertyGuests = property.max_guests || 0;
        return propertyGuests >= minGuestsNum && propertyGuests <= maxGuestsNum;
      });
    }

    // Apply sorting
    const sorted = [...filtered].sort((a, b) => {
      switch (filters.sortOption) {
        case 'price-low':
          return (a.price_per_night || 0) - (b.price_per_night || 0);
        case 'price-high':
          return (b.price_per_night || 0) - (a.price_per_night || 0);
        case 'recommended':
        default:
          // First sort by featured status
          if (a.is_featured && !b.is_featured) return -1;
          if (!a.is_featured && b.is_featured) return 1;

          // Then by display_order (lower numbers first)
          const orderA = a.display_order || 9999;
          const orderB = b.display_order || 9999;
          if (orderA !== orderB) return orderA - orderB;

          // Finally by creation date (newest first)
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
    });

    return sorted;
  }, [properties, filters]);

  // Paginated properties
  const paginatedProperties = useMemo(() => {
    const startIndex = (currentPage - 1) * PROPERTIES_PER_PAGE;
    const endIndex = startIndex + PROPERTIES_PER_PAGE;
    return filteredProperties.slice(startIndex, endIndex);
  }, [filteredProperties, currentPage]);

  const totalPages = Math.ceil(filteredProperties.length / PROPERTIES_PER_PAGE);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filters]);

  // Scroll to top when page changes
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentPage]);

  // Initialize Swiper carousels
  useEffect(() => {
    if (paginatedProperties.length === 0) return;

    const timer = setTimeout(() => {
      if (typeof window.Swiper === 'undefined') return;

      const propertyCards = document.querySelectorAll('.property-card');

      propertyCards.forEach((card) => {
        const swiperContainer = card.querySelector('.swiper');
        if (!swiperContainer) return;

        new window.Swiper(swiperContainer, {
          slidesPerView: 1,
          spaceBetween: 0,
          effect: 'slide',
          allowTouchMove: true,
          touchStartPreventDefault: false,
          speed: 400,
          pagination: {
            el: swiperContainer.querySelector('.swiper-pagination'),
            clickable: true,
            dynamicBullets: false
          },
          navigation: {
            nextEl: swiperContainer.querySelector('.swiper-button-next'),
            prevEl: swiperContainer.querySelector('.swiper-button-prev')
          },
          grabCursor: true,
          loop: false,
          preloadImages: true,
          watchSlidesProgress: true
        });
      });
    }, 150);

    return () => clearTimeout(timer);
  }, [paginatedProperties]);

  const handleFilterChange = useCallback((filterValues: {
    locations: string[];
    amenities: string[];
    minGuests: string;
    maxGuests: string;
    sort: string;
  }) => {
    const newParams = new URLSearchParams();

    // Add location filters
    filterValues.locations.forEach((loc) => {
      newParams.append('location', loc);
    });

    // Add amenity filters
    filterValues.amenities.forEach((am) => {
      newParams.append('amenity', am);
    });

    // Add guest filters (only if not default)
    if (filterValues.minGuests !== '1') {
      newParams.set('minGuests', filterValues.minGuests);
    }
    if (filterValues.maxGuests !== '16') {
      newParams.set('maxGuests', filterValues.maxGuests);
    }

    // Add sort filter (only if not default)
    if (filterValues.sort !== 'recommended') {
      newParams.set('sort', filterValues.sort);
    }

    // Track search event
    trackSearch({
      search_string: `${filterValues.locations.join(', ')} ${filterValues.minGuests}-${filterValues.maxGuests} guests`,
      content_category: filterValues.locations.join(', ') || 'all_locations',
    });

    setSearchParams(newParams);
  }, [setSearchParams]);

  const activeFilters = useMemo(() => {
    const active = [...filters.cityFilters, ...filters.amenityFilters];
    if (filters.minGuests !== '1' || filters.maxGuests !== '16') active.push('guests');
    return active;
  }, [filters]);

  return (
    <Layout
      title={seoSettings?.meta_title || 'Luxury Properties | RestNest'}
      description={
        seoSettings?.meta_description ||
        "Browse our exclusive collection of luxury vacation rentals in British Columbia. From waterfront estates to mountain chalets, find your perfect RestNest property."
      }
      ogTitle={seoSettings?.og_title}
      ogDescription={seoSettings?.og_description}
      ogImage={seoSettings?.og_image_url}
      keywords={seoSettings?.keywords}
      canonicalUrl={seoSettings?.canonical_url || 'https://restnest.ca/properties'}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Hero section */}
      <section className="h-[40vh] md:h-[50vh] relative flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <ResponsiveImage
            src="/hero.avif"
            alt="Luxury properties"
            className="w-full h-full object-cover"
            priority={true}
            sizes="100vw"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-dark/60 via-dark/50 to-dark/60"></div>
        </div>

        <div className="text-center text-white px-4 relative max-w-4xl mx-auto">
          <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-7xl font-light mb-3 md:mb-4 tracking-wider leading-tight">
            DISCOVER YOUR PERFECT RETREAT
          </h1>
          <div className="h-px w-12 md:w-16 bg-gold mx-auto mb-3 md:mb-4"></div>
          <p className="text-base md:text-lg lg:text-xl font-light tracking-wide opacity-90 max-w-2xl mx-auto">
            Explore our curated collection of luxury vacation rentals across British Columbia
          </p>
        </div>
      </section>

      {/* Filter bar */}
      <FilterBar
        activeFilters={activeFilters}
        activeCities={filters.cityFilters}
        activeAmenities={filters.amenityFilters}
        minGuests={filters.minGuests}
        maxGuests={filters.maxGuests}
        activeSort={filters.sortOption}
        cities={cities}
        onFilterChange={handleFilterChange}
      />

      {/* Map Section */}
      {filteredProperties.length > 0 && (
        <section className="bg-dark/5 border-b border-dark/10">
          <div className="container mx-auto px-4 md:px-8 py-8 md:py-12">
            {/* Map Toggle */}
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-xl md:text-2xl font-light text-dark flex items-center gap-3">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
                  </svg>
                  Explore on Map
                </h2>
                <p className="text-dark/60 text-sm mt-1">
                  Discover our properties across British Columbia
                </p>
              </div>
              <button
                onClick={() => setShowMap(!showMap)}
                className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-all duration-300 ${
                  showMap
                    ? 'bg-gold text-white'
                    : 'bg-white border border-dark/20 text-dark hover:border-gold hover:text-gold'
                }`}
              >
                {showMap ? (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>
                    Hide Map
                  </>
                ) : (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
                    </svg>
                    Show Map
                  </>
                )}
              </button>
            </div>

            {/* Map Component */}
            {showMap && (
              <PropertiesMap
                properties={filteredProperties}
                hoveredPropertyId={hoveredPropertyId}
                onPropertyHover={setHoveredPropertyId}
              />
            )}
          </div>
        </section>
      )}

      {/* Properties grid */}
      <section className="py-12 md:py-20 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          {/* Results summary */}
          <div className="mb-6 md:mb-8 flex justify-between items-start md:items-center flex-col md:flex-row gap-3 md:gap-4">
                <div>
                  <h2 className="text-xl md:text-2xl font-light text-dark">
                    {filteredProperties.length === 0 ? (
                      'No Properties Found'
                    ) : (
                      <>
                        {filteredProperties.length === 1 ? (
                          <span><strong className="font-semibold">1</strong> Luxury Property</span>
                        ) : (
                          <span><strong className="font-semibold">{filteredProperties.length}</strong> Luxury Properties</span>
                        )}
                        {activeFilters.length > 0 && (
                          <span className="text-dark/60 text-base md:text-lg ml-2 block md:inline mt-1 md:mt-0">
                            matching your criteria
                          </span>
                        )}
                      </>
                    )}
                  </h2>
                  {totalPages > 1 && (
                    <p className="text-xs md:text-sm text-dark/60 mt-1.5">
                      Showing {((currentPage - 1) * PROPERTIES_PER_PAGE) + 1}-{Math.min(currentPage * PROPERTIES_PER_PAGE, filteredProperties.length)} of {filteredProperties.length}
                    </p>
                  )}
                </div>

                {activeFilters.length > 0 && filteredProperties.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSearchParams(new URLSearchParams())}
                    className="text-sm text-dark/60 hover:text-gold underline transition-colors flex-shrink-0"
                  >
                    Clear all filters
                  </button>
                )}
              </div>

              <div id="properties-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-8">
                {filteredProperties.length === 0 ? (
                <div className="col-span-full flex flex-col items-center justify-center py-20 text-center max-w-2xl mx-auto">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.5"
                    stroke="currentColor"
                    className="w-20 h-20 text-gold/50 mb-6"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM10.5 7.5v6m3-3h-6"
                    />
                  </svg>
                  <h3 className="text-2xl font-light mb-3 text-dark">No Properties Match Your Search</h3>
                  <p className="text-dark/70 mb-2 leading-relaxed">
                    We couldn't find any luxury properties matching your current filters.
                  </p>
                  <p className="text-dark/60 text-sm mb-8">
                    Try adjusting your location, dates, or amenity preferences to see more options.
                  </p>
                  <div className="flex gap-4 flex-wrap justify-center">
                    <button
                      type="button"
                      onClick={() => setSearchParams(new URLSearchParams())}
                      className="px-8 py-3 bg-gold text-white hover:bg-opacity-90 transition-all duration-300 shadow-md hover:shadow-lg"
                    >
                      View All Properties
                    </button>
                    <Link
                      to="/contact"
                      className="px-8 py-3 border-2 border-dark/20 text-dark hover:border-gold hover:text-gold transition-all duration-300"
                    >
                      Contact Us for Help
                    </Link>
                  </div>
                </div>
              ) : (
                paginatedProperties.map((property, index) => {
                const propertyImages = [];
                if (property.property_images && property.property_images.length > 0) {
                  const sortedImages = [...property.property_images].sort((a, b) => a.order_index - b.order_index);
                  // Limit to 3 images max for better performance
                  for (let i = 0; i < Math.min(sortedImages.length, 3); i++) {
                    propertyImages.push(sortedImages[i].image_url);
                  }
                } else if (property.featured_image_url) {
                  propertyImages.push(property.featured_image_url);
                } else {
                  propertyImages.push('/propertiescover.jpg');
                }

                const priceDisplay = property.price_type === 'inquire'
                  ? 'Inquire for pricing'
                  : `$${property.price_per_night?.toLocaleString() || 0} / ${property.price_type === 'month' ? 'Month' : 'Night'}`;
                const swiperId = `property-swiper-${index}`;

                const isHovered = hoveredPropertyId === property.id;

                return (
                  <Link
                    key={property.id}
                    to={`/properties/${property.slug}`}
                    className={`block group property-card ${isHovered ? 'map-hovered' : ''}`}
                    aria-label={`View details for ${property.title}`}
                    onMouseEnter={() => setHoveredPropertyId(property.id)}
                    onMouseLeave={() => setHoveredPropertyId(null)}
                  >
                    <div className={`bg-white overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 border hover:border-gold/30 ${isHovered ? 'border-gold shadow-lg ring-2 ring-gold/20' : 'border-dark/10'}`}>
                      <div className="relative overflow-hidden h-[200px] sm:h-[220px] md:h-[240px] bg-gray-100">
                        <div className={`swiper ${swiperId}`} style={{ height: '100%' }}>
                          <div className="swiper-wrapper">
                            {propertyImages.map((imgSrc, imgIndex) => (
                              <div key={imgIndex} className="swiper-slide">
                                <ResponsiveImage
                                  src={imgSrc}
                                  alt={`${property.title} - Image ${imgIndex + 1}`}
                                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                                  priority={imgIndex === 0 && index < 4}
                                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                                />
                              </div>
                            ))}
                          </div>
                          {propertyImages.length > 1 && (
                            <>
                              <div className="swiper-pagination"></div>
                              <div className="swiper-button-next"></div>
                              <div className="swiper-button-prev"></div>
                            </>
                          )}
                        </div>

                        {/* Property badge if featured */}
                        {property.is_featured && (
                          <div className="absolute top-0 left-0 bg-gold text-white px-4 py-1.5 text-xs font-semibold uppercase tracking-widest">
                            Featured
                          </div>
                        )}
                      </div>
                      <div className="p-4">
                        <h3 className="text-lg font-medium mb-2 text-dark group-hover:text-gold transition-colors line-clamp-2">
                          {property.title}
                        </h3>

                        <div className="flex items-center gap-1 text-dark/60 text-sm mb-3">
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth="1.5"
                            stroke="currentColor"
                            className="w-4 h-4 flex-shrink-0"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                          </svg>
                          <span className="truncate">{getLocationDetails(property.location).name || 'Location TBD'}</span>
                        </div>

                        <div className="border-t border-dark/10 pt-3 mt-3">
                          <div className="grid grid-cols-3 gap-2 mb-3">
                            <div className="flex flex-col items-center text-center" title={`Sleeps ${property.max_guests || 0} guests`}>
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth="1.5"
                                stroke="currentColor"
                                className="w-5 h-5 text-dark/60 mb-1"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
                                />
                              </svg>
                              <span className="text-xs text-dark/70 font-medium">{property.max_guests || 0}</span>
                              <span className="text-xs text-dark/50 mt-0.5">Guest{property.max_guests !== 1 ? 's' : ''}</span>
                            </div>
                            <div className="flex flex-col items-center text-center border-x border-dark/10" title={`${property.bedrooms || 0} bedroom${property.bedrooms === 1 ? '' : 's'}`}>
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth="1.5"
                                stroke="currentColor"
                                className="w-5 h-5 text-dark/60 mb-1"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M3 10.5h18M3 18h18M3 18V6.75a.75.75 0 01.75-.75H6a.75.75 0 01.75.75V10.5M21 18V10.5a3 3 0 00-3-3h-3.75a.75.75 0 00-.75.75V10.5"
                                />
                              </svg>
                              <span className="text-xs text-dark/70 font-medium">{property.bedrooms || 0}</span>
                              <span className="text-xs text-dark/50 mt-0.5">Bed{property.bedrooms !== 1 ? 's' : ''}</span>
                            </div>
                            <div className="flex flex-col items-center text-center" title={`${property.bathrooms || 0} bathroom${property.bathrooms === 1 ? '' : 's'}`}>
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth="1.5"
                                stroke="currentColor"
                                className="w-5 h-5 text-dark/60 mb-1"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M8 4h8m-4 0v2.25M6 9h12M6 9v10.5M18 9v10.5M9 13.5v.01M12 13.5v.01M15 13.5v.01M9 16.5v.01M12 16.5v.01M15 16.5v.01"
                                />
                              </svg>
                              <span className="text-xs text-dark/70 font-medium">{property.bathrooms || 0}</span>
                              <span className="text-xs text-dark/50 mt-0.5">Bath{property.bathrooms !== 1 ? 's' : ''}</span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-3 border-t border-dark/10">
                            <span className="text-xs uppercase tracking-wide text-dark/50">From</span>
                            <span className="text-base font-semibold text-gold">{priceDisplay}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
                })
              )}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="mt-12 md:mt-16 border-t border-dark/10 pt-6 md:pt-8">
                  <div className="flex justify-center items-center gap-1.5 md:gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                      disabled={currentPage === 1}
                      className="px-3 md:px-4 py-2 border border-dark/20 text-dark disabled:opacity-30 disabled:cursor-not-allowed hover:bg-gold hover:text-white hover:border-gold transition-all duration-300 flex items-center gap-1.5 md:gap-2 text-sm md:text-base"
                      aria-label="Previous page"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="1.5"
                        stroke="currentColor"
                        className="w-4 h-4 md:w-5 md:h-5"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                      </svg>
                      <span className="hidden sm:inline">Previous</span>
                      <span className="sm:hidden">Prev</span>
                    </button>

                  {/* Page numbers */}
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                    // Show first page, last page, current page, and pages around current
                    const showPage =
                      pageNum === 1 ||
                      pageNum === totalPages ||
                      (pageNum >= currentPage - 1 && pageNum <= currentPage + 1);

                    // Show ellipsis
                    const showEllipsisBefore = pageNum === currentPage - 2 && currentPage > 3;
                    const showEllipsisAfter = pageNum === currentPage + 2 && currentPage < totalPages - 2;

                    if (showEllipsisBefore || showEllipsisAfter) {
                      return (
                        <span key={pageNum} className="px-2 text-dark/40">
                          ...
                        </span>
                      );
                    }

                    if (!showPage) return null;

                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        className={`min-w-[40px] md:min-w-[44px] px-3 md:px-4 py-2 transition-all duration-300 text-sm md:text-base ${
                          currentPage === pageNum
                            ? 'bg-gold text-white border-gold shadow-md'
                            : 'border border-dark/20 text-dark hover:bg-gold/10 hover:border-gold/50'
                        } border`}
                        aria-label={`Go to page ${pageNum}`}
                        aria-current={currentPage === pageNum ? 'page' : undefined}
                      >
                        {pageNum}
                      </button>
                    );
                  })}

                    <button
                      type="button"
                      onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                      disabled={currentPage === totalPages}
                      className="px-3 md:px-4 py-2 border border-dark/20 text-dark disabled:opacity-30 disabled:cursor-not-allowed hover:bg-gold hover:text-white hover:border-gold transition-all duration-300 flex items-center gap-1.5 md:gap-2 text-sm md:text-base"
                      aria-label="Next page"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <span className="sm:hidden">Next</span>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="1.5"
                        stroke="currentColor"
                        className="w-4 h-4 md:w-5 md:h-5"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                      </svg>
                    </button>
                  </div>

                  {/* Page indicator text */}
                  <p className="text-center text-xs md:text-sm text-dark/60 mt-3 md:mt-4">
                    Page {currentPage} of {totalPages}
                  </p>
                </div>
              )}
        </div>
      </section>

      {/* Newsletter section */}
      <Newsletter source="properties-page" />

      <Footer />

      {/* Swiper styles */}
      <style>{`
        .swiper {
          width: 100%;
          height: 100%;
          cursor: grab;
        }

        .swiper:active {
          cursor: grabbing;
        }

        .swiper-slide {
          text-align: center;
          background: #f3f4f6;
          display: flex;
          justify-content: center;
          align-items: center;
        }

        .swiper-slide img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .swiper-button-next,
        .swiper-button-prev {
          width: 36px !important;
          height: 36px !important;
          background-color: rgba(255, 255, 255, 0.95);
          border-radius: 50%;
          transition: all 0.3s ease;
          opacity: 0 !important;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
        }

        .property-card:hover .swiper-button-next,
        .property-card:hover .swiper-button-prev {
          opacity: 1 !important;
        }

        .swiper-button-next:hover,
        .swiper-button-prev:hover {
          background-color: #C9A961;
          transform: scale(1.1);
        }

        .swiper-button-next:hover:after,
        .swiper-button-prev:hover:after {
          color: white;
        }

        .swiper-button-next:after,
        .swiper-button-prev:after {
          font-size: 16px !important;
          font-weight: bold;
          color: #333;
          transition: color 0.3s ease;
        }

        .swiper-pagination {
          bottom: 12px !important;
          z-index: 10;
        }

        .swiper-pagination-bullet {
          width: 8px !important;
          height: 8px !important;
          background: white !important;
          opacity: 0.6 !important;
          margin: 0 4px !important;
          transition: all 0.3s ease;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
        }

        .swiper-pagination-bullet-active {
          opacity: 1 !important;
          background: #C9A961 !important;
          transform: scale(1.3);
        }

        /* Mobile optimizations */
        @media (max-width: 768px) {
          .swiper-button-next,
          .swiper-button-prev {
            opacity: 0.7 !important;
            width: 32px !important;
            height: 32px !important;
          }

          .swiper-button-next:after,
          .swiper-button-prev:after {
            font-size: 14px !important;
          }

          .property-card:hover .swiper-button-next,
          .property-card:hover .swiper-button-prev {
            opacity: 0.9 !important;
          }
        }

        /* Line clamp utility for title truncation */
        .line-clamp-2 {
          overflow: hidden;
          display: -webkit-box;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
        }
      `}</style>
    </Layout>
  );
}
