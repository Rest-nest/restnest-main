'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import Image from '@/components/OptimizedImage'

function ValueCard({
  title,
  description,
  icon,
}: {
  title: string
  description: string
  icon: ReactNode
}) {
  return (
    <div className="value-card group relative overflow-hidden bg-white p-10 md:p-12 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl">
      <div className="mb-8 flex h-16 w-16 items-center justify-center rounded-full bg-gold/10 transition-colors duration-500 group-hover:bg-gold/20">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-8 w-8 text-gold">
          {icon}
        </svg>
      </div>
      <h3 className="mb-4 text-2xl font-light text-dark">{title}</h3>
      <p className="leading-relaxed text-dark/70">{description}</p>
    </div>
  )
}

export default function AboutPageClient() {
  const [counters, setCounters] = useState({ properties: 0, guests: 0, years: 0 })
  const [hasAnimated, setHasAnimated] = useState(false)
  const statsRef = useRef<HTMLElement | null>(null)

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

  useEffect(() => {
    const target = statsRef.current
    if (!target || hasAnimated) return

    const animateCounters = () => {
      const duration = 2000
      const targets = { properties: 50, guests: 1000, years: 4 }
      const startTime = performance.now()

      const step = (currentTime: number) => {
        const progress = Math.min((currentTime - startTime) / duration, 1)

        setCounters({
          properties: Math.floor(targets.properties * progress),
          guests: Math.floor(targets.guests * progress),
          years: Math.floor(targets.years * progress),
        })

        if (progress < 1) {
          window.requestAnimationFrame(step)
        }
      }

      window.requestAnimationFrame(step)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || hasAnimated) return
          setHasAnimated(true)
          animateCounters()
          observer.disconnect()
        })
      },
      { threshold: 0.45 }
    )

    observer.observe(target)
    return () => observer.disconnect()
  }, [hasAnimated])

  return (
    <>
      <section className="relative flex min-h-[100svh] items-center justify-center overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <video
            className="absolute inset-0 h-full w-full object-cover"
            autoPlay
            loop
            muted
            playsInline
            poster="https://images.unsplash.com/photo-1600607687920-4e2a09cf159d"
          >
            <source
              src="https://player.vimeo.com/progressive_redirect/playback/746598694/rendition/1080p/file.mp4?loc=external&signature=d0ba28fdf06a19d9f516f9c0aca2c24e4f5c8b21afcb5a78771ee134df611d2c"
              type="video/mp4"
            />
          </video>
          <div className="absolute inset-0 bg-dark/60" />
        </div>

        <div className="container relative mx-auto px-4 py-24 md:px-8 md:py-20">
          <div className="mx-auto max-w-4xl text-center">
            <h1 className="reveal-text pre-visible text-4xl font-light leading-tight tracking-wider text-white md:text-6xl lg:text-7xl">
              BEYOND <span className="italic">ORDINARY</span>
            </h1>
            <div className="fadeIn pre-visible mx-auto my-8 h-px w-24 bg-gold" />
            <p className="fadeIn pre-visible mx-auto max-w-3xl text-lg leading-relaxed text-white/90 md:text-xl">
              Welcome to RestNest, where exceptional care meets unparalleled luxury. We redefine property
              management across British Columbia&apos;s most coveted destinations.
            </p>
          </div>
        </div>

        <div className="absolute bottom-8 left-0 right-0 flex justify-center md:bottom-12">
          <a href="#story" className="text-white transition-colors duration-300 hover:text-gold">
            <div className="flex flex-col items-center">
              <span className="mb-4 text-sm tracking-[0.3em]">SCROLL</span>
              <div className="relative h-12 w-px overflow-hidden bg-white/30">
                <div className="animate-scroll absolute inset-0 bg-gold" />
              </div>
            </div>
          </a>
        </div>
      </section>

      <section id="story" className="relative overflow-hidden bg-white py-20 md:py-40">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid items-center gap-16 lg:grid-cols-2">
            <div>
              <h2 className="reveal-text text-4xl font-light text-dark md:text-5xl lg:text-6xl">
                Our Legacy of Excellence
              </h2>
              <div className="my-8 h-px w-16 bg-gold" />
              <div className="space-y-6 text-lg leading-relaxed text-dark/80">
                <p>
                  RestNest emerged from a singular vision: to elevate the standard of luxury property
                  management in British Columbia. Our journey began in Kelowna, where our founder
                  Shervin recognized an opportunity to create something extraordinary.
                </p>
                <p>
                  Today, our presence spans the breathtaking regions of Whistler and Vancouver, where we
                  continue to set new benchmarks in luxury hospitality. Our mission transcends
                  traditional property management. We create experiences that resonate with both
                  discerning homeowners and distinguished guests.
                </p>
              </div>
            </div>

            <div className="relative h-[420px] sm:h-[520px] md:h-[720px]">
              <Image
                src="https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?ixlib=rb-4.0.3"
                alt="Luxury property view"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
              <div className="absolute -bottom-5 right-4 flex h-28 w-28 items-center justify-center bg-gold/95 p-4 text-center text-sm font-light text-white sm:-bottom-8 sm:-right-8 sm:h-40 sm:w-40 sm:p-6 sm:text-xl md:h-48 md:w-48">
                Since 2020
              </div>
            </div>
          </div>
        </div>

        <div className="absolute right-0 top-1/4 h-64 w-64 rounded-full bg-gold/5 blur-3xl" />
        <div className="absolute bottom-1/4 left-0 h-96 w-96 rounded-full bg-gold/5 blur-3xl" />
      </section>

      <section className="relative overflow-hidden bg-gray-50 py-20 md:py-40">
        <div className="container mx-auto px-4 md:px-8">
          <div className="mb-20 text-center">
            <h2 className="reveal-text text-4xl font-light text-dark md:text-5xl">Our Core Values</h2>
            <div className="mx-auto my-8 h-px w-16 bg-gold" />
          </div>

          <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-3 md:gap-8">
            <ValueCard
              title="Uncompromising Excellence"
              description="We maintain the highest standards in every aspect of our service, from property maintenance to guest experiences."
              icon={<path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />}
            />
            <ValueCard
              title="Innovative Solutions"
              description="We continuously evolve our services, embracing new technologies and approaches to enhance the luxury experience."
              icon={<path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />}
            />
            <ValueCard
              title="Unwavering Integrity"
              description="Trust and transparency form the foundation of our relationships with homeowners and guests alike."
              icon={<path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />}
            />
          </div>
        </div>

        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/4 top-1/4 h-64 w-64 rounded-full bg-gold/5 blur-3xl" />
          <div className="absolute bottom-1/4 right-1/4 h-96 w-96 rounded-full bg-gold/5 blur-3xl" />
        </div>
      </section>

      <section className="overflow-hidden bg-white py-20 md:py-40">
        <div className="container mx-auto px-4 md:px-8">
          <div className="mx-auto grid max-w-6xl items-center gap-16 lg:grid-cols-2">
            <div className="relative order-2 h-[420px] sm:h-[520px] lg:order-1 lg:h-[620px]">
              <Image
                src="/assets/Shervin.jpg"
                alt="Shervin"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover object-[center_25%]"
              />
            </div>

            <div className="order-1 lg:order-2">
              <h2 className="reveal-text text-4xl font-light text-dark md:text-5xl">Visionary Leadership</h2>
              <div className="my-8 h-px w-16 bg-gold" />
              <div className="space-y-6 text-lg leading-relaxed text-dark/80">
                <p>
                  Under the visionary leadership of our founder Shervin, RestNest has redefined the
                  standards of luxury property management in British Columbia. His profound
                  understanding of both hospitality and real estate has shaped our unique approach to
                  service excellence.
                </p>
                <p>
                  Shervin&apos;s commitment to innovation and exceptional service has established RestNest
                  as the premier choice for discerning property owners and guests seeking unparalleled
                  experiences in BC&apos;s most prestigious locations.
                </p>
                <div className="mt-8 flex items-center gap-4">
                  <div className="h-px w-12 bg-gold" />
                  <p className="text-gold">Shervin, Founder &amp; CEO</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section ref={statsRef} className="relative overflow-hidden bg-dark py-16 md:py-24">
        <div className="absolute inset-0">
          <Image
            src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c"
            alt="Luxury property background"
            fill
            sizes="100vw"
            className="object-cover opacity-20"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-dark via-dark/95 to-dark" />
        </div>

        <div className="container relative mx-auto px-4 md:px-8">
          <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-3 md:gap-12">
            <div className="text-center">
              <div className="mb-4 text-4xl font-light text-white md:text-5xl">{counters.properties}+</div>
              <p className="text-sm uppercase tracking-[0.25em] text-gold">Properties Managed</p>
            </div>
            <div className="text-center">
              <div className="mb-4 text-4xl font-light text-white md:text-5xl">{counters.guests}+</div>
              <p className="text-sm uppercase tracking-[0.25em] text-gold">Happy Guests</p>
            </div>
            <div className="text-center">
              <div className="mb-4 text-4xl font-light text-white md:text-5xl">{counters.years}+</div>
              <p className="text-sm uppercase tracking-[0.25em] text-gold">Years Experience</p>
            </div>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden py-20 md:py-40">
        <div className="absolute inset-0">
          <Image
            src="https://images.unsplash.com/photo-1563911302283-d2bc129e7570"
            alt="Luxury property"
            fill
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-dark/60" />
        </div>

        <div className="container relative mx-auto px-4 md:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="reveal-text text-4xl font-light text-white md:text-5xl">Experience the Difference</h2>
            <p className="mt-6 text-lg leading-relaxed text-white/90">
              Join us in redefining luxury property management and guest experiences in British
              Columbia&apos;s most coveted destinations.
            </p>
            <div className="mt-10 flex flex-col justify-center gap-4 sm:flex-row sm:gap-6">
              <Link
                href="/contact"
                className="bg-gold px-8 py-4 text-center text-sm font-medium tracking-[0.2em] text-white transition-colors duration-300 hover:bg-gold/90 sm:px-10"
              >
                CONTACT US
              </Link>
              <Link
                href="/properties"
                className="border-2 border-white px-8 py-4 text-center text-sm font-medium tracking-[0.2em] text-white transition-colors duration-300 hover:bg-white hover:text-dark sm:px-10"
              >
                VIEW PROPERTIES
              </Link>
            </div>
          </div>
        </div>
      </section>

      <style jsx>{`
        .animate-scroll {
          animation: scroll 2s ease-in-out infinite;
        }

        @keyframes scroll {
          0% {
            transform: translateY(-100%);
          }
          100% {
            transform: translateY(100%);
          }
        }

        .value-card::after {
          content: '';
          position: absolute;
          inset: 0;
          z-index: -1;
          background: linear-gradient(120deg, transparent 0%, transparent 50%, rgba(172, 149, 118, 0.1) 50%, transparent 100%);
          transform: translateX(-100%);
          transition: transform 0.6s ease-out;
        }

        .value-card:hover::after {
          transform: translateX(0);
        }
      `}</style>
    </>
  )
}
