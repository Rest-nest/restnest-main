import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';

export default function About() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/about');

  const [counters, setCounters] = useState({ properties: 0, guests: 0, years: 0 });
  const statsRef = useRef<HTMLElement>(null);
  const [hasAnimated, setHasAnimated] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !hasAnimated) {
            setHasAnimated(true);
            animateCounters();
          }
        });
      },
      { threshold: 0.5 }
    );

    if (statsRef.current) {
      observer.observe(statsRef.current);
    }

    return () => observer.disconnect();
  }, [hasAnimated]);

  const animateCounters = () => {
    const duration = 2000;
    const targets = { properties: 50, guests: 1000, years: 4 };
    const startTime = Date.now();

    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);

      setCounters({
        properties: Math.floor(targets.properties * progress),
        guests: Math.floor(targets.guests * progress),
        years: Math.floor(targets.years * progress),
      });

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    animate();
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Layout
      title={seoSettings?.meta_title}
      description={seoSettings?.meta_description}
      ogTitle={seoSettings?.og_title}
      ogDescription={seoSettings?.og_description}
      ogImage={seoSettings?.og_image_url}
      keywords={seoSettings?.keywords}
      canonicalUrl={seoSettings?.canonical_url || 'https://restnest.ca/about'}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={true} />

      {/* Hero Section with Video */}
      <section className="relative min-h-screen flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <video
            className="absolute inset-0 w-full h-full object-cover"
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
          <div className="absolute inset-0 bg-dark opacity-60"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative">
          <div className="max-w-4xl mx-auto text-center">
            <h1 className="text-4xl md:text-6xl lg:text-7xl font-light mb-6 tracking-wider leading-tight text-white">
              BEYOND <span className="font-light italic">ORDINARY</span>
            </h1>

            <div className="h-px w-24 bg-gold my-8 mx-auto"></div>

            <p className="text-white/90 text-lg md:text-xl mb-10 max-w-3xl mx-auto leading-relaxed">
              Welcome to RestNest, where exceptional care meets unparalleled luxury. We redefine property management across British Columbia's most coveted destinations.
            </p>
          </div>
        </div>

        {/* Scroll Indicator */}
        <div className="absolute bottom-12 left-0 right-0 flex justify-center">
          <a href="#story" className="text-white hover:text-gold transition-colors duration-300">
            <div className="flex flex-col items-center">
              <span className="text-sm tracking-widest mb-4">SCROLL</span>
              <div className="w-px h-12 bg-white/30 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-full bg-gold transform -translate-y-full animate-scroll"></div>
              </div>
            </div>
          </a>
        </div>
      </section>

      {/* Our Story Section */}
      <section id="story" className="py-32 md:py-48 bg-white relative overflow-hidden">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="relative">
              <div>
                <h2 className="text-4xl md:text-5xl lg:text-6xl mb-4 font-light">Our Legacy of Excellence</h2>
                <div className="h-px w-16 bg-gold mb-8"></div>
              </div>

              <div className="space-y-6">
                <p className="text-dark/80 leading-relaxed text-lg">
                  RestNest emerged from a singular vision: to elevate the standard of luxury property management in British Columbia. Our journey began in Kelowna, where our founder Shervin recognized an opportunity to create something extraordinary.
                </p>

                <p className="text-dark/80 leading-relaxed text-lg">
                  Today, our presence spans the breathtaking regions of Whistler and Vancouver, where we continue to set new benchmarks in luxury hospitality. Our mission transcends traditional property management – we create experiences that resonate with both discerning homeowners and distinguished guests.
                </p>
              </div>
            </div>

            <div className="relative h-[600px] md:h-[800px]">
              <div className="absolute inset-0">
                <img
                  src="https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?ixlib=rb-4.0.3"
                  alt="Luxury property view"
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
                <div className="absolute -bottom-8 -right-8 w-48 h-48 bg-gold flex items-center justify-center p-6 text-white text-xl font-light opacity-90">
                  Since 2020
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Decorative Elements */}
        <div className="absolute top-1/4 right-0 w-64 h-64 bg-gold/5 rounded-full blur-3xl"></div>
        <div className="absolute bottom-1/4 left-0 w-96 h-96 bg-gold/5 rounded-full blur-3xl"></div>
      </section>

      {/* Values Section */}
      <section className="py-32 md:py-48 bg-gray-50 relative overflow-hidden">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-24">
            <h2 className="text-4xl md:text-5xl font-light mb-4">Our Core Values</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-7xl mx-auto">
            {/* Excellence */}
            <div className="value-card group bg-white p-12 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl relative overflow-hidden">
              <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center mb-8 group-hover:bg-gold/20 transition-colors duration-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-8 h-8 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                </svg>
              </div>
              <h3 className="text-2xl font-light mb-4">Uncompromising Excellence</h3>
              <p className="text-dark/70 leading-relaxed">
                We maintain the highest standards in every aspect of our service, from property maintenance to guest experiences.
              </p>
            </div>

            {/* Innovation */}
            <div className="value-card group bg-white p-12 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl relative overflow-hidden">
              <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center mb-8 group-hover:bg-gold/20 transition-colors duration-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-8 h-8 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                </svg>
              </div>
              <h3 className="text-2xl font-light mb-4">Innovative Solutions</h3>
              <p className="text-dark/70 leading-relaxed">
                We continuously evolve our services, embracing new technologies and approaches to enhance the luxury experience.
              </p>
            </div>

            {/* Integrity */}
            <div className="value-card group bg-white p-12 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl relative overflow-hidden">
              <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center mb-8 group-hover:bg-gold/20 transition-colors duration-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-8 h-8 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
              </div>
              <h3 className="text-2xl font-light mb-4">Unwavering Integrity</h3>
              <p className="text-dark/70 leading-relaxed">
                Trust and transparency form the foundation of our relationships with homeowners and guests alike.
              </p>
            </div>
          </div>
        </div>

        {/* Decorative Elements */}
        <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-gold/5 rounded-full blur-3xl"></div>
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-gold/5 rounded-full blur-3xl"></div>
        </div>
      </section>

      {/* Leadership Section */}
      <section className="py-32 md:py-48 bg-white relative overflow-hidden">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-6xl mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
              <div className="relative h-[600px] order-2 lg:order-1">
                <div className="absolute inset-0">
                  <img
                    src="/assets/Shervin.jpg"
                    alt="Shervin"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
              </div>

              <div className="order-1 lg:order-2">
                <div>
                  <h2 className="text-4xl md:text-5xl font-light mb-4">Visionary Leadership</h2>
                  <div className="h-px w-16 bg-gold mb-8"></div>
                </div>

                <div className="space-y-6">
                  <p className="text-dark/80 leading-relaxed text-lg">
                    Under the visionary leadership of our founder Shervin, RestNest has redefined the standards of luxury property management in British Columbia. His profound understanding of both hospitality and real estate has shaped our unique approach to service excellence.
                  </p>

                  <p className="text-dark/80 leading-relaxed text-lg">
                    Shervin's commitment to innovation and exceptional service has established RestNest as the premier choice for discerning property owners and guests seeking unparalleled experiences in BC's most prestigious locations.
                  </p>

                  <div className="flex items-center gap-4 mt-8">
                    <div className="h-px w-12 bg-gold"></div>
                    <p className="text-gold">Shervin, Founder & CEO</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section ref={statsRef} className="py-24 bg-dark relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1600607687939-ce8a6c25118c')] bg-cover bg-center opacity-20"></div>
        <div className="absolute inset-0 bg-gradient-to-b from-dark via-dark/95 to-dark"></div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 max-w-7xl mx-auto">
            {/* Properties Managed */}
            <div className="text-center">
              <div className="text-4xl md:text-5xl text-white font-light mb-4">
                {counters.properties}+
              </div>
              <p className="text-gold uppercase tracking-wider text-sm">Properties Managed</p>
            </div>

            {/* Happy Guests */}
            <div className="text-center">
              <div className="text-4xl md:text-5xl text-white font-light mb-4">
                {counters.guests}+
              </div>
              <p className="text-gold uppercase tracking-wider text-sm">Happy Guests</p>
            </div>

            {/* Years Experience */}
            <div className="text-center">
              <div className="text-4xl md:text-5xl text-white font-light mb-4">
                {counters.years}+
              </div>
              <p className="text-gold uppercase tracking-wider text-sm">Years Experience</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-32 md:py-48 relative overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="https://images.unsplash.com/photo-1563911302283-d2bc129e7570"
            alt="Luxury property"
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-dark/60"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-4xl md:text-5xl font-light mb-6 text-white">Experience the Difference</h2>
            <p className="text-white/90 text-lg mb-12 leading-relaxed">
              Join us in redefining luxury property management and guest experiences in British Columbia's most coveted destinations.
            </p>
            <div className="flex flex-col sm:flex-row gap-6 justify-center">
              <Link
                to="/contact"
                className="bg-gold text-white px-10 py-4 uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
              >
                CONTACT US
              </Link>
              <Link
                to="/properties"
                className="border-2 border-white text-white px-10 py-4 uppercase tracking-wider hover:bg-white hover:text-dark transition-colors duration-300 text-sm font-medium"
              >
                VIEW PROPERTIES
              </Link>
            </div>
          </div>
        </div>
      </section>

      <Footer />

      <style>{`
        .animate-scroll {
          animation: scroll 2s ease-in-out infinite;
        }

        @keyframes scroll {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(100%); }
        }

        .value-card::after {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(120deg, transparent 0%, transparent 50%, rgba(172, 149, 118, 0.1) 50%, transparent 100%);
          transform: translateX(-100%);
          transition: transform 0.6s ease-out;
          z-index: -1;
        }

        .value-card:hover::after {
          transform: translateX(0);
        }
      `}</style>
    </Layout>
  );
}
