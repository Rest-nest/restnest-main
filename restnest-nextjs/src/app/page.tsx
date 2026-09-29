import Link from 'next/link'
import Image from '@/components/OptimizedImage'
import { getExtraordinaryProperties } from './actions'
import PropertyCard from './components/PropertyCard'
import { getPageMetadata } from '@/lib/seo'

// Re-render at most once a minute so property changes made in the admin
// dashboard (order, new listings, hidden) show up without a redeploy
export const revalidate = 60

export async function generateMetadata() {
  return getPageMetadata('/', {
    title: 'RestNest | Luxury Vacation Rentals in British Columbia',
    description:
      "Discover British Columbia's premier luxury vacation rentals. RestNest offers exquisite properties in Kelowna, Whistler & Vancouver with exceptional amenities, concierge services, and unforgettable experiences.",
    keywords:
      'luxury vacation rentals, British Columbia rentals, Kelowna vacation homes, Whistler luxury properties, Vancouver vacation rentals, BC luxury accommodations, holiday homes Canada',
    image: '/hero.avif',
  })
}

export default async function HomePage() {
  const extraordinaryProperties = await getExtraordinaryProperties()
  const displayedProperties = extraordinaryProperties.slice(0, 4)

  return (
    <>
      <section className="hero-content h-screen w-full relative flex items-center justify-center">
        <div className="absolute inset-0 bg-dark">
          <Image
            src="/hero.avif"
            alt="Luxury vacation rental"
            fill
            sizes="100vw"
            className="object-cover"
            style={{ opacity: 0.7 }}
            priority
          />
        </div>

        <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-white text-center">
          <h1 className="text-4xl md:text-5xl lg:text-8xl font-light mb-4 tracking-wider leading-tight max-w-5xl reveal-text pre-visible">
            BEYOND <span className="font-light italic">LUXURY</span>
          </h1>
          <div className="h-px w-24 bg-gold my-8 fadeIn pre-visible" style={{ transitionDelay: '0.2s' }} />
          <p
            className="max-w-2xl text-base md:text-lg lg:text-xl font-light tracking-wider leading-relaxed fadeIn pre-visible"
            style={{ transitionDelay: '0.4s' }}
          >
            Immersive sanctuaries in British Columbia&apos;s most coveted destinations
          </p>
        </div>

        <div className="absolute bottom-12 left-0 right-0 flex justify-center">
          <div className="flex flex-col items-center">
            <div className="text-white text-sm tracking-widest mb-4">EXPLORE</div>
            <a
              href="#properties"
              className="text-white border border-white rounded-full w-12 h-12 flex items-center justify-center hover:bg-white hover:text-dark transition-all duration-300"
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

      <section
        id="properties"
        className="py-16 md:py-32 bg-white relative"
        style={{ contentVisibility: 'auto', containIntrinsicSize: '0 800px' }}
      >
        <div className="container mx-auto px-4 md:px-8">
          <div className="fadeIn">
            <h2 className="text-3xl md:text-4xl lg:text-5xl mb-2 font-light reveal-text">Extraordinary Spaces</h2>
            <div className="h-px w-16 bg-gold mb-8 md:mb-16" />
          </div>
        </div>

        <div className="container mx-auto px-4 md:px-8">
          {displayedProperties.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-dark/60">No properties found</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
              {displayedProperties.map((property, index) => (
                <PropertyCard key={property.id} property={property} index={index} />
              ))}
            </div>
          )}
        </div>

        {displayedProperties.length > 0 && (
          <div className="container mx-auto px-4 md:px-8 mt-12 fadeIn" style={{ transitionDelay: '0.5s' }}>
            <Link href="/properties" className="inline-flex items-center text-dark group">
              <span className="mr-4 text-base md:text-lg tracking-wider group-hover:text-gold transition-colors">
                EXPLORE ALL PROPERTIES
              </span>
              <span className="w-12 h-px bg-gold transition-all duration-300 group-hover:w-24" />
            </Link>
          </div>
        )}
      </section>

      <section
        className="py-16 md:py-32 bg-gray-50 relative"
        style={{ contentVisibility: 'auto', containIntrinsicSize: '0 600px' }}
      >
        <div className="container mx-auto px-4 md:px-8">
          <div className="fadeIn">
            <h2 className="text-3xl md:text-4xl lg:text-5xl mb-2 font-light reveal-text">Destinations</h2>
            <div className="h-px w-16 bg-gold mb-8 md:mb-16" />
            <p className="max-w-2xl mx-auto text-center text-dark/70 text-lg mb-12">
              Discover our curated collection of luxury properties across British Columbia&apos;s most sought-after locations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
            <div className="relative h-[400px] lg:h-[500px] overflow-hidden group">
              <Image
                src="/Whistler.avif"
                alt="Whistler"
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover transition-transform duration-1000 group-hover:scale-110 parallax-image"
                data-parallax-intensity="0.1"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-dark to-transparent opacity-60" />
              <div className="absolute inset-0 flex flex-col justify-end p-8">
                <h3 className="text-white text-3xl md:text-4xl font-light mb-2">Whistler</h3>
                <p className="text-white/90 mb-6 max-w-md">
                  World-class skiing, breathtaking mountain views, and alpine luxury in North America&apos;s premier mountain
                  resort.
                </p>
                <Link
                  href="/properties?location=whistler"
                  className="inline-block w-max text-white border-b border-gold pb-1 hover:text-gold transition-colors"
                >
                  Explore Whistler
                </Link>
              </div>
            </div>

            <div className="relative h-[400px] lg:h-[500px] overflow-hidden group">
              <Image
                src="/assets/Kelowna.jpg"
                alt="Kelowna"
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover transition-transform duration-1000 group-hover:scale-110 parallax-image"
                data-parallax-intensity="0.1"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-dark to-transparent opacity-60" />
              <div className="absolute inset-0 flex flex-col justify-end p-8">
                <h3 className="text-white text-3xl md:text-4xl font-light mb-2">Kelowna</h3>
                <p className="text-white/90 mb-6 max-w-md">
                  Sun-drenched vineyards, pristine lakes, and sophisticated retreats in the heart of Okanagan wine country.
                </p>
                <Link
                  href="/properties?location=kelowna"
                  className="inline-block w-max text-white border-b border-gold pb-1 hover:text-gold transition-colors"
                >
                  Explore Kelowna
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        className="py-16 md:py-32 bg-white overflow-hidden relative"
        style={{ contentVisibility: 'auto', containIntrinsicSize: '0 800px' }}
      >
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <h2 className="text-3xl md:text-4xl lg:text-5xl mb-4 font-light reveal-text">Elevated Experiences</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-6" />
            <p className="text-dark/70 text-lg">
              Beyond accommodation, we craft transformative moments tailored exclusively for you.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div className="space-y-6 md:space-y-12 order-2 lg:order-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                <div className="bg-white shadow-lg p-6 md:p-8">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8.25v-1.5m0 1.5c-1.355 0-2.697.056-4.024.166C6.845 8.51 6 9.473 6 10.608v2.513m6-4.87c1.355 0 2.697.055 4.024.165C17.155 8.51 18 9.473 18 10.608v2.513m-3-4.87v-1.5m-6 1.5v-1.5m12 9.75l-1.5.75a3.354 3.354 0 01-3 0 3.354 3.354 0 00-3 0 3.354 3.354 0 01-3 0L3 16.5m15-3.38a48.474 48.474 0 00-6-.37c-2.032 0-4.034.125-6 .37m12 0c.39.049.777.102 1.163.16 1.07.16 1.837 1.094 1.837 2.175v5.17c0 .62-.504 1.124-1.125 1.124H4.125A1.125 1.125 0 013 20.625v-5.17c0-1.08.768-2.014 1.837-2.174A47.78 47.78 0 016 13.12M12.75 15.75v-2.25m0 2.25h-1.5m1.5 0h1.5m-1.5 0v2.25m0-2.25h-1.5m1.5 0h1.5m-7.5-6v-2.25m0 2.25h-1.5m1.5 0h1.5m-1.5 0v2.25m0-2.25h-1.5m1.5 0h1.5m-7.5-6v-2.25m0 2.25h-1.5m1.5 0h1.5" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Private Chef Dinners</h3>
                  <p className="text-dark/70">
                    Exquisite culinary experiences in your private residence, crafted by renowned local chefs.
                  </p>
                </div>

                <div className="bg-white shadow-lg p-6 md:p-8">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Exclusive Wine Tours</h3>
                  <p className="text-dark/70">
                    Private access to premium wineries with VIP tastings and transportation included.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                <div className="bg-white shadow-lg p-6 md:p-8">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Adventure Excursions</h3>
                  <p className="text-dark/70">
                    Helicopter skiing, private yacht charters, and guided wilderness experiences.
                  </p>
                </div>

                <div className="bg-white shadow-lg p-6 md:p-8">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-4">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark mb-3">Luxury Shopping</h3>
                  <p className="text-dark/70">
                    Personal shopping assistants and exclusive access to designer boutiques and galleries.
                  </p>
                </div>
              </div>

              <div className="flex justify-center md:justify-start mt-8 fadeIn" style={{ transitionDelay: '0.5s' }}>
                <Link href="/experiences" className="inline-flex items-center group">
                  <span className="mr-4 text-base md:text-lg tracking-wider group-hover:text-gold transition-colors">
                    EXPLORE ALL EXPERIENCES
                  </span>
                  <span className="w-12 h-px bg-gold transition-all duration-300 group-hover:w-24" />
                </Link>
              </div>
            </div>

            <div className="relative order-1 lg:order-2 fadeIn" style={{ transitionDelay: '0.1s' }}>
              <div className="relative h-[400px] md:h-[600px] lg:h-[700px] overflow-hidden">
                <Image
                  src="/Elevated.avif"
                  alt="Luxury dining experience by the beach"
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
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

      <section
        className="py-16 md:py-32 bg-gray-50 relative"
        style={{ contentVisibility: 'auto', containIntrinsicSize: '0 600px' }}
      >
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 md:gap-16 items-center">
            <div>
              <div className="fadeIn">
                <h2 className="text-3xl md:text-4xl lg:text-5xl mb-2 font-light reveal-text">Immersive Experience</h2>
                <div className="h-px w-16 bg-gold mb-8" />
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
              <Image
                src="/Immersive.avif"
                alt="Luxury dining experience"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
              <div className="right-mobile absolute -bottom-8 -right-8 w-48 h-48 bg-gold flex items-center justify-center p-6 text-white text-xl font-light opacity-90">
                Curated with passion
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative py-24 min-h-[70vh] md:min-h-screen">
        <div className="absolute inset-0">
          <Image
            src="/Columbia.avif"
            alt="British Columbia landscape"
            fill
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-dark opacity-40" />
        </div>

        <div className="relative flex items-center justify-center min-h-[50vh] md:min-h-[70vh]">
          <div className="text-center text-white px-4 md:px-8">
            <h2 className="text-3xl md:text-4xl lg:text-6xl font-light mb-8 tracking-wider leading-tight max-w-4xl mx-auto reveal-text">
              Your extraordinary escape <br className="hidden md:block" />
              awaits in British Columbia
            </h2>
            <Link
              href="/properties"
              className="inline-block px-8 md:px-12 py-3 md:py-4 border border-white text-white hover:bg-white hover:text-dark transition-all duration-500 tracking-wider fadeIn"
              style={{ transitionDelay: '0.3s' }}
            >
              DISCOVER YOUR SANCTUARY
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
