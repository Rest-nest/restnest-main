import { useEffect, useState, type FormEvent } from 'react';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';
import { sendInquirySMS, extractFirstName } from '../services/smsService';
import { trackViewContent, trackLead, generateEventId, trackContact } from '../utils/metaPixel';

export default function Management() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/management');

  const [formStatus, setFormStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    subject: 'property-management',
    message: ''
  });

  useEffect(() => {
    window.scrollTo(0, 0);

    // Track page view
    trackViewContent({
      content_name: 'Property Management Services',
      content_category: 'owner',
      content_type: 'service',
    });
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormStatus('submitting');

    const eventId = generateEventId();

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

      const response = await fetch(`${supabaseUrl}/rest/v1/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': supabaseKey,
          'Authorization': `Bearer ${supabaseKey}`,
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({
          type: 'property-management',
          name: formData.name,
          email: formData.email,
          phone: formData.phone || null,
          subject: formData.subject,
          message: formData.message,
          status: 'new'
        })
      });

      if (response.ok) {
        // Send SMS notification if phone provided
        if (formData.phone) {
          const firstName = extractFirstName(formData.name);
          await sendInquirySMS({ phone: formData.phone, firstName });
        }

        // Track lead event
        trackLead({
          content_name: 'Management Inquiry',
          content_category: 'owner_lead',
          eventID: eventId,
        });

        setFormStatus('success');
        setFormData({
          name: '',
          email: '',
          phone: '',
          subject: 'property-management',
          message: ''
        });
      } else {
        setFormStatus('error');
      }
    } catch (error) {
      console.error('Form submission error:', error);
      setFormStatus('error');
    }
  };

  const title = "Luxury Property Management | RestNest";
  const description = "Professional luxury property management services in BC. RestNest maximizes your rental income while maintaining the highest standards of property care.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/management"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Hero Section */}
      <section className="relative min-h-screen flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury property management"
            className="w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative">
          <div className="max-w-3xl">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
              Luxury Rental Management in BC
            </h1>

            <div className="h-px w-16 bg-gold my-8"></div>

            <p className="text-white/90 text-lg md:text-xl mb-10 fadeIn max-w-2xl leading-relaxed">
              Join hands with our experts and transform your investment journey. Your vacation rental should be a gateway to peace, not a source of stress. Entrust it to us and witness the seamless blend of profitability and tranquility.
            </p>

            <a
              href="#contact"
              className="inline-block px-10 py-4 bg-gold text-white uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
            >
              UNVEIL STRESS-FREE RENTAL MANAGEMENT
            </a>
          </div>
        </div>
      </section>

      {/* Introduction Section */}
      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-16">
              <h2 className="text-3xl md:text-4xl font-light mb-8 reveal-text">
                Unparalleled Full-Service Short-term Rental Management
              </h2>
              <p className="text-dark/80 leading-relaxed text-lg fadeIn">
                Rest easy knowing that with your lavish property in our meticulous care—whether you're expecting visitors, stopping by for your own summer getaway, or spending winter at home—is always in the condition that you expect: flawless.
              </p>
            </div>

            <div className="space-y-8 fadeIn">
              <p className="text-dark/80 leading-relaxed">
                From orchestrating year-round maintenance to screening your potential guests to ensure the perfect fit, allow us to take care of everything, so you don't have to.
              </p>

              <p className="text-dark/80 leading-relaxed">
                Whether it's marketing, guest management, furniture insurance, pool maintenance, lawn mowing, housekeeping or snow removal: you name it, we'll take care of it to your standard, at a rate you'll feel good about.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Our Approach Section */}
      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-16">
              <h2 className="text-3xl md:text-4xl font-light mb-4 reveal-text">
                Our Individualized Approach
              </h2>
              <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
              <p className="text-dark/70 text-lg fadeIn">Property Management Unlike Any</p>
            </div>

            <div className="space-y-8 fadeIn">
              <p className="text-dark/80 leading-relaxed text-lg">
                'Quality over quantity' is no cliche to us. At RestNest, we never compromise our standards in exchange for increasing our property listing. We proudly uphold our identity as a boutique luxury property management company.
              </p>

              <p className="text-dark/80 leading-relaxed text-lg">
                As a member of RestNest, our owners never feel that their property is just another random item on a list of a hundred or so. Every home or apartment we care for is treated as a unique asset, with its own story and experiences to share, and every owner an invaluable partner sharing the same passion and goal.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Advantages Grid */}
      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <h2 className="text-3xl md:text-4xl font-light mb-16 text-center reveal-text">
            Advantages of our comprehensive property management
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 max-w-7xl mx-auto">
            {/* Advantage 1 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0l-5.571 3-5.571-3" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Seamless Management</h3>
              <p className="text-dark/70 leading-relaxed">
                Reap the benefits of your investment with our all-inclusive management services, specializing in luxury homes.
              </p>
            </div>

            {/* Advantage 2 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Custom-Fit Solutions</h3>
              <p className="text-dark/70 leading-relaxed">
                Our offerings, meticulously crafted to echo your property's unique charm, meet your high standards without compromise.
              </p>
            </div>

            {/* Advantage 3 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Authentic Local Knowledge</h3>
              <p className="text-dark/70 leading-relaxed">
                Our substantial presence in BC ensures your property garners only the best care, drawing from a wealth of the finest local resources.
              </p>
            </div>

            {/* Advantage 4 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Real-Time Insights</h3>
              <p className="text-dark/70 leading-relaxed">
                Get immediate access to earnings reports, booking schedules, and financial statements through our exclusive owner's dashboard.
              </p>
            </div>

            {/* Advantage 5 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Guest-Centric Experiences</h3>
              <p className="text-dark/70 leading-relaxed">
                Our dedicated app allows guests to have all property details at their fingertips, enhancing their in-house experience.
              </p>
            </div>

            {/* Advantage 6 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Guaranteed Security</h3>
              <p className="text-dark/70 leading-relaxed">
                We go beyond just insurance, offering guest coverage for any damages, ensuring your peace of mind.
              </p>
            </div>

            {/* Advantage 7 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Data-Driven Pricing</h3>
              <p className="text-dark/70 leading-relaxed">
                Utilize our dynamic pricing strategies powered by market research to ensure consistent bookings and robust revenue.
              </p>
            </div>

            {/* Advantage 8 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z" />
                </svg>
              </div>
              <h3 className="text-xl font-medium text-dark mb-4">Consistently Immaculate</h3>
              <p className="text-dark/70 leading-relaxed">
                Comprehensive post-visit clean-ups guarantee your property is always in pristine condition, ready for you or your guests.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Value Proposition Section */}
      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-16">
              <h2 className="text-3xl md:text-4xl font-light mb-4 reveal-text">We hear you!</h2>
              <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            </div>

            <div className="bg-white p-8 md:p-12 shadow-lg fadeIn">
              <p className="text-dark/80 leading-relaxed text-lg mb-8">
                Navigating the complexities of rental management can often feel daunting, particularly due to the significant expenses involved, compelling property owners to compromise on quality. RestNest stands apart by offering a full suite of exceptional services, designed to deliver premium value without the premium price tag.
              </p>

              <div className="space-y-8">
                <div>
                  <h3 className="text-xl font-medium text-dark mb-4">Comprehensive Care, Unmatched Serenity</h3>
                  <p className="text-dark/70 leading-relaxed">
                    Embrace the ease as every intricate detail is handled with expert care. From selecting the crème de la crème of service providers to regular check-ups and guest matching, we lift the weight off your shoulders.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-medium text-dark mb-4">Your Journey to Serenity, Simplified</h3>
                  <p className="text-dark/70 leading-relaxed">
                    In just a few steps, immerse yourself in the tranquility that comes with unparalleled property management.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Perfect Fit Section */}
      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <h2 className="text-3xl md:text-4xl font-light mb-16 text-center reveal-text">
              Transform Your Investment Experience
            </h2>

            <div className="space-y-8 fadeIn">
              <p className="text-dark/80 leading-relaxed text-lg text-center mb-12">
                If you're ready to turn your premium vacation property into profit, our complete rental management package is for you.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Checklist items */}
                <div className="space-y-6">
                  <div className="flex items-start">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold mr-3 mt-1 flex-shrink-0">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-dark/80">You want to make more money from your real estate investment.</p>
                  </div>

                  <div className="flex items-start">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold mr-3 mt-1 flex-shrink-0">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-dark/80">You don't have the time or resources to manage a listing, screen potential guests, manage bookings, handover keys, find cleaners, and more.</p>
                  </div>

                  <div className="flex items-start">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold mr-3 mt-1 flex-shrink-0">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-dark/80">You're currently renting your vacation home, but know you could be earning more from your investment.</p>
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="flex items-start">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold mr-3 mt-1 flex-shrink-0">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-dark/80">You've been opposed to renting your home because you don't want anyone to damage your property, make a mess, or disturb your neighbours.</p>
                  </div>

                  <div className="flex items-start">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold mr-3 mt-1 flex-shrink-0">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-dark/80">You don't want to rent your vacation home because you don't know what weekends you're going to be there yourself and coordinating it all is too much work to bother.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="relative py-24 min-h-[70vh]">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury property interior"
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl md:text-5xl font-light mb-6 text-white reveal-text">
              Experience the RestNest Difference
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-white/90 text-lg mb-8 fadeIn">
              Request an appointment with our property management experts to discuss how we can transform your investment experience.
            </p>

            {/* Contact Form */}
            <form
              id="contact-form"
              className="bg-white/10 backdrop-blur-md p-8 md:p-12 fadeIn"
              onSubmit={handleSubmit}
            >
              {/* Form Status Messages */}
              {formStatus !== 'idle' && (
                <div className="p-4 mb-4 text-center">
                  {formStatus === 'success' && (
                    <div className="bg-green-700/30 text-white p-3">
                      <p>Thank you for your message! We will get back to you soon.</p>
                    </div>
                  )}
                  {formStatus === 'error' && (
                    <div className="bg-red-700/30 text-white p-3">
                      <p>There was an error. Please try again or contact us directly.</p>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label htmlFor="name" className="block text-white/80 text-sm mb-2">Name</label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    className="w-full border border-white/20 bg-transparent p-3 text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="email" className="block text-white/80 text-sm mb-2">Email</label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    className="w-full border border-white/20 bg-transparent p-3 text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label htmlFor="phone" className="block text-white/80 text-sm mb-2">Phone Number</label>
                  <input
                    type="tel"
                    id="phone"
                    name="phone"
                    placeholder="(778) 555-1234"
                    className="w-full border border-white/20 bg-transparent p-3 text-white placeholder-white/50 focus:outline-none focus:border-gold"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="subject" className="block text-white/80 text-sm mb-2">Subject</label>
                  <select
                    id="subject"
                    name="subject"
                    className="w-full border border-white/20 bg-transparent p-3 text-white focus:outline-none focus:border-gold custom-select"
                    required
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  >
                    <option value="property-management" className="bg-black">Property Management</option>
                    <option value="booking" className="bg-black">Property Booking</option>
                    <option value="collective-rentals" className="bg-black">Collective Rentals</option>
                    <option value="general" className="bg-black">General Inquiry</option>
                  </select>
                </div>
              </div>

              <div className="mb-6">
                <label htmlFor="message" className="block text-white/80 text-sm mb-2">Message</label>
                <textarea
                  id="message"
                  name="message"
                  rows={6}
                  className="w-full border border-white/20 bg-transparent p-3 text-white focus:outline-none focus:border-gold"
                  required
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                ></textarea>
              </div>

              <div className="flex justify-center">
                <button
                  type="submit"
                  className="px-12 py-4 bg-gold text-white hover:bg-opacity-90 transition-all duration-300"
                  disabled={formStatus === 'submitting'}
                >
                  {formStatus === 'submitting' ? 'SENDING...' : 'SEND MESSAGE'}
                </button>
              </div>
            </form>

            {/* Alternative Contact */}
            <div className="mt-8 text-white/90 fadeIn">
              <p>Prefer to talk directly? Call us at <a href="tel:+17788584942" className="text-gold hover:underline" onClick={() => trackContact({ content_category: 'owner_lead', content_name: 'phone_call' })}>778-858-4942</a></p>
              <p>Or email us at <a href="mailto:info@restnest.ca" className="text-gold hover:underline" onClick={() => trackContact({ content_category: 'owner_lead', content_name: 'email' })}>info@restnest.ca</a></p>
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

      <style>{`
        .backdrop-blur-md {
          backdrop-filter: blur(12px);
        }

        @media (max-width: 768px) {
          .backdrop-blur-md {
            backdrop-filter: blur(8px);
          }
        }

        .custom-select {
          appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='white'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'/%3E%3C/svg%3E");
          background-repeat: no-repeat;
          background-position: right 1rem center;
          background-size: 1.5em;
          padding-right: 2.5rem;
        }
      `}</style>
    </Layout>
  );
}
