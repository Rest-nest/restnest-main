import { useEffect, useState, type FormEvent } from 'react';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';
import { sendInquirySMS, extractFirstName } from '../services/smsService';
import { trackLead, generateEventId, trackContact } from '../utils/metaPixel';

export default function CollectiveRentals() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/collective-rentals');

  const [formStatus, setFormStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [formData, setFormData] = useState({
    name: '',
    organization: '',
    email: '',
    phone: '',
    message: ''
  });

  useEffect(() => {
    window.scrollTo(0, 0);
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
          type: 'collective-rentals',
          name: formData.name,
          email: formData.email,
          message: formData.message,
          organization: formData.organization || null,
          phone: formData.phone || null,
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
          content_name: 'Collective Rentals Partnership',
          content_category: 'owner_lead',
          eventID: eventId,
        });

        setFormStatus('success');
        setFormData({
          name: '',
          organization: '',
          email: '',
          phone: '',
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

  const title = "Collective Rentals | RestNest Luxury Properties";
  const description = "Corporate retreats and group bookings at RestNest properties. Exclusive access to multiple luxury homes for team events, family reunions, and special occasions.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/collective-rentals"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Hero Section */}
      <section className="relative min-h-screen flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src="/hero.avif"
            alt="Luxury mountain home in British Columbia"
            className="w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 md:py-0 relative mt-16">
          <div className="max-w-3xl">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
              Exclusive Escapes<br /><span className="text-gold font-light">A RestNest Partnership</span>
            </h1>

            <div className="h-px w-16 bg-gold my-8"></div>

            <p className="text-white/90 text-lg md:text-xl mb-10 fadeIn max-w-2xl leading-relaxed">
              Your Collective Members, Our Homes. RestNest has curated a selection of unparalleled homes in the most desirable destinations across BC for your collective members.
            </p>

            <a
              href="#contact"
              className="inline-block px-10 py-4 bg-gold text-white uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
            >
              LET'S CHAT
            </a>
          </div>
        </div>
      </section>

      {/* Introduction Section */}
      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 md:gap-24 items-center">
            <div>
              <div className="fadeIn">
                <h2 className="text-3xl md:text-4xl lg:text-5xl mb-6 font-light reveal-text">
                  Your Collective Members, Our Homes
                </h2>
                <div className="h-px w-16 bg-gold mb-8"></div>
              </div>

              <p className="text-dark/80 leading-relaxed mb-6 fadeIn">
                RestNest has curated a selection of unparalleled homes in the most desirable destinations across BC for your collective members. With new regulations limiting short-term rentals, accessing private vacation retreats for stays under 90 days has become a challenge.
              </p>

              <p className="text-dark/80 leading-relaxed mb-6 fadeIn">
                RestNest partners with your community to design a tailored program, allowing your members to continue enjoying premier destinations like Kelowna and Whistler, without the hassle.
              </p>

              <p className="text-dark/80 leading-relaxed fadeIn">
                Think of this as a 3-month timeshare—no long-term commitment, just memorable experiences.
              </p>
            </div>

            <div className="relative h-[400px] md:h-[600px] fadeIn">
              <img
                src="https://images.unsplash.com/photo-1582268611958-ebfd161ef9cf?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
                alt="Luxury property shared among collective members"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>

      {/* The Problem Section */}
      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">
              The Problem
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-dark/70 text-lg max-w-3xl mx-auto">
              Accessing Luxury Stays Amid BC's New Rental Regulations
            </p>
          </div>

          <div className="max-w-4xl mx-auto bg-white p-8 md:p-12 shadow-lg fadeIn">
            <p className="text-dark/80 leading-relaxed mb-6">
              Recent changes to BC's short-term rental regulations now require a minimum 90-day rental period for vacation homes, making it difficult for families that used to rent high-end homes for shorter stays.
            </p>

            <p className="text-dark/80 leading-relaxed mb-6">
              Since most luxury homes in Kelowna and Whistler are secondary residences, owners are no longer allowed to rent them out for shorter periods. As a result, many of these beautiful properties remain underutilized, leaving travelers with limited options when visiting for only a few weeks.
            </p>

            <p className="text-dark/80 leading-relaxed">
              Additionally, coordinating a 90-day booking with a group can be complex. That's why we simplify the process for you, making it easy and stress-free to access luxury accommodations.
            </p>
          </div>
        </div>
      </section>

      {/* Our Solution Section */}
      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">
              Our Solution
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="max-w-4xl mx-auto text-center fadeIn">
            <p className="text-dark/80 leading-relaxed mb-16 text-lg">
              We partner with select clubs, collectives, and community groups to provide their members exclusive access to luxury vacation homes that are now off the market due to recent rental regulations. By partnering with RestNest, you can offer your members a tailored vacation experience, allowing them to continue enjoying the best of BC's destinations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-center max-w-5xl mx-auto">
            <div className="bg-gray-50 p-8 md:p-12 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Shared 90-Day Booking</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                As a partner, your group can reserve a 90-day rental for a luxury vacation home from our exclusive selection. The stay is shared among your members, each selecting their preferred dates within the 90-day period. This means your members pay only for the time they stay, making it an affordable way to access premium accommodations.
              </p>
            </div>

            <div className="bg-gray-50 p-8 md:p-12 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Personalized Experience</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                We design a curated stay experience based on your members' preferences and interests, offering them flexibility in choosing dates and properties that match their needs. Our team manages all aspects of the booking and trip planning, so you can focus on providing a valuable, seamless benefit to your members.
              </p>
            </div>
          </div>

          <div className="max-w-4xl mx-auto text-center mt-16 fadeIn">
            <p className="text-dark/80 leading-relaxed text-lg">
              By joining forces with RestNest, you can offer your members access to beautiful homes in Kelowna and Whistler, ensuring they continue to enjoy exclusive getaways while staying compliant with BC's rental regulations.
            </p>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="py-16 md:py-32 bg-gray-50 relative overflow-hidden">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">
              How It Works
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-dark/70 text-lg max-w-3xl mx-auto">
              From Partnership to Perfect Stays
            </p>
          </div>

          {/* Steps */}
          <div className="relative max-w-5xl mx-auto">
            {/* Connecting Line */}
            <div className="absolute top-12 left-12 md:left-1/2 h-[calc(100%-80px)] w-px bg-gold/30 -z-1 hidden md:block"></div>

            {/* Step 1 */}
            <div className="flex flex-col md:flex-row items-start mb-16 md:mb-24 relative">
              <div className="md:w-1/2 pr-0 md:pr-16 text-right hidden md:block">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Initial Contact</h3>
                  <p className="text-dark/70 leading-relaxed">
                    Reach out to explore the partnership. We'll discuss your community's needs and how our program can benefit your members.
                  </p>
                </div>
              </div>

              <div className="w-16 h-16 md:absolute md:left-1/2 md:-ml-8 bg-white rounded-full flex items-center justify-center shadow-md mb-4 md:mb-0 border-4 border-gold/20 fadeIn">
                <div className="w-10 h-10 rounded-full bg-gold/10 flex items-center justify-center">
                  <span className="text-gold font-medium">1</span>
                </div>
              </div>

              <div className="md:w-1/2 md:pl-16 md:hidden">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Initial Contact</h3>
                  <p className="text-dark/70 leading-relaxed">
                    Reach out to explore the partnership. We'll discuss your community's needs and how our program can benefit your members.
                  </p>
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex flex-col md:flex-row items-start mb-16 md:mb-24 relative">
              <div className="md:w-1/2 pr-0 md:pr-16 text-right hidden md:block">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Partnership Discussion</h3>
                  <p className="text-dark/70 leading-relaxed">
                    We'll walk you through the opportunity, answer questions, and customize an agreement that aligns with your goals.
                  </p>
                </div>
              </div>

              <div className="w-16 h-16 md:absolute md:left-1/2 md:-ml-8 bg-white rounded-full flex items-center justify-center shadow-md mb-4 md:mb-0 border-4 border-gold/20 fadeIn">
                <div className="w-10 h-10 rounded-full bg-gold/10 flex items-center justify-center">
                  <span className="text-gold font-medium">2</span>
                </div>
              </div>

              <div className="md:w-1/2 md:pl-16 md:hidden">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Partnership Discussion</h3>
                  <p className="text-dark/70 leading-relaxed">
                    We'll walk you through the opportunity, answer questions, and customize an agreement that aligns with your goals.
                  </p>
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex flex-col md:flex-row items-start mb-16 md:mb-24 relative">
              <div className="md:w-1/2 pr-0 md:pr-16 text-right hidden md:block">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Agreement Finalization</h3>
                  <p className="text-dark/70 leading-relaxed">
                    Once you're ready, we'll sign and finalize the partnership, setting the groundwork for your members' luxury stays.
                  </p>
                </div>
              </div>

              <div className="w-16 h-16 md:absolute md:left-1/2 md:-ml-8 bg-white rounded-full flex items-center justify-center shadow-md mb-4 md:mb-0 border-4 border-gold/20 fadeIn">
                <div className="w-10 h-10 rounded-full bg-gold/10 flex items-center justify-center">
                  <span className="text-gold font-medium">3</span>
                </div>
              </div>

              <div className="md:w-1/2 md:pl-16 md:hidden">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Agreement Finalization</h3>
                  <p className="text-dark/70 leading-relaxed">
                    Once you're ready, we'll sign and finalize the partnership, setting the groundwork for your members' luxury stays.
                  </p>
                </div>
              </div>
            </div>

            {/* Step 4 */}
            <div className="flex flex-col md:flex-row items-start relative">
              <div className="md:w-1/2 pr-0 md:pr-16 text-right hidden md:block">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Member Bookings</h3>
                  <p className="text-dark/70 leading-relaxed">
                    Your members select their preferred dates within the 90-day period, enjoying the property during their chosen timeframe while sharing the overall booking with fellow members.
                  </p>
                </div>
              </div>

              <div className="w-16 h-16 md:absolute md:left-1/2 md:-ml-8 bg-white rounded-full flex items-center justify-center shadow-md mb-4 md:mb-0 border-4 border-gold/20 fadeIn">
                <div className="w-10 h-10 rounded-full bg-gold/10 flex items-center justify-center">
                  <span className="text-gold font-medium">4</span>
                </div>
              </div>

              <div className="md:w-1/2 md:pl-16 md:hidden">
                <div className="fadeIn">
                  <h3 className="text-2xl font-light mb-4 text-dark">Member Bookings</h3>
                  <p className="text-dark/70 leading-relaxed">
                    Your members select their preferred dates within the 90-day period, enjoying the property during their chosen timeframe while sharing the overall booking with fellow members.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why Partner Section */}
      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">
              Why Partner with Us?
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12 max-w-6xl mx-auto">
            {/* Feature 1 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Hassle-Free Coordination</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Leave the details to us. We manage everything from booking logistics to trip planning, allowing you to offer a premium service to your members without any extra effort on your part.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Earn Additional Revenue</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Benefit from a new revenue stream by partnering with us, as we share commissions on every booking. It's a win-win for both your club and your members.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Exclusive Access to High-End Homes</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Provide your members with access to luxury vacation homes that are now off the market due to new regulations. These sought-after properties are available exclusively through this partnership.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="bg-gray-50 p-8 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Tailored Stays for Your Members</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                Each stay is personalized to meet the needs and preferences of your members. Whether it's a lakeside retreat or a cozy mountain getaway, we ensure a bespoke experience every time.
              </p>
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

          <div className="max-w-4xl mx-auto bg-white p-8 md:p-12 shadow-lg fadeIn">
            <div className="mb-8">
              <h3 className="text-xl font-medium mb-4">How does the 90-day rental system work?</h3>
              <p className="text-dark/80 leading-relaxed">
                The 90-day booking works similarly to a timeshare. Your collective reserves a luxury vacation home for a 90-day period, and each participating member gets their designated portion of that time. For example, one member might enjoy the home for a week, while others use it for different weeks within the 90 days. This allows members to benefit from a high-end property without needing to rent the entire period, sharing the booking but not the home at the same time.
              </p>
            </div>

            <div className="mb-8">
              <h3 className="text-xl font-medium mb-4">What types of groups can become partners?</h3>
              <p className="text-dark/80 leading-relaxed">
                We partner with private clubs, professional associations, corporate employee programs, alumni groups, and other community collectives that would benefit from offering exclusive vacation experiences to their members.
              </p>
            </div>

            <div className="mb-8">
              <h3 className="text-xl font-medium mb-4">What is included in the partnership?</h3>
              <p className="text-dark/80 leading-relaxed">
                Our partnership includes access to our portfolio of luxury properties, a dedicated booking system for your members, concierge services for each stay, property management and maintenance, and optional additional services like private chefs, transportation, and experience planning.
              </p>
            </div>

            <div className="mb-8">
              <h3 className="text-xl font-medium mb-4">How are costs structured?</h3>
              <p className="text-dark/80 leading-relaxed">
                The 90-day booking cost is divided among participating members based on their length of stay. Your organization can choose to subsidize portions of the cost or allow members to pay directly. We offer flexible payment structures to accommodate various organizational needs.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-medium mb-4">What makes this different from a standard timeshare?</h3>
              <p className="text-dark/80 leading-relaxed">
                Unlike traditional timeshares, our program requires no long-term commitment or property ownership. It's simply a way to coordinate shared use of a luxury property for a 90-day period, complying with BC regulations while offering maximum flexibility and minimal administrative burden.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section id="contact" className="relative py-24 min-h-[70vh]">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury vacation home in Kelowna"
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl md:text-5xl font-light mb-6 text-white reveal-text">
              Let's Start a Conversation
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-white/90 text-lg mb-8 fadeIn">
              Interested in learning more about our collective rental partnership? Contact us today to schedule a consultation with our partnership team.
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
                  <label htmlFor="organization" className="block text-white/80 text-sm mb-2">Organization</label>
                  <input
                    type="text"
                    id="organization"
                    name="organization"
                    className="w-full border border-white/20 bg-transparent p-3 text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.organization}
                    onChange={(e) => setFormData({ ...formData, organization: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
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
                <div>
                  <label htmlFor="phone" className="block text-white/80 text-sm mb-2">Phone</label>
                  <input
                    type="tel"
                    id="phone"
                    name="phone"
                    className="w-full border border-white/20 bg-transparent p-3 text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="mb-6">
                <label htmlFor="message" className="block text-white/80 text-sm mb-2">How can we help?</label>
                <textarea
                  id="message"
                  name="message"
                  rows={4}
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
                  {formStatus === 'submitting' ? 'SENDING...' : 'SUBMIT INQUIRY'}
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
      `}</style>
    </Layout>
  );
}
