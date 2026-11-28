import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';

export default function TravelInsurance() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/travel-insurance');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const title = "Travel Insurance | RestNest Luxury Properties";
  const description = "Comprehensive travel insurance options for your RestNest vacation rental. Protect your booking with flexible coverage plans tailored for luxury travel.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/travel-insurance"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Hero Section */}
      <section className="relative min-h-[60vh] flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1516738901171-8eb4fc13bd20?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury travel with peace of mind"
            className="w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative text-center">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
            Protect Your <span className="text-gold">Vacation</span> with Travel Insurance
          </h1>

          <div className="h-px w-16 bg-gold mx-auto my-8"></div>

          <p className="text-white/90 text-lg md:text-xl mb-10 fadeIn max-w-2xl mx-auto leading-relaxed">
            Your vacation is a significant investment, and unexpected events can disrupt even the best-laid plans. We've partnered with Trip Preserver to offer travel insurance that covers cancellations, trip delays, medical emergencies, and more.
          </p>

          <Link
            to="/get-travel-insurance"
            className="inline-block px-10 py-4 bg-gold text-white uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
          >
            GET TRAVEL INSURANCE
          </Link>
        </div>
      </section>

      {/* Introduction Section */}
      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-12 fadeIn">
              <h2 className="text-3xl md:text-4xl font-light mb-8 reveal-text">Why Buy Travel Insurance?</h2>
              <ul className="text-dark/80 leading-relaxed text-lg space-y-3 text-left list-disc pl-6">
                <li>Reimbursement for trip cancellations due to illness, family emergencies, or other covered reasons.</li>
                <li>Coverage for trip interruptions and delays, including weather-related disruptions.</li>
                <li>Medical expense protection in case of accidents or sickness while traveling.</li>
                <li>Emergency medical evacuation and repatriation of remains.</li>
                <li>Coverage for lost, stolen, or damaged baggage.</li>
                <li>Rental car damage coverage.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Policy Highlights Section */}
      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">
              Policy Highlights
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {/* Highlight 1 */}
            <div className="bg-white p-8 md:p-10 shadow-lg transition-transform duration-300 hover:-translate-y-2 fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 01-.75.75h-.75m-6-1.5H2.25m19.5 0v.75c0 .414-.336.75-.75.75h-.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 01-.75.75h-.75" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Rental Coverage</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Up to $100,000 reimbursement for rental costs.
              </p>
            </div>

            {/* Highlight 2 */}
            <div className="bg-white p-8 md:p-10 shadow-lg transition-transform duration-300 hover:-translate-y-2 fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Trip Delay</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                $200 per day ($750 maximum) for expenses related to trip delay such as hotel accommodations.
              </p>
            </div>

            {/* Highlight 3 */}
            <div className="bg-white p-8 md:p-10 shadow-lg transition-transform duration-300 hover:-translate-y-2 fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Medical Coverage</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Up to $25,000 medical expense coverage.
              </p>
            </div>

            {/* Highlight 4 */}
            <div className="bg-white p-8 md:p-10 shadow-lg transition-transform duration-300 hover:-translate-y-2 fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Emergency Evacuation</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Up to $525,000 in emergency medical evacuation and repatriation of remains coverage.
              </p>
            </div>

            {/* Highlight 5 */}
            <div className="bg-white p-8 md:p-10 shadow-lg transition-transform duration-300 hover:-translate-y-2 fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.631 8.41m5.96 5.96a14.926 14.926 0 01-5.841 2.58m-.119-8.54a6 6 0 00-7.381 5.84h4.8m2.581-5.84a14.927 14.927 0 00-2.58 5.84m2.699 2.7c-.103.021-.207.041-.311.06a15.09 15.09 0 01-2.448-2.448 14.9 14.9 0 01.06-.312m-2.24 2.39a4.493 4.493 0 00-1.757 4.306 4.493 4.493 0 004.306-1.758M16.5 9a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Baggage Delay</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                $200 per day for baggage delay ($1000 maximum).
              </p>
            </div>

            {/* Highlight 6 */}
            <div className="bg-white p-8 md:p-10 shadow-lg transition-transform duration-300 hover:-translate-y-2 fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Baggage Protection</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Up to $1250 for loss, theft, or damage to baggage (including sporting equipment).
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* What's Covered Section */}
      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-12 fadeIn">
              <h2 className="text-3xl md:text-4xl font-light mb-8 reveal-text">What's Covered?</h2>
              <p className="text-dark/80 leading-relaxed text-lg mb-6">
                Trip Preserver provides comprehensive coverage for:
              </p>
              <div className="text-left">
                {/* Coverage items */}
                <div className="flex items-start mb-6">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Trip Cancellation & Interruption</h3>
                    <p className="text-dark/80">Reimbursement for non-refundable payments if you must cancel or cut your trip short.</p>
                  </div>
                </div>

                <div className="flex items-start mb-6">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Medical Emergencies</h3>
                    <p className="text-dark/80">Up to $25,000 in medical expense coverage.</p>
                  </div>
                </div>

                <div className="flex items-start mb-6">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Emergency Evacuation</h3>
                    <p className="text-dark/80">Coverage up to $525,000.</p>
                  </div>
                </div>

                <div className="flex items-start mb-6">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Trip Delays & Missed Connections</h3>
                    <p className="text-dark/80">Assistance with lodging and meals due to delays.</p>
                  </div>
                </div>

                <div className="flex items-start mb-6">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Baggage Protection</h3>
                    <p className="text-dark/80">Coverage for lost, delayed, or damaged baggage.</p>
                  </div>
                </div>

                <div className="flex items-start mb-6">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Natural Disasters</h3>
                    <p className="text-dark/80">Covers trip cancellation due to uninhabitability of the vacation home or primary residence due to a natural disaster.</p>
                  </div>
                </div>

                <div className="flex items-start mb-6">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Weather Conditions</h3>
                    <p className="text-dark/80">Lack of snowfall causing ski facility closures.</p>
                  </div>
                </div>

                <div className="flex items-start">
                  <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-dark mb-2">Health Emergencies</h3>
                    <p className="text-dark/80">Coverage for sickness, injury, or death of you, a family member, or a traveling companion.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">
              Frequently Asked Questions
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="max-w-3xl mx-auto space-y-6 fadeIn">
            <div className="bg-white p-6 md:p-8">
              <h3 className="text-xl font-medium text-dark mb-4">When should I purchase travel insurance?</h3>
              <p className="text-dark/80 leading-relaxed">
                Travel insurance must be purchased before your trip begins. To be eligible for a pre-existing condition waiver, purchase within 21 days of your initial deposit.
              </p>
            </div>

            <div className="bg-white p-6 md:p-8">
              <h3 className="text-xl font-medium text-dark mb-4">What if I need to cancel my trip?</h3>
              <p className="text-dark/80 leading-relaxed">
                If you cancel for a covered reason, you may be reimbursed for non-refundable expenses.
              </p>
            </div>

            <div className="bg-white p-6 md:p-8">
              <h3 className="text-xl font-medium text-dark mb-4">Does it cover COVID-19-related cancellations?</h3>
              <p className="text-dark/80 leading-relaxed">
                Certain plans may provide coverage for COVID-19-related cancellations or medical emergencies. Check your policy details for specifics.
              </p>
            </div>

            <div className="bg-white p-6 md:p-8">
              <h3 className="text-xl font-medium text-dark mb-4">How do I file a claim?</h3>
              <p className="text-dark/80 leading-relaxed">
                You can file a claim online at Trip Preserver Claims or call 1-866-889-7409.
              </p>
            </div>
          </div>

          <div className="text-center mt-12">
            <p className="text-dark/70 mb-8">
              For complete details, visit the Trip Preserver Website.
            </p>
            <Link
              to="/get-travel-insurance"
              className="inline-block px-10 py-4 bg-gold text-white uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
            >
              PROTECT YOUR TRIP NOW
            </Link>
          </div>
        </div>
      </section>

      {/* Contact Form Section */}
      <section id="contact-form" className="relative py-24 min-h-[70vh]">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1518623001395-125242310d0c?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Peaceful luxury travel"
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl md:text-5xl font-light mb-6 text-white reveal-text">
              Secure Your Travel Protection
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-white/90 text-lg mb-12 max-w-2xl mx-auto fadeIn">
              Ready to protect your luxury getaway? Select your plan now and travel with complete peace of mind, knowing you're covered by premium travel protection designed specifically for discerning travelers.
            </p>

            <div className="flex flex-col md:flex-row justify-center gap-6 mt-8">
              <Link
                to="/get-travel-insurance"
                className="px-8 py-4 bg-gold text-white hover:bg-opacity-90 transition-all duration-300 fadeIn"
              >
                GET TRAVEL INSURANCE
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* WhatsApp Button */}
      <div className="flex fixed left-8 bottom-8 z-50">
        <a href="https://wa.me/17788584942" target="_blank" rel="noopener noreferrer" className="bg-[#25D366] rounded-full w-16 h-16 flex items-center justify-center shadow-lg hover:scale-110 transition-transform duration-300">
          <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-white">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
          </svg>
        </a>
      </div>

      <Footer />
    </Layout>
  );
}
