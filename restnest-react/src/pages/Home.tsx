import { useState, useMemo, memo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { ResponsiveImage } from '../components/ResponsiveImage';
import { getExtraordinaryProperties, type PropertyCard } from '../lib/queries';
import { usePageSEO } from '../hooks/useSEO';
import { getLocationDetails } from '../lib/supabase';

// Memoized PropertyCard component to prevent unnecessary re-renders
interface PropertyCardProps {
  property: PropertyCard;
  index: number;
}

const PropertyCardComponent = memo(({ property, index }: PropertyCardProps) => {
  // Memoize image calculations
  const propertyImages = (() => {
    const images: string[] = [];
    if (property.property_images && property.property_images.length > 0) {
      const sortedImages = [...property.property_images].sort((a, b) => a.order_index - b.order_index);
      const imageCount = Math.min(sortedImages.length, 3);
      for (let i = 0; i < imageCount; i++) {
        images.push(sortedImages[i].image_url);
      }
    } else if (property.featured_image_url) {
      images.push(property.featured_image_url);
    } else {
      images.push('/propertiescover.jpg');
    }
    return images;
  })();

  const swiperId = `home-property-swiper-${index}`;
  const priceDisplay = property.price_type === 'inquire'
    ? 'Inquire for pricing'
    : `$${property.price_per_night?.toLocaleString() || 0} / ${property.price_type === 'month' ? 'Month' : 'Night'}`;
  const locationName = getLocationDetails(property.location).name || 'Location TBD';

  return (
    <Link
      to={`/properties/${property.slug || ''}`}
      className="block group property-card fadeIn visible"
      style={{ transitionDelay: `${0.1 * (index + 1)}s` }}
      aria-label={`View details for ${property.title}`}
    >
      <div className="bg-white overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 border border-dark/10 hover:border-gold/30">
        <div className="relative overflow-hidden h-[200px] sm:h-[220px] md:h-[240px] bg-gray-100">
          <div className={`swiper ${swiperId}`} style={{ height: '100%' }}>
            <div className="swiper-wrapper">
              {propertyImages.map((imgSrc, imgIndex) => (
                <div key={imgIndex} className="swiper-slide">
                  <ResponsiveImage
                    src={imgSrc}
                    alt={`${property.title} - Image ${imgIndex + 1}`}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    priority={imgIndex === 0}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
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

          {property.is_featured && (
            <div className="absolute top-0 left-0 bg-gold text-white px-4 py-1.5 text-xs font-semibold uppercase tracking-widest z-10">
              Featured
            </div>
          )}
        </div>

        <div className="p-4">
          <h3 className="text-lg font-medium mb-2 text-dark group-hover:text-gold transition-colors line-clamp-2">
            {property.title}
          </h3>

          <div className="flex items-center gap-1 text-dark/60 text-sm mb-3">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4 flex-shrink-0">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
            </svg>
            <span className="truncate">{locationName}</span>
          </div>

          <div className="border-t border-dark/10 pt-3 mt-3">
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="flex flex-col items-center text-center" title={`Sleeps ${property.max_guests || 0} guests`}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-dark/60 mb-1">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                </svg>
                <span className="text-xs text-dark/70 font-medium">{property.max_guests || 0}</span>
                <span className="text-xs text-dark/50 mt-0.5">Guest{property.max_guests !== 1 ? 's' : ''}</span>
              </div>
              <div className="flex flex-col items-center text-center border-x border-dark/10" title={`${property.bedrooms || 0} bedroom${property.bedrooms === 1 ? '' : 's'}`}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-dark/60 mb-1">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5h18M3 18h18M3 18V6.75a.75.75 0 01.75-.75H6a.75.75 0 01.75.75V10.5M21 18V10.5a3 3 0 00-3-3h-3.75a.75.75 0 00-.75.75V10.5" />
                </svg>
                <span className="text-xs text-dark/70 font-medium">{property.bedrooms || 0}</span>
                <span className="text-xs text-dark/50 mt-0.5">Bed{property.bedrooms !== 1 ? 's' : ''}</span>
              </div>
              <div className="flex flex-col items-center text-center" title={`${property.bathrooms || 0} bathroom${property.bathrooms === 1 ? '' : 's'}`}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-dark/60 mb-1">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 4h8m-4 0v2.25M6 9h12M6 9v10.5M18 9v10.5M9 13.5v.01M12 13.5v.01M15 13.5v.01M9 16.5v.01M12 16.5v.01M15 16.5v.01" />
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
});

PropertyCardComponent.displayName = 'PropertyCardComponent';

const areEqual = (prevProps: PropertyCardProps, nextProps: PropertyCardProps) => {
  return prevProps.property.id === nextProps.property.id && prevProps.index === nextProps.index;
};

const MemoizedPropertyCard = memo(PropertyCardComponent, areEqual);
MemoizedPropertyCard.displayName = 'MemoizedPropertyCard';

// Declare Swiper on window for TypeScript
declare global {
  interface Window {
    Swiper: any;
  }
}

export default function Home() {
  const seoSettings = usePageSEO('/');

  const [data, setData] = useState({
    featured: [] as PropertyCard[],
    extraordinary: [] as PropertyCard[],
    loading: true,
    hasLoaded: false
  });

  const displayedProperties = useMemo(() => {
    return data.extraordinary.slice(0, 4);
  }, [data.extraordinary]);

  // Auto-fetch properties on mount
  useEffect(() => {
    const fetchProperties = async () => {
      try {
        const extraordinary = await getExtraordinaryProperties();
        let featured = extraordinary.filter((property) => property.is_featured);
        if (featured.length === 0) {
          featured = extraordinary.slice(0, 4);
        }

        setData({
          featured,
          extraordinary,
          loading: false,
          hasLoaded: true
        });
      } catch (error) {
        console.error('Error fetching data:', error);
        setData({
          featured: [],
          extraordinary: [],
          loading: false,
          hasLoaded: true
        });
      }
    };

    fetchProperties();
  }, []);

  useEffect(() => {
    if (data.hasLoaded && !data.loading && data.extraordinary.length > 0) {
      const initTimer = setTimeout(() => {
        if (typeof window.Swiper !== 'undefined') {
          data.extraordinary.slice(0, 4).forEach((_, index) => {
            const swiperId = `home-property-swiper-${index}`;
            const swiperElement = document.querySelector(`.${swiperId}`);

            if (swiperElement && !(swiperElement as any).swiper) {
              (swiperElement as any).swiper = new window.Swiper(swiperElement, {
                slidesPerView: 1,
                spaceBetween: 0,
                loop: false,
                allowTouchMove: true,
                touchStartPreventDefault: false,
                speed: 400,
                pagination: {
                  el: swiperElement.querySelector('.swiper-pagination'),
                  clickable: true,
                },
                navigation: {
                  nextEl: swiperElement.querySelector('.swiper-button-next'),
                  prevEl: swiperElement.querySelector('.swiper-button-prev'),
                },
                grabCursor: true,
                watchSlidesProgress: true,
              });
            }
          });
        }
      }, 300);

      return () => {
        clearTimeout(initTimer);
        data.extraordinary.slice(0, 4).forEach((_, index) => {
          const swiperId = `home-property-swiper-${index}`;
          const swiperElement = document.querySelector(`.${swiperId}`);
          if (swiperElement && (swiperElement as any).swiper) {
            (swiperElement as any).swiper.destroy(true, true);
            delete (swiperElement as any).swiper;
          }
        });
      };
    }
  }, [data.hasLoaded, data.loading, data.extraordinary]);

  return (
    <Layout
      title={seoSettings?.meta_title}
      description={seoSettings?.meta_description}
      ogTitle={seoSettings?.og_title}
      ogDescription={seoSettings?.og_description}
      ogImage={seoSettings?.og_image_url}
      keywords={seoSettings?.keywords}
      canonicalUrl={seoSettings?.canonical_url || 'https://restnest.ca/'}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      {/* LCP Optimization: Preload hero image with high priority */}
      <Helmet>
        <link
          rel="preload"
          as="image"
          href="/hero.avif"
          fetchPriority="high"
          imageSrcSet="/hero-640.avif 640w, /hero-1280.avif 1280w, /hero-1920.avif 1920w"
          imageSizes="100vw"
        />

      </Helmet>

      <Header transparent={true} />

      {/* Hero Section - LCP Optimized */}
      <section className="hero-content h-screen w-full relative flex items-center justify-center">
        <div className="absolute inset-0 bg-dark">
          {/* Direct img tag for LCP element - faster than component wrapper */}
          <img
            src="/hero.avif"
            srcSet="/hero-640.webp 640w, /hero-1280.webp 1280w, /hero-1920.webp 1920w"
            sizes="100vw"
            alt="Luxury vacation rental"
            className="w-full h-full object-cover"
            style={{ opacity: 0.7 }}
            width={1920}
            height={1280}
            fetchPriority="high"
            decoding="async"
          />

        </div>

        <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-white text-center">
          <h1 className="text-4xl md:text-5xl lg:text-8xl font-light mb-4 tracking-wider leading-tight max-w-5xl reveal-text pre-visible">
            BEYOND <span className="font-light italic">LUXURY</span>
          </h1>
          <div className="h-px w-24 bg-gold my-8 fadeIn pre-visible" style={{ transitionDelay: '0.2s' }}></div>
          <p
            className="max-w-2xl text-base md:text-lg lg:text-xl font-light tracking-wider leading-relaxed fadeIn pre-visible"
            style={{ transitionDelay: '0.4s' }}
          >
            Immersive sanctuaries in British Columbia's most coveted destinations
          </p>
        </div>

        <div className="absolute bottom-12 left-0 right-0 flex justify-center">
          <div className="flex flex-col items-center">
            <div className="text-white text-sm tracking-widest mb-4">EXPLORE</div>
            <a
              href="#properties"
              className="text-white border border-white rounded-full w-12 h-12 flex items-center justify-center hover:bg-white hover:text-dark transition-all duration-300"
              data-magnetic
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className="w-5 h-5"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" />
              </svg>
            </a>
          </div>
        </div>
      </section>

      {/* Extraordinary Spaces Section */}
      <section id="properties" className="py-16 md:py-32 bg-white relative" style={{ contentVisibility: 'auto', containIntrinsicSize: '0 800px' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="fadeIn">
            <h2 className="text-3xl md:text-4xl lg:text-5xl mb-2 font-light reveal-text">Extraordinary Spaces</h2>
            <div className="h-px w-16 bg-gold mb-8 md:mb-16"></div>
          </div>
        </div>

        <div className="container mx-auto px-4 md:px-8">
          {data.loading ? (
            <div className="text-center py-16">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-gold mb-4"></div>
              <p className="text-dark/60">Loading properties...</p>
            </div>
          ) : displayedProperties.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-dark/60">No properties found</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
              {displayedProperties.map((property, index) => (
                <MemoizedPropertyCard key={property.id} property={property} index={index} />
              ))}
            </div>
          )}
        </div>

        {data.hasLoaded && !data.loading && displayedProperties.length > 0 && (
          <div className="container mx-auto px-4 md:px-8 mt-12 fadeIn" style={{ transitionDelay: '0.5s' }}>
            <Link to="/properties" className="inline-flex items-center text-dark group">
              <span className="mr-4 text-base md:text-lg tracking-wider group-hover:text-gold transition-colors">
                EXPLORE ALL PROPERTIES
              </span>
              <span className="w-12 h-px bg-gold transition-all duration-300 group-hover:w-24"></span>
            </Link>
          </div>
        )}
      </section>

      {/* Destinations Section */}
      <section className="py-16 md:py-32 bg-gray-50 relative" style={{ contentVisibility: 'auto', containIntrinsicSize: '0 600px' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="fadeIn">
            <h2 className="text-3xl md:text-4xl lg:text-5xl mb-2 font-light reveal-text">Destinations</h2>
            <div className="h-px w-16 bg-gold mb-8 md:mb-16"></div>
            <p className="max-w-2xl mx-auto text-center text-dark/70 text-lg mb-12">
              Discover our curated collection of luxury properties across British Columbia's most sought-after locations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
            {/* Whistler */}
            <div className="relative h-[400px] lg:h-[500px] overflow-hidden group fadeIn" style={{ transitionDelay: '0.1s' }}>
              <img
                src="/Whistler.avif"
                alt="Whistler"
                className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110 parallax-image"
                data-parallax-intensity="0.1"
                loading="lazy"
                width={800}
                height={500}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-dark to-transparent opacity-60"></div>
              <div className="absolute inset-0 flex flex-col justify-end p-8">
                <h3 className="text-white text-3xl md:text-4xl font-light mb-2">Whistler</h3>
                <p className="text-white/90 mb-6 max-w-md">
                  World-class skiing, breathtaking mountain views, and alpine luxury in North America's premier mountain
                  resort.
                </p>
                <Link
                  to="/properties?location=whistler"
                  className="inline-block w-max text-white border-b border-gold pb-1 hover:text-gold transition-colors"
                >
                  Explore Whistler
                </Link>
              </div>
            </div>

            {/* Kelowna */}
            <div className="relative h-[400px] lg:h-[500px] overflow-hidden group fadeIn" style={{ transitionDelay: '0.2s' }}>
              <img
                src="/assets/Kelowna.jpg"
                alt="Kelowna"
                className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110 parallax-image"
                data-parallax-intensity="0.1"
                loading="lazy"
                width={800}
                height={500}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-dark to-transparent opacity-60"></div>
              <div className="absolute inset-0 flex flex-col justify-end p-8">
                <h3 className="text-white text-3xl md:text-4xl font-light mb-2">Kelowna</h3>
                <p className="text-white/90 mb-6 max-w-md">
                  Sun-drenched vineyards, pristine lakes, and sophisticated retreats in the heart of Okanagan wine country.
                </p>
                <Link
                  to="/properties?location=kelowna"
                  className="inline-block w-max text-white border-b border-gold pb-1 hover:text-gold transition-colors"
                >
                  Explore Kelowna
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Elevated Experiences Section */}
      <section className="py-16 md:py-32 bg-white overflow-hidden relative" style={{ contentVisibility: 'auto', containIntrinsicSize: '0 800px' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <h2 className="text-3xl md:text-4xl lg:text-5xl mb-4 font-light reveal-text">Elevated Experiences</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-6"></div>
            <p className="text-dark/70 text-lg">
              Beyond accommodation, we craft transformative moments tailored exclusively for you.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            {/* Left: Experience Features */}
            <div className="space-y-6 md:space-y-12 order-2 lg:order-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                {/* Feature 1 */}
                <div className="bg-white shadow-lg p-6 md:p-8 fadeIn" style={{ transitionDelay: '0.1s' }}>
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth="1.5"
                      stroke="currentColor"
                      className="w-6 h-6 text-gold"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 8.25v-1.5m0 1.5c-1.355 0-2.697.056-4.024.166C6.845 8.51 6 9.473 6 10.608v2.513m6-4.87c1.355 0 2.697.055 4.024.165C17.155 8.51 18 9.473 18 10.608v2.513m-3-4.87v-1.5m-6 1.5v-1.5m12 9.75l-1.5.75a3.354 3.354 0 01-3 0 3.354 3.354 0 00-3 0 3.354 3.354 0 01-3 0L3 16.5m15-3.38a48.474 48.474 0 00-6-.37c-2.032 0-4.034.125-6 .37m12 0c.39.049.777.102 1.163.16 1.07.16 1.837 1.094 1.837 2.175v5.17c0 .62-.504 1.124-1.125 1.124H4.125A1.125 1.125 0 013 20.625v-5.17c0-1.08.768-2.014 1.837-2.174A47.78 47.78 0 016 13.12M12.75 15.75v-2.25m0 2.25h-1.5m1.5 0h1.5m-1.5 0v2.25m0-2.25h-1.5m1.5 0h1.5m-7.5-6v-2.25m0 2.25h-1.5m1.5 0h1.5m-1.5 0v2.25m0-2.25h-1.5m1.5 0h1.5m-7.5-6v-2.25m0 2.25h-1.5m1.5 0h1.5"
                      />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Private Chef Dinners</h3>
                  <p className="text-dark/70">
                    Exquisite culinary experiences in your private residence, crafted by renowned local chefs.
                  </p>
                </div>

                {/* Feature 2 */}
                <div className="bg-white shadow-lg p-6 md:p-8 fadeIn" style={{ transitionDelay: '0.2s' }}>
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth="1.5"
                      stroke="currentColor"
                      className="w-6 h-6 text-gold"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z"
                      />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Exclusive Wine Tours</h3>
                  <p className="text-dark/70">
                    Private access to premium wineries with VIP tastings and transportation included.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                {/* Feature 3 */}
                <div className="bg-white shadow-lg p-6 md:p-8 fadeIn" style={{ transitionDelay: '0.3s' }}>
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth="1.5"
                      stroke="currentColor"
                      className="w-6 h-6 text-gold"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                      />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Adventure Excursions</h3>
                  <p className="text-dark/70">
                    Helicopter skiing, private yacht charters, and guided wilderness experiences.
                  </p>
                </div>

                {/* Feature 4 */}
                <div className="bg-white shadow-lg p-6 md:p-8 fadeIn" style={{ transitionDelay: '0.4s' }}>
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth="1.5"
                      stroke="currentColor"
                      className="w-6 h-6 text-gold"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
                      />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Luxury Shopping</h3>
                  <p className="text-dark/70">
                    Personal shopping assistants and exclusive access to designer boutiques and galleries.
                  </p>
                </div>
              </div>

              <div className="flex justify-center md:justify-start mt-8 fadeIn" style={{ transitionDelay: '0.5s' }}>
                <Link to="/experience" className="inline-flex items-center group">
                  <span className="mr-4 text-base md:text-lg tracking-wider group-hover:text-gold transition-colors">
                    EXPLORE ALL EXPERIENCES
                  </span>
                  <span className="w-12 h-px bg-gold transition-all duration-300 group-hover:w-24"></span>
                </Link>
              </div>
            </div>

            {/* Right: Experience Image */}
            <div className="relative order-1 lg:order-2 fadeIn" style={{ transitionDelay: '0.1s' }}>
              <div className="relative h-[400px] md:h-[600px] lg:h-[700px] overflow-hidden">
                <img
                  src="/Elevated.avif"
                  alt="Luxury dining experience by the beach"
                  className="w-full h-full object-cover"
                  loading="lazy"
                  width={800}
                  height={700}
                />
                <div className="absolute bottom-8 left-8 right-8 bg-white/90 backdrop-blur-sm p-6 md:p-8 position-abs">
                  <h3 className="text-2xl font-light text-dark mb-3">Curated Adventures</h3>
                  <p className="text-dark/70">
                    Extraordinary experiences designed to create lasting memories in British Columbia.
                  </p>
                </div>
              </div>
              <div className="absolute -bottom-4 -left-4 w-24 h-24 md:w-32 md:h-32 bg-gold flex items-center justify-center">
                <span className="text-white text-sm md:text-base font-light tracking-wider">SINCE 2020</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Immersive Experience Section */}
      <section className="py-16 md:py-32 bg-gray-50 relative" style={{ contentVisibility: 'auto', containIntrinsicSize: '0 600px' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 md:gap-16 items-center">
            <div>
              <div className="fadeIn">
                <h2 className="text-3xl md:text-4xl lg:text-5xl mb-2 font-light reveal-text">Immersive Experience</h2>
                <div className="h-px w-16 bg-gold mb-8"></div>
              </div>

              <div className="space-y-8 fadeIn" style={{ transitionDelay: '0.2s' }}>
                <div className="border-l-2 border-gold pl-6">
                  <h3 className="text-xl mb-2">Direct Value</h3>
                  <p className="text-dark/70">
                    Experience true luxury at a better value, booking directly saves you 15% with no compromise on quality.
                  </p>
                </div>

                <div className="border-l-2 border-gold pl-6">
                  <h3 className="text-xl mb-2">Personal Concierge</h3>
                  <p className="text-dark/70">
                    Your dedicated local concierge creates bespoke experiences, ensuring every aspect of your stay exceeds
                    expectations.
                  </p>
                </div>

                <div className="border-l-2 border-gold pl-6">
                  <h3 className="text-xl mb-2">Seamless Security</h3>
                  <p className="text-dark/70">
                    Premium insurance and 24/7 support ensures complete peace of mind throughout your stay.
                  </p>
                </div>
              </div>
            </div>

            <div className="relative h-[500px] md:h-[600px] fadeIn" style={{ transitionDelay: '0.4s' }}>
              <img
                src="/Immersive.avif"
                alt="Luxury dining experience"
                className="w-full h-full object-cover"
                loading="lazy"
                width={800}
                height={600}
              />
              <div className="right-mobile absolute -bottom-8 -right-8 w-48 h-48 bg-gold flex items-center justify-center p-6 text-white text-xl font-light opacity-90">
                Curated with passion
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contact CTA */}
      <section className="relative py-24 min-h-[70vh] md:min-h-screen">
        <div className="absolute inset-0">
          <img
            src="/Columbia.avif"
            alt="British Columbia landscape"
            className="w-full h-full object-cover"
            loading="lazy"
            width={1920}
            height={1080}
          />
          <div className="absolute inset-0 bg-dark opacity-40"></div>
        </div>

        <div className="relative flex items-center justify-center min-h-[50vh] md:min-h-[70vh]">
          <div className="text-center text-white px-4 md:px-8">
            <h2 className="text-3xl md:text-4xl lg:text-6xl font-light mb-8 tracking-wider leading-tight max-w-4xl mx-auto reveal-text">
              Your extraordinary escape <br className="hidden md:block" />
              awaits in British Columbia
            </h2>
            <Link
              to="/properties"
              className="inline-block px-8 md:px-12 py-3 md:py-4 border border-white text-white hover:bg-white hover:text-dark transition-all duration-500 tracking-wider fadeIn"
              style={{ transitionDelay: '0.3s' }}
              data-magnetic
            >
              DISCOVER YOUR SANCTUARY
            </Link>
          </div>
        </div>
      </section>

      <Footer />

      {/* Add Swiper styles */}
      <style>{`
        #properties-grid {
          transition: opacity 0.3s ease;
        }

        #properties-grid.loading {
          opacity: 0.6;
        }

        .property-card {
          transition: transform 0.3s ease, opacity 0.3s ease;
          animation: fadeIn 0.5s ease-in;
        }

        /* Customize Swiper */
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

        /* Fade in animation */
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .right-mobile {
          right: -1rem !important;
        }
      `}</style>
    </Layout>
  );
}