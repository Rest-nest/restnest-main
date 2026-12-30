'use client'

import { LEGACY_MEDIA_HOSTS } from '@/lib/media-hosts.js'
import { useEffect, useState, type ReactNode } from 'react'
import Image from '@/components/OptimizedImage'
import { getSupabaseTransformedImageUrl } from '@/lib/image-url'

const destinations = [
  {
    title: 'Nihi Sumba',
    description: 'A luxury eco-resort in Indonesia with immersive cultural experiences',
    image: 'https://images.unsplash.com/photo-1559827260-dc66d52bef19',
  },
  {
    title: 'The Annex Hotel',
    description: 'An urban escape in Toronto designed for the creatively curious',
    image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945',
  },
  {
    title: 'Onera',
    description: 'Elevated treehouse-style retreats in Texas Hill Country',
    image: 'https://images.unsplash.com/photo-1510798831971-661eb04b3739',
  },
  {
    title: 'FLOHOM',
    description: 'Boutique floating hotels with a nautical soul across North America',
    image: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5',
  },
  {
    title: 'Dunton Hot Springs',
    description: 'A restored 1800s ghost town turned wilderness sanctuary in Colorado',
    image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4',
  },
]

function JourneyCard({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="journey-card fadeIn group relative overflow-hidden bg-white px-7 py-10 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl sm:px-10 sm:py-12 md:min-h-[520px] md:px-12 md:py-14">
      <div className="mb-8 flex w-full items-center justify-center text-center">
        <Image
          src="/assets/journey/JO_logo-RGB_ TERN ICON - passport blue.png"
          alt="Journey icon"
          width={64}
          height={64}
          className="mx-auto block h-10 w-10 object-contain opacity-75 transition-opacity duration-500 group-hover:opacity-100 sm:h-12 sm:w-12"
        />
      </div>
      <h3 className="mb-6 text-[1.85rem] font-light leading-[1.18] tracking-[-0.02em] sm:mb-8 sm:text-[2.05rem] md:text-[2.2rem]" style={{ color: '#31456E' }}>
        {title}
      </h3>
      <div className="space-y-6 leading-[1.45] text-dark/70">{children}</div>
    </div>
  )
}

