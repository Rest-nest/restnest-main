import { useEffect, useState } from 'react';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';

export default function Journey() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/journey');

  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const title = "Journey - RestNest's Official Loyalty Partner";
  const description = "Experience more with Journey, RestNest's official loyalty partner. Earn and redeem points at our properties and hundreds of unique destinations worldwide.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/journey"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Hero Section */}
      <section className="relative h-screen flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://supabase.restnest.ca/storage/v1/object/public/stoarge/pages/journey-hero.jpg"
            alt="RestNest Luxury Property"
            className="absolute inset-0 w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-75"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative">
          <div className="max-w-5xl mx-auto text-center hero-content">
            <h1 className="text-4xl md:text-5xl lg:text-7xl font-light mb-8 tracking-wider leading-tight text-white reveal-text pre-visible">
              Meet <span className="font-light italic text-gold">Journey</span>
            </h1>

            <div className="h-px w-24 bg-gold my-8 mx-auto fadeIn pre-visible"></div>

            <p className="text-white/95 text-xl md:text-2xl mb-6 fadeIn pre-visible font-light max-w-3xl mx-auto leading-relaxed">
              RestNest's Official Loyalty Partner
            </p>

            <p className="text-white/90 text-lg md:text-xl mb-8 fadeIn pre-visible max-w-3xl mx-auto leading-relaxed">
              Your stay just got even more rewarding.
            </p>

            <p className="text-gold/90 text-base md:text-lg font-light italic fadeIn pre-visible tracking-wider">
              Worth Every Trip.
            </p>
          </div>
        </div>

        {/* Scroll Indicator */}
        <div className="absolute bottom-12 left-0 right-0 flex justify-center">
          <div className="flex flex-col items-center">
            <div className="text-white text-sm tracking-widest mb-4">EXPLORE</div>
            <a href="#about" className="text-white border border-white rounded-full w-12 h-12 flex items-center justify-center hover:bg-white hover:text-dark transition-all duration-300">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" />
              </svg>
            </a>
          </div>
        </div>
      </section>

      {/* About Journey Section */}
      <section id="about" className="py-32 md:py-48 relative overflow-hidden" style={{ backgroundColor: '#F8F6F3' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-5xl mx-auto">
            {/* Journey Logo */}
            <div className="flex justify-center mb-12 fadeIn">
              <img
                src="/assets/journey/JO_logo-RGB_PRIMARY - passport blue.png"
                alt="Journey Logo"
                className="w-48 md:w-64 h-auto"
                loading="lazy"
              />
            </div>

            <div className="text-center mb-16 fadeIn">
              <p className="text-xs md:text-sm uppercase tracking-widest mb-4" style={{ color: '#686C5C', letterSpacing: '0.2em' }}>WELCOME TO JOURNEY</p>
              <h2 className="text-3xl md:text-4xl lg:text-5xl mb-2 font-light reveal-text">A Curated Global Collection</h2>
              <div className="h-px w-16 mx-auto mb-8" style={{ backgroundColor: '#ECDBC5' }}></div>
            </div>

            <div className="space-y-8 fadeIn text-center">
              <p className="text-dark/80 leading-relaxed text-lg md:text-xl">
                RestNest is proud to be a founding member of <span className="text-gold font-medium">Journey</span> — a curated global collection of independently owned hotels and private retreats designed for travelers who seek authenticity, individuality, and unforgettable stays.
              </p>

              <p className="text-dark/80 leading-relaxed text-lg md:text-xl">
                Through our partnership with Journey, you can now earn and redeem points at RestNest and hundreds of other inspiring destinations around the world.
              </p>
            </div>
          </div>
        </div>

        {/* Decorative Elements */}
        <div className="absolute top-1/4 right-0 w-64 h-64 bg-gold/5 rounded-full blur-3xl"></div>
        <div className="absolute bottom-1/4 left-0 w-96 h-96 bg-gold/5 rounded-full blur-3xl"></div>
      </section>

      {/* How Journey Works Section */}
      <section className="py-32 md:py-48 relative overflow-hidden" style={{ backgroundColor: '#E5DDD1' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-20 fadeIn">
              <p className="text-xs md:text-sm uppercase tracking-widest mb-4" style={{ color: '#686C5C', letterSpacing: '0.2em' }}>MEMBERSHIP BENEFITS</p>
              <h2 className="text-3xl md:text-4xl lg:text-5xl font-light mb-2 reveal-text">How Journey Works</h2>
              <div className="h-px w-16 mx-auto mb-8" style={{ backgroundColor: '#ECDBC5' }}></div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-12 max-w-7xl mx-auto">
              {/* Earn Points */}
              <div className="journey-card group bg-white p-10 md:p-12 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn">
                <div className="flex items-center justify-center mb-8">
                  <img
                    src="/assets/journey/JO_logo-RGB_ TERN ICON - passport blue.png"
                    alt="Journey Icon"
                    className="w-16 h-16 object-contain opacity-80 group-hover:opacity-100 transition-opacity duration-500"
                  />
                </div>
                <h3 className="text-2xl md:text-3xl font-light mb-6" style={{ color: '#2B3B5C' }}>Earn Points When You Stay</h3>
                <div className="space-y-6 text-dark/70 leading-relaxed">
                  <div className="bg-white/50 p-6 rounded-lg border-l-4" style={{ borderColor: '#2B3B5C' }}>
                    <p className="text-lg mb-2"><span className="font-medium text-2xl" style={{ color: '#2B3B5C' }}>5x</span> points per dollar</p>
                    <p className="text-sm text-dark/60">when booking directly through RestNest</p>
                  </div>
                  <p className="text-sm text-dark/60 italic">Booking through a third party like Airbnb or Vrbo? You'll still earn <span className="font-medium" style={{ color: '#2B3B5C' }}>1x point per dollar</span> — but we always love when you come straight to us.</p>
                </div>
              </div>

              {/* Use Points */}
              <div className="journey-card group bg-white p-10 md:p-12 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn">
                <div className="flex items-center justify-center mb-8">
                  <img
                    src="/assets/journey/JO_logo-RGB_ TERN ICON - passport blue.png"
                    alt="Journey Icon"
                    className="w-16 h-16 object-contain opacity-80 group-hover:opacity-100 transition-opacity duration-500"
                  />
                </div>
                <h3 className="text-2xl md:text-3xl font-light mb-6" style={{ color: '#2B3B5C' }}>Use Points Instantly</h3>
                <div className="space-y-6 text-dark/70 leading-relaxed">
                  <p className="text-base">Journey lets you spend <span className="font-medium px-2 py-1 rounded" style={{ backgroundColor: '#ECDBC5', color: '#2B3B5C' }}>"pending points"</span> from your current stay in real time.</p>
                  <div className="space-y-3">
                    <p className="text-sm flex items-start gap-2">
                      <span className="text-xl" style={{ color: '#2B3B5C' }}>•</span>
                      <span>Late checkout</span>
                    </p>
                    <p className="text-sm flex items-start gap-2">
                      <span className="text-xl" style={{ color: '#2B3B5C' }}>•</span>
                      <span>Mini bar purchases</span>
                    </p>
                    <p className="text-sm flex items-start gap-2">
                      <span className="text-xl" style={{ color: '#2B3B5C' }}>•</span>
                      <span>Branded swag</span>
                    </p>
                    <p className="text-sm flex items-start gap-2">
                      <span className="text-xl" style={{ color: '#2B3B5C' }}>•</span>
                      <span>Local experience packages</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Elevated Status */}
              <div className="journey-card group bg-white p-10 md:p-12 shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn">
                <div className="flex items-center justify-center mb-8">
                  <img
                    src="/assets/journey/JO_logo-RGB_ TERN ICON - passport blue.png"
                    alt="Journey Icon"
                    className="w-16 h-16 object-contain opacity-80 group-hover:opacity-100 transition-opacity duration-500"
                  />
                </div>
                <h3 className="text-2xl md:text-3xl font-light mb-6" style={{ color: '#2B3B5C' }}>Enjoy Elevated Status</h3>
                <div className="space-y-6 text-dark/70 leading-relaxed">
                  <p className="text-base">Journey offers <span className="font-medium" style={{ color: '#2B3B5C' }}>six membership tiers</span>, from Traveler to invite-only Icon.</p>
                  <div className="flex items-center gap-2 justify-center flex-wrap">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#ECDBC5' }}></span>
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#D5CBBC' }}></span>
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#D28C6A' }}></span>
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#686C5C' }}></span>
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#2B3B5C' }}></span>
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#C47344' }}></span>
                  </div>
                  <p className="text-sm text-dark/60">The more you explore, the more exclusive your benefits become — including the ability to pool or transfer points with friends and family.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Decorative Elements */}
        <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-gold/5 rounded-full blur-3xl"></div>
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-gold/5 rounded-full blur-3xl"></div>
        </div>
      </section>

      {/* Download App Section */}
      <section className="py-24 relative overflow-hidden" style={{ backgroundColor: '#2B3B5C' }}>
        <div className="absolute inset-0 bg-[url('/hero.avif')] bg-cover bg-center opacity-10"></div>
        <div className="absolute inset-0 bg-gradient-to-b from-[#2B3B5C] via-[#2B3B5C]/95 to-[#2B3B5C]"></div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-4xl mx-auto text-center">
            {/* Journey Logo */}
            <div className="flex justify-center mb-8 fadeIn">
              <img
                src="/assets/journey/JO_logo-RGB_HORIZONTAL - white.png"
                alt="Journey Logo"
                className="w-40 md:w-56 h-auto"
                loading="lazy"
              />
            </div>

            <h2 className="text-3xl md:text-4xl lg:text-5xl font-light mb-8 text-white reveal-text">Ready to Start Your Journey?</h2>
            <div className="h-px w-16 mx-auto mb-8" style={{ backgroundColor: '#ECDBC5' }}></div>
            <p className="text-white/90 text-lg md:text-xl mb-12 leading-relaxed fadeIn">
              Download the Journey App to become a member and start earning points on your next stay with RestNest.
            </p>
            <div className="flex flex-col sm:flex-row gap-6 justify-center fadeIn">
              <button
                onClick={() => setShowModal(true)}
                className="px-8 py-4 bg-gold text-white font-medium tracking-wider hover:bg-gold/90 transition-all duration-300"
              >
                DOWNLOAD JOURNEY APP
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Where Your Journey Can Take You */}
      <section className="py-32 md:py-48 relative overflow-hidden" style={{ backgroundColor: '#F8F6F3' }}>
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-20 fadeIn">
              <p className="text-xs md:text-sm uppercase tracking-widest mb-4" style={{ color: '#686C5C', letterSpacing: '0.2em' }}>EXPLORE THE NETWORK</p>
              <h2 className="text-3xl md:text-4xl lg:text-5xl font-light mb-2 reveal-text">Where Your Journey Can Take You</h2>
              <div className="h-px w-16 mx-auto mb-8" style={{ backgroundColor: '#ECDBC5' }}></div>
              <p className="text-dark/80 leading-relaxed text-lg md:text-xl max-w-3xl mx-auto">
                As a Journey Member, your points unlock free nights, curated perks, and access to a growing world of one-of-a-kind destinations, including:
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
              {/* Destination Card 1 */}
              <div className="destination-card overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn" style={{ backgroundColor: '#F4F0E9' }}>
                <div className="relative h-64 overflow-hidden">
                  <img
                    src="https://images.unsplash.com/photo-1559827260-dc66d52bef19"
                    alt="Nihi Sumba"
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-110"
                    loading="lazy"
                  />
                </div>
                <div className="p-8">
                  <h3 className="text-2xl font-light mb-3" style={{ color: '#2B3B5C' }}>Nihi Sumba</h3>
                  <p className="text-dark/70 leading-relaxed">A luxury eco-resort in Indonesia with immersive cultural experiences</p>
                </div>
              </div>

              {/* Destination Card 2 */}
              <div className="destination-card overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn" style={{ backgroundColor: '#F4F0E9' }}>
                <div className="relative h-64 overflow-hidden">
                  <img
                    src="https://images.unsplash.com/photo-1566073771259-6a8506099945"
                    alt="The Annex Hotel"
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-110"
                    loading="lazy"
                  />
                </div>
                <div className="p-8">
                  <h3 className="text-2xl font-light mb-3" style={{ color: '#2B3B5C' }}>The Annex Hotel</h3>
                  <p className="text-dark/70 leading-relaxed">An urban escape in Toronto designed for the creatively curious</p>
                </div>
              </div>

              {/* Destination Card 3 */}
              <div className="destination-card overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn" style={{ backgroundColor: '#F4F0E9' }}>
                <div className="relative h-64 overflow-hidden">
                  <img
                    src="https://images.unsplash.com/photo-1510798831971-661eb04b3739"
                    alt="Onera"
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-110"
                    loading="lazy"
                  />
                </div>
                <div className="p-8">
                  <h3 className="text-2xl font-light mb-3" style={{ color: '#2B3B5C' }}>Onera</h3>
                  <p className="text-dark/70 leading-relaxed">Elevated treehouse-style retreats in Texas Hill Country</p>
                </div>
              </div>

              {/* Destination Card 4 */}
              <div className="destination-card overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn" style={{ backgroundColor: '#F4F0E9' }}>
                <div className="relative h-64 overflow-hidden">
                  <img
                    src="https://images.unsplash.com/photo-1544551763-46a013bb70d5"
                    alt="FLOHOM"
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-110"
                    loading="lazy"
                  />
                </div>
                <div className="p-8">
                  <h3 className="text-2xl font-light mb-3" style={{ color: '#2B3B5C' }}>FLOHOM</h3>
                  <p className="text-dark/70 leading-relaxed">Boutique floating hotels with a nautical soul across North America</p>
                </div>
              </div>

              {/* Destination Card 5 */}
              <div className="destination-card overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn" style={{ backgroundColor: '#F4F0E9' }}>
                <div className="relative h-64 overflow-hidden">
                  <img
                    src="https://images.unsplash.com/photo-1506905925346-21bda4d32df4"
                    alt="Dunton Hot Springs"
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-110"
                    loading="lazy"
                  />
                </div>
                <div className="p-8">
                  <h3 className="text-2xl font-light mb-3" style={{ color: '#2B3B5C' }}>Dunton Hot Springs</h3>
                  <p className="text-dark/70 leading-relaxed">A restored 1800s ghost town turned wilderness sanctuary in Colorado</p>
                </div>
              </div>

              {/* More Destinations */}
              <div className="destination-card flex items-center justify-center overflow-hidden shadow-lg transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl fadeIn" style={{ backgroundColor: '#2B3B5C' }}>
                <div className="p-8 text-center">
                  <div className="text-6xl md:text-7xl font-light mb-4" style={{ color: '#ECDBC5' }}>...</div>
                  <h3 className="text-2xl md:text-3xl font-light mb-3" style={{ color: '#ECDBC5' }}>and many more</h3>
                  <p className="leading-relaxed" style={{ color: '#ECDBC5', opacity: 0.9 }}>Discover unique destinations around the world</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Decorative Elements */}
        <div className="absolute top-1/4 right-0 w-64 h-64 bg-gold/5 rounded-full blur-3xl"></div>
        <div className="absolute bottom-1/4 left-0 w-96 h-96 bg-gold/5 rounded-full blur-3xl"></div>
      </section>

      {/* Claim Points CTA */}
      <section className="py-32 md:py-48 relative overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="https://supabase.restnest.ca/storage/v1/object/public/stoarge/pages/journey-cta.jpg"
            alt="RestNest Luxury Property"
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-dark/95"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-4xl mx-auto text-center">
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-light mb-8 text-white reveal-text">Already Stayed With Us?</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-white/90 text-lg md:text-xl mb-6 leading-relaxed fadeIn">
              Create your free Journey account or book your stay directly through RestNest to receive a personalized invitation to claim your Journey Points and access the members-only app.
            </p>
            <p className="text-gold text-lg mb-12 leading-relaxed fadeIn font-medium">
              You have up to 30 days after checkout to retroactively claim your Journey Points.
            </p>
            <div className="flex flex-col sm:flex-row gap-6 justify-center fadeIn">
              <a
                href="https://www.journey.com/traveler/invite/restnest"
                target="_blank"
                rel="noopener noreferrer"
                className="bg-gold text-white px-10 py-4 uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
              >
                CLAIM YOUR POINTS
              </a>
              <a
                href="https://journey.com/brands/restnest?stayList=true"
                target="_blank"
                rel="noopener noreferrer"
                className="border-2 border-white text-white px-10 py-4 uppercase tracking-wider hover:bg-white hover:text-dark transition-colors duration-300 text-sm font-medium"
              >
                BOOK YOUR STAY
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Journey App Download Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={() => setShowModal(false)}>
          <div className="bg-white rounded-lg max-w-md w-full p-8 relative" onClick={(e) => e.stopPropagation()}>
            {/* Close Button */}
            <button
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 text-2xl font-light"
            >
              ×
            </button>

            {/* Modal Content */}
            <h2 className="text-2xl md:text-3xl font-light mb-4 text-dark">Download Journey App</h2>

            <p className="text-dark/70 mb-8 leading-relaxed">
              Download the official Journey mobile app to access rewards and start earning points right away. Journey Members can redeem points for future stays, for exclusive on-property experiences during your current visit, for curated offers, and so much more.
            </p>

            {/* Download Buttons */}
            <div className="space-y-4">
              <a
                href="https://apps.apple.com/us/app/journey-earn-travel-rewards/id6738701605"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-3 w-full bg-black text-white py-4 rounded-lg hover:bg-black/90 transition-colors"
              >
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
                </svg>
                <span className="font-medium">Download from App Store</span>
              </a>

              <a
                href="https://play.google.com/store/apps/details?id=com.joinjourney.app"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-3 w-full bg-black text-white py-4 rounded-lg hover:bg-black/90 transition-colors"
              >
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L6.05,21.34L14.54,12.85L16.81,15.12M20.16,10.81C20.5,11.08 20.75,11.5 20.75,12C20.75,12.5 20.53,12.9 20.18,13.18L17.89,14.5L15.39,12L17.89,9.5L20.16,10.81M6.05,2.66L16.81,8.88L14.54,11.15L6.05,2.66Z" />
                </svg>
                <span className="font-medium">Download from Google Play</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Button */}
      <div className="flex fixed left-8 bottom-8 z-50">
        <a href="https://wa.me/17788584942" target="_blank" rel="noopener noreferrer" className="bg-[#25D366] rounded-full w-16 h-16 flex items-center justify-center shadow-lg hover:scale-110 transition-transform duration-300">
          <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-white">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
          </svg>
        </a>
      </div>

      <Footer />

      <style>{`
        .journey-card {
          position: relative;
          isolation: isolate;
          overflow: hidden;
        }

        .journey-card::after {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(120deg, transparent 0%, transparent 50%, rgba(172, 149, 118, 0.1) 50%, transparent 100%);
          transform: translateX(-100%);
          transition: transform 0.6s ease-out;
          z-index: -1;
        }

        .journey-card:hover::after {
          transform: translateX(0);
        }

        .destination-card {
          position: relative;
          isolation: isolate;
          overflow: hidden;
        }
      `}</style>
    </Layout>
  );
}