export default function JourneyPageClient() {
  const [showModal, setShowModal] = useState(false)

  useEffect(() => {
    const scrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }

    scrollToTop()
    const frameOne = window.requestAnimationFrame(scrollToTop)
    const frameTwo = window.requestAnimationFrame(() => window.requestAnimationFrame(scrollToTop))
    const timeoutId = window.setTimeout(scrollToTop, 120)

    return () => {
      window.cancelAnimationFrame(frameOne)
      window.cancelAnimationFrame(frameTwo)
      window.clearTimeout(timeoutId)
    }
  }, [])

  return (
    <>
      <section className="relative flex min-h-[100svh] items-center justify-center overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <Image
            src={getSupabaseTransformedImageUrl(`https://${LEGACY_MEDIA_HOSTS[0]}/storage/v1/object/public/stoarge/pages/journey-hero.jpg`, {
              width: 1600,
              quality: 52,
            })}
            alt="RestNest luxury property"
            fill
            sizes="100vw"
            className="object-cover"
            priority
          />
          <div className="absolute inset-0 bg-dark/75" />
        </div>

        <div className="container relative mx-auto px-4 py-24 md:px-8 md:py-20">
          <div className="hero-content mx-auto max-w-5xl text-center">
            <h1 className="reveal-text pre-visible text-4xl font-light leading-tight tracking-wider text-white md:text-5xl lg:text-7xl">
              Meet <span className="text-gold italic">Journey</span>
            </h1>
            <div className="fadeIn pre-visible mx-auto my-8 h-px w-24 bg-gold" />
            <p className="fadeIn pre-visible mx-auto mb-6 max-w-3xl text-xl font-light leading-relaxed text-white/95 md:text-2xl">
              RestNest&apos;s Official Loyalty Partner
            </p>
            <p className="fadeIn pre-visible mx-auto mb-8 max-w-3xl text-lg leading-relaxed text-white/90 md:text-xl">
              Your stay just got even more rewarding.
            </p>
            <p className="fadeIn pre-visible text-base italic tracking-[0.22em] text-gold/90 md:text-lg">
              Worth Every Trip.
            </p>
          </div>
        </div>

        <div className="absolute bottom-8 left-0 right-0 flex justify-center md:bottom-12">
          <div className="flex flex-col items-center">
            <div className="mb-4 text-sm tracking-[0.3em] text-white">EXPLORE</div>
            <a
              href="#about"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-white text-white transition-all duration-300 hover:bg-white hover:text-dark"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" />
              </svg>
            </a>
          </div>
        </div>
      </section>

      <section id="about" className="relative overflow-hidden py-20 md:py-40" style={{ backgroundColor: '#F8F6F3' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="mx-auto max-w-5xl">
            <div className="fadeIn mb-12 flex w-full justify-center text-center">
              <Image
                src="/assets/journey/JO_logo-RGB_PRIMARY - passport blue.png"
                alt="Journey logo"
                width={256}
                height={100}
                className="mx-auto block h-auto w-48 md:w-64"
              />
            </div>

            <div className="fadeIn mb-16 text-center">
              <p className="mb-4 text-xs uppercase tracking-[0.3em] md:text-sm" style={{ color: '#686C5C' }}>
                WELCOME TO JOURNEY
              </p>
              <h2 className="reveal-text text-3xl font-light text-dark md:text-4xl lg:text-5xl">
                A Curated Global Collection
              </h2>
              <div className="mx-auto mb-8 mt-6 h-px w-16" style={{ backgroundColor: '#ECDBC5' }} />
            </div>

            <div className="fadeIn space-y-8 text-center text-lg leading-relaxed text-dark/80 md:text-xl">
              <p>
                RestNest is proud to be a founding member of <span className="font-medium text-gold">Journey</span> -
                a curated global collection of independently owned hotels and private retreats designed
                for travelers who seek authenticity, individuality, and unforgettable stays.
              </p>
              <p>
                Through our partnership with Journey, you can now earn and redeem points at RestNest
                and hundreds of other inspiring destinations around the world.
              </p>
            </div>
          </div>
        </div>

        <div className="absolute right-0 top-1/4 h-64 w-64 rounded-full bg-gold/5 blur-3xl" />
        <div className="absolute bottom-1/4 left-0 h-96 w-96 rounded-full bg-gold/5 blur-3xl" />
      </section>

      <section className="relative overflow-hidden py-20 md:py-40" style={{ backgroundColor: '#E5DDD1' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="fadeIn mb-20 text-center">
              <p className="mb-4 text-xs uppercase tracking-[0.3em] md:text-sm" style={{ color: '#686C5C' }}>
                MEMBERSHIP BENEFITS
              </p>
              <h2 className="reveal-text text-3xl font-light text-dark md:text-4xl lg:text-5xl">
                How Journey Works
              </h2>
              <div className="mx-auto mb-8 mt-6 h-px w-16" style={{ backgroundColor: '#ECDBC5' }} />
            </div>

            <div className="grid gap-6 md:grid-cols-3 md:gap-10">
              <JourneyCard title="Earn Points When You Stay">
                <div className="rounded-lg border-l-4 bg-white/50 px-6 py-5" style={{ borderColor: '#31456E' }}>
                  <p className="mb-2 text-[1.05rem] leading-relaxed">
                    <span className="text-[2rem] font-medium" style={{ color: '#31456E' }}>5x</span> points per dollar
                  </p>
                  <p className="text-sm leading-relaxed text-dark/60">when booking directly through RestNest</p>
                </div>
                <p className="text-sm italic leading-relaxed text-dark/60">
                  Booking through a third party like Airbnb or Vrbo? You&apos;ll still earn <span className="font-medium" style={{ color: '#31456E' }}>1x point per dollar</span> - but we always love when you come straight to us.
                </p>
              </JourneyCard>

              <JourneyCard title="Use Points Instantly">
                <p className="text-[1.05rem] leading-relaxed">
                  Journey lets you spend <span className="rounded px-2 py-1 font-medium" style={{ backgroundColor: '#ECDBC5', color: '#31456E' }}>&quot;pending points&quot;</span> from your current stay in real time.
                </p>
                <div className="space-y-4 pt-1">
                  {['Late checkout', 'Mini bar purchases', 'Branded swag', 'Local experience packages'].map((item) => (
                    <p key={item} className="flex items-start gap-3 text-sm leading-relaxed">
                      <span className="text-sm leading-6" style={{ color: '#31456E' }}>•</span>
                      <span>{item}</span>
                    </p>
                  ))}
                </div>
              </JourneyCard>

              <JourneyCard title="Enjoy Elevated Status">
                <p className="text-[1.05rem] leading-relaxed">
                  Journey offers <span className="font-medium" style={{ color: '#31456E' }}>six membership tiers</span>, from Traveler to invite-only Icon.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {['#ECDBC5', '#D5CBBC', '#D28C6A', '#686C5C', '#2B3B5C', '#C47344'].map((color) => (
                    <span key={color} className="h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
                  ))}
                </div>
                <p className="text-sm leading-relaxed text-dark/60">
                  The more you explore, the more exclusive your benefits become - including the ability
                  to pool or transfer points with friends and family.
                </p>
              </JourneyCard>
            </div>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden py-20 md:py-24" style={{ backgroundColor: '#2B3B5C' }}>
        <div className="absolute inset-0">
          <Image src="/hero.avif" alt="Journey background" fill sizes="100vw" className="object-cover opacity-10" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#2B3B5C] via-[#2B3B5C]/95 to-[#2B3B5C]" />
        </div>

        <div className="container relative mx-auto px-4 md:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="fadeIn mb-8 flex w-full justify-center text-center">
              <Image
                src="/assets/journey/JO_logo-RGB_HORIZONTAL - white.png"
                alt="Journey logo white"
                width={224}
                height={60}
                className="mx-auto block h-auto w-40 md:w-56"
              />
            </div>
            <h2 className="reveal-text text-3xl font-light text-white md:text-4xl lg:text-5xl">
              Ready to Start Your Journey?
            </h2>
            <div className="mx-auto mb-8 mt-6 h-px w-16" style={{ backgroundColor: '#ECDBC5' }} />
            <p className="fadeIn mx-auto mb-12 max-w-3xl text-lg leading-relaxed text-white/90 md:text-xl">
              Download the Journey App to become a member and start earning points on your next stay
              with RestNest.
            </p>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="fadeIn bg-gold px-8 py-4 font-medium tracking-[0.18em] text-white transition-all duration-300 hover:bg-gold/90"
            >
              DOWNLOAD JOURNEY APP
            </button>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden py-20 md:py-40" style={{ backgroundColor: '#F8F6F3' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="fadeIn mb-20 text-center">
              <p className="mb-4 text-xs uppercase tracking-[0.3em] md:text-sm" style={{ color: '#686C5C' }}>
                EXPLORE THE NETWORK
              </p>
              <h2 className="reveal-text text-3xl font-light text-dark md:text-4xl lg:text-5xl">
                Where Your Journey Can Take You
              </h2>
              <div className="mx-auto mb-8 mt-6 h-px w-16" style={{ backgroundColor: '#ECDBC5' }} />
              <p className="mx-auto max-w-3xl text-lg leading-relaxed text-dark/80 md:text-xl">
                As a Journey Member, your points unlock free nights, curated perks, and access to a
                growing world of one-of-a-kind destinations, including:
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2 md:gap-8">
              {destinations.map((destination) => (
                <div key={destination.title} className="destination-card fadeIn overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl" style={{ backgroundColor: '#F4F0E9' }}>
                  <div className="relative h-64 overflow-hidden">
                    <Image
                      src={destination.image}
                      alt={destination.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      className="object-cover transition-transform duration-700 hover:scale-110"
                    />
                  </div>
                  <div className="p-8">
                    <h3 className="mb-3 text-2xl font-light" style={{ color: '#2B3B5C' }}>
                      {destination.title}
                    </h3>
                    <p className="leading-relaxed text-dark/70">{destination.description}</p>
                  </div>
                </div>
              ))}

              <div className="destination-card fadeIn flex items-center justify-center overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl" style={{ backgroundColor: '#2B3B5C' }}>
                <div className="p-8 text-center">
                  <div className="mb-4 text-6xl font-light md:text-7xl" style={{ color: '#ECDBC5' }}>...</div>
                  <h3 className="mb-3 text-2xl font-light md:text-3xl" style={{ color: '#ECDBC5' }}>and many more</h3>
                  <p className="leading-relaxed" style={{ color: '#ECDBC5', opacity: 0.9 }}>
                    Discover unique destinations around the world
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="absolute right-0 top-1/4 h-64 w-64 rounded-full bg-gold/5 blur-3xl" />
        <div className="absolute bottom-1/4 left-0 h-96 w-96 rounded-full bg-gold/5 blur-3xl" />
      </section>

      <section className="relative overflow-hidden py-20 md:py-40">
        <div className="absolute inset-0">
          <Image
            src={getSupabaseTransformedImageUrl(`https://${LEGACY_MEDIA_HOSTS[0]}/storage/v1/object/public/stoarge/pages/journey-cta.jpg`, {
              width: 1600,
              quality: 52,
            })}
            alt="Journey claim points"
            fill
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-dark/95" />
        </div>

        <div className="container relative mx-auto px-4 md:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <h2 className="reveal-text text-3xl font-light text-white md:text-4xl lg:text-5xl">
              Already Stayed With Us?
            </h2>
            <div className="mx-auto my-8 h-px w-16 bg-gold" />
            <p className="fadeIn mb-6 text-lg leading-relaxed text-white/90 md:text-xl">
              Create your free Journey account or book your stay directly through RestNest to receive a
              personalized invitation to claim your Journey Points and access the members-only app.
            </p>
            <p className="fadeIn mb-12 text-lg font-medium leading-relaxed text-gold">
              You have up to 30 days after checkout to retroactively claim your Journey Points.
            </p>
            <div className="fadeIn flex flex-col justify-center gap-6 sm:flex-row">
              <a
                href="https://www.journey.com/traveler/invite/restnest"
                target="_blank"
                rel="noopener noreferrer"
                className="bg-gold px-10 py-4 text-sm font-medium tracking-[0.2em] text-white transition-colors duration-300 hover:bg-gold/90"
              >
                CLAIM YOUR POINTS
              </a>
              <a
                href="https://journey.com/brands/restnest?stayList=true"
                target="_blank"
                rel="noopener noreferrer"
                className="border-2 border-white px-10 py-4 text-sm font-medium tracking-[0.2em] text-white transition-colors duration-300 hover:bg-white hover:text-dark"
              >
                BOOK YOUR STAY
              </a>
            </div>
          </div>
        </div>
      </section>

      {showModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowModal(false)}
        >
          <div className="relative w-full max-w-md rounded-lg bg-white p-8" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="absolute right-4 top-4 text-2xl font-light text-gray-400 transition-colors hover:text-gray-600"
            >
              ×
            </button>

            <h2 className="mb-4 text-2xl font-light text-dark md:text-3xl">Download Journey App</h2>
            <p className="mb-8 leading-relaxed text-dark/70">
              Download the official Journey mobile app to access rewards and start earning points right
              away. Journey Members can redeem points for future stays, exclusive on-property
              experiences during your current visit, curated offers, and much more.
            </p>

            <div className="space-y-4">
              <a
                href="https://apps.apple.com/us/app/journey-earn-travel-rewards/id6738701605"
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-3 rounded-lg bg-black py-4 text-white transition-colors hover:bg-black/90"
              >
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
                </svg>
                <span className="font-medium">Download from App Store</span>
              </a>

              <a
                href="https://play.google.com/store/apps/details?id=com.joinjourney.app"
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-3 rounded-lg bg-black py-4 text-white transition-colors hover:bg-black/90"
              >
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L6.05,21.34L14.54,12.85L16.81,15.12M20.16,10.81C20.5,11.08 20.75,11.5 20.75,12C20.75,12.5 20.53,12.9 20.18,13.18L17.89,14.5L15.39,12L17.89,9.5L20.16,10.81M6.05,2.66L16.81,8.88L14.54,11.15L6.05,2.66Z" />
                </svg>
                <span className="font-medium">Download from Google Play</span>
              </a>
            </div>
          </div>
        </div>
      )}

      <div className="fixed bottom-8 left-8 z-50 flex">
        <a
          href="https://wa.me/17788584942"
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-16 w-16 items-center justify-center rounded-full bg-[#25D366] shadow-lg transition-transform duration-300 hover:scale-110"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-white">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
          </svg>
        </a>
      </div>

      <style jsx>{`
        .journey-card {
          position: relative;
          isolation: isolate;
          overflow: hidden;
        }

        .journey-card {
          will-change: transform, box-shadow;
        }

        .journey-card::after {
          content: '';
          position: absolute;
          top: 0;
          bottom: 0;
          left: -42%;
          width: 55%;
          z-index: -1;
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.02) 0%, rgba(255, 255, 255, 0.92) 55%, rgba(255, 255, 255, 0.16) 100%);
          transform: skewX(-28deg) translateX(-160%);
          transform-origin: left center;
          transition: transform 0.75s ease-out;
        }

        .journey-card:hover::after {
          transform: skewX(-28deg) translateX(240%);
        }

        .journey-card:hover img {
          opacity: 1;
        }

        .destination-card {
          position: relative;
          isolation: isolate;
        }
      `}</style>
    </>
  )
}

