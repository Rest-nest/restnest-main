import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import Breadcrumbs from '../components/Breadcrumbs';
import StructuredData, { getFAQSchema } from '../components/StructuredData';
import { usePageSEO } from '../hooks/useSEO';
import type { ReactElement } from 'react';

interface FAQItem {
  question: string;
  answer: string | ReactElement;
  category: string;
}

export default function FAQ() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/faq');

  const [activeCategory, setActiveCategory] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [openItems, setOpenItems] = useState<number[]>([]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const toggleItem = (index: number) => {
    setOpenItems(prev =>
      prev.includes(index)
        ? prev.filter(i => i !== index)
        : [...prev, index]
    );
  };

  const faqs: FAQItem[] = [
    // Bookings
    {
      question: "How far in advance should I book a property?",
      answer: "We recommend booking our luxury properties at least 3-6 months in advance, especially for peak seasons (summer and winter holidays). Our most sought-after properties are often booked 6-12 months ahead. However, we occasionally have last-minute availability due to cancellations, so it's always worth checking with our concierge team.",
      category: "bookings"
    },
    {
      question: "What is the minimum stay requirement?",
      answer: "Our minimum stay requirements vary by property and season. Most properties require a 3-night minimum stay, while some of our premium properties require a 5-night minimum. During peak seasons and holidays, minimum stays may extend to 7-14 nights. For specific information about a property, please check the listing details or contact our concierge team.",
      category: "bookings"
    },
    {
      question: "Can I make special requests for my stay?",
      answer: "Absolutely! Our concierge team specializes in customizing your stay to meet your preferences. From stocking the refrigerator with your favorite foods to arranging specific room configurations, we're happy to accommodate special requests whenever possible. Please let us know your preferences at the time of booking or at least 2 weeks before your arrival for the best experience.",
      category: "bookings"
    },
    {
      question: "What happens if I need to cancel my booking?",
      answer: (
        <div>
          <p>Our cancellation policy varies by property and booking period. Generally, cancellations made 60+ days before arrival receive a full refund minus a small administration fee. Cancellations 30-60 days prior to arrival typically receive a 50% refund. Cancellations made less than 30 days before arrival are usually non-refundable.</p>
          <p className="mt-4">We strongly recommend purchasing travel insurance to protect against unforeseen circumstances. For complete details, please refer to the cancellation policy provided with your booking confirmation or contact our team.</p>
        </div>
      ),
      category: "bookings"
    },
    {
      question: "How do I check in and access the property?",
      answer: (
        <div>
          <p>We provide a seamless check-in experience tailored to each property. Most of our luxury homes feature smart lock technology with personalized codes for your stay. You'll receive detailed check-in instructions, property access information, and directions via email 7 days before your arrival.</p>
          <p className="mt-4">For our premium properties, we offer in-person welcome services where our concierge will greet you at the property, provide a tour, and explain all amenities. This service can be arranged at the time of booking.</p>
        </div>
      ),
      category: "bookings"
    },
    // Properties
    {
      question: "Are the properties professionally cleaned between stays?",
      answer: "Yes, all RestNest properties undergo extensive professional cleaning between each guest stay. Our premium cleaning protocol includes sanitization of high-touch surfaces, fresh luxury linens, and meticulous attention to detail. We maintain the highest standards of cleanliness to ensure your comfort and safety.",
      category: "properties"
    },
    {
      question: "What amenities are included in the properties?",
      answer: (
        <div>
          <p>All RestNest properties feature premium amenities as standard, including:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>High-speed WiFi and smart home technology</li>
            <li>Luxury linens, towels, and premium toiletries</li>
            <li>Fully equipped gourmet kitchens</li>
            <li>Entertainment systems with streaming services</li>
            <li>Complimentary coffee, tea, and welcome package</li>
            <li>Laundry facilities with eco-friendly detergents</li>
          </ul>
          <p>Many properties offer additional luxury amenities such as private pools, hot tubs, home theaters, wine cellars, fireplaces, and outdoor living spaces. Specific amenities for each property are detailed on the individual property listings.</p>
        </div>
      ),
      category: "properties"
    },
    {
      question: "Are pets allowed in the properties?",
      answer: (
        <div>
          <p>Pet policies vary by property. Some of our properties are pet-friendly and welcome your furry companions, while others do not allow pets due to owner preferences or potential allergy concerns for future guests. Pet-friendly properties typically require an additional pet fee and deposit.</p>
          <p className="mt-4">Each property listing clearly indicates whether pets are allowed. If you're traveling with pets, please inform us at the time of booking so we can find the perfect pet-friendly property for your stay.</p>
        </div>
      ),
      category: "properties"
    },
    {
      question: "Is there parking available at the properties?",
      answer: (
        <div>
          <p>Most of our properties offer private parking facilities, whether in the form of a garage, driveway, or designated parking spaces. In urban locations like downtown Vancouver, some properties may include secured underground parking. The number of available parking spaces is listed in each property description.</p>
          <p className="mt-4">For properties with limited parking, or if you have special parking requirements (such as for oversized vehicles or multiple cars), please contact our concierge team prior to booking, and we can provide specific information about parking options.</p>
        </div>
      ),
      category: "properties"
    },
    {
      question: "What is the maximum occupancy for properties?",
      answer: (
        <div>
          <p>Maximum occupancy varies by property and is strictly enforced to ensure both guest comfort and compliance with local regulations. Our properties range from intimate retreats for 2 guests to grand estates that can accommodate up to 16+ guests.</p>
          <p className="mt-4">Each property listing clearly states the maximum occupancy, along with detailed information about bedroom configurations and sleeping arrangements. For special circumstances or larger groups, please contact our concierge team to discuss options or to find multiple properties in close proximity.</p>
        </div>
      ),
      category: "properties"
    },
    // Payments
    {
      question: "What payment methods do you accept?",
      answer: (
        <div>
          <p>We accept all major credit cards (Visa, MasterCard, American Express), as well as direct bank transfers. For certain properties, we also accept digital payments through Apple Pay, Google Pay, and PayPal. For international guests, we can process payments in multiple currencies.</p>
          <p className="mt-4">For bookings made far in advance or for extended stays, we offer flexible payment schedules. Custom payment arrangements can be discussed with our finance team.</p>
        </div>
      ),
      category: "payments"
    },
    {
      question: "Is a security deposit required?",
      answer: (
        <div>
          <p>Yes, a security deposit is required for all bookings to protect the property and its contents. The deposit amount varies depending on the property value and amenities, typically ranging from $1,000 to $5,000. The security deposit is fully refundable within 7-10 business days after check-out, provided there are no damages or additional charges.</p>
          <p className="mt-4">Rather than an upfront payment, we can place a hold on your credit card for the security deposit amount. The hold is released after a satisfactory post-stay inspection.</p>
        </div>
      ),
      category: "payments"
    },
    {
      question: "When is full payment due for my booking?",
      answer: (
        <div>
          <p>Our standard payment schedule requires a 25% deposit at the time of booking to secure your reservation. The remaining balance is due 60 days prior to your arrival date. For bookings made within 60 days of arrival, full payment is required at the time of booking.</p>
          <p className="mt-4">For long-term stays (28+ nights) or high-value bookings, we can arrange a custom payment schedule. Please contact our team to discuss flexible payment options if needed.</p>
        </div>
      ),
      category: "payments"
    },
    {
      question: "Are there any additional fees?",
      answer: (
        <div>
          <p>All mandatory fees are clearly displayed during the booking process. These typically include:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>Cleaning fee: Varies by property size</li>
            <li>Taxes: Provincial and municipal taxes as required by law</li>
            <li>Service fee: Covers property management and guest services</li>
          </ul>
          <p>Optional services that incur additional fees include:</p>
          <ul className="list-disc ml-6 mt-2">
            <li>Mid-stay cleaning services</li>
            <li>Concierge services for special arrangements</li>
            <li>Pet fees (for pet-friendly properties)</li>
            <li>Additional amenity usage fees (may apply for certain premium features)</li>
            <li>Extra housekeeping or maintenance requests</li>
          </ul>
        </div>
      ),
      category: "payments"
    },
    // Services
    {
      question: "What concierge services do you offer?",
      answer: (
        <div>
          <p>Our concierge services are designed to enhance your luxury experience and can include:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>Private chef services and in-home dining experiences</li>
            <li>Pre-arrival grocery and beverage stocking</li>
            <li>Transportation arrangements (private drivers, helicopter transfers)</li>
            <li>Activity and excursion planning (guided tours, yacht charters, skiing)</li>
            <li>Wellness services (in-home massage, yoga instruction, personal training)</li>
            <li>Special occasion planning (birthdays, anniversaries, proposals)</li>
            <li>Childcare and family services</li>
            <li>Equipment rentals (ski gear, mountain bikes, water sports)</li>
          </ul>
          <p>Our dedicated concierge team is available to assist with any request, no matter how unique. Contact us before or during your stay to arrange these services.</p>
        </div>
      ),
      category: "services"
    },
    {
      question: "Can you arrange private transportation?",
      answer: (
        <div>
          <p>Yes, we offer comprehensive transportation services including:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>Airport transfers in luxury vehicles</li>
            <li>Private chauffeur services throughout your stay</li>
            <li>Helicopter transfers to remote locations</li>
            <li>Luxury car rentals delivered to your property</li>
            <li>Water taxi and boat services for waterfront properties</li>
          </ul>
          <p>Transportation can be arranged prior to your arrival or during your stay through our concierge team. We recommend booking transportation services at least 72 hours in advance, especially during peak seasons.</p>
        </div>
      ),
      category: "services"
    },
    {
      question: "Do you offer private chef and catering services?",
      answer: (
        <div>
          <p>Yes, we partner with British Columbia's finest chefs and catering companies to provide exceptional dining experiences in the comfort of your vacation home. Our culinary services include:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>Private chef services for individual meals or your entire stay</li>
            <li>Custom menu planning based on dietary preferences and restrictions</li>
            <li>Wine pairing and sommelier services</li>
            <li>Special event catering for celebrations and gatherings</li>
            <li>Cooking classes and culinary experiences</li>
            <li>Meal preparation and delivery services</li>
          </ul>
          <p>All culinary services should be booked in advance, with at least 2 weeks' notice recommended for the best experience and availability.</p>
        </div>
      ),
      category: "services"
    },
    {
      question: "What activities and experiences can you arrange?",
      answer: (
        <div>
          <p>British Columbia offers exceptional experiences year-round, and our concierge team can arrange a wide variety of activities, including:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>Outdoor adventures: Skiing (including heli-skiing), snowboarding, hiking, mountain biking, fishing, kayaking, whale watching</li>
            <li>Water activities: Yacht charters, sailing, paddleboarding, private beach experiences</li>
            <li>Cultural experiences: Gallery tours, indigenous cultural experiences, culinary tours</li>
            <li>Wellness: Spa services, yoga sessions, meditation retreats, fitness instruction</li>
            <li>Exclusive access: Private vineyard tours, helicopter excursions, behind-the-scenes experiences</li>
          </ul>
          <p>Our local expertise allows us to recommend and arrange the perfect activities based on your interests, the season, and the location of your property. We work with trusted partners to ensure exceptional experiences.</p>
        </div>
      ),
      category: "services"
    },
    // Policies
    {
      question: "What is your cancellation policy?",
      answer: (
        <div>
          <p>Our standard cancellation policy is:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>60+ days before arrival: Full refund minus a 5% administration fee</li>
            <li>30-60 days before arrival: 50% refund</li>
            <li>Less than 30 days before arrival: Non-refundable</li>
          </ul>
          <p>During peak seasons and holidays, some properties may have more restrictive cancellation policies. Additionally, certain properties may have their own specific policies. The exact cancellation policy applicable to your booking will be clearly communicated during the booking process.</p>
          <p className="mt-4">We strongly recommend purchasing travel insurance to protect against unforeseen circumstances that might affect your travel plans. We offer premium travel insurance options that can be added to your booking.</p>
        </div>
      ),
      category: "policies"
    },
    {
      question: "What happens if there's a problem during my stay?",
      answer: (
        <div>
          <p>We pride ourselves on responsive service and rapid problem resolution. Our guest support team is available 24/7 to address any issues that may arise during your stay.</p>
          <p className="mt-4">For maintenance issues, technical problems, or any concerns about the property, you can contact us through:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>The RestNest mobile app (fastest response)</li>
            <li>Our 24/7 emergency phone line: 778-858-4942</li>
            <li>Email: support@restnest.ca (for non-urgent matters)</li>
          </ul>
          <p>We guarantee a response within 15 minutes for urgent issues and have local property managers who can quickly attend to any in-person needs. Our goal is to resolve any problems promptly to ensure your stay remains exceptional.</p>
        </div>
      ),
      category: "policies"
    },
    {
      question: "Are there any noise or event restrictions?",
      answer: (
        <div>
          <p>Most of our properties have noise restrictions and event policies to ensure both your comfort and respect for the surrounding community. General guidelines include:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>Quiet hours typically from 10 PM to 8 AM</li>
            <li>No unauthorized parties or events</li>
            <li>Maximum occupancy strictly enforced</li>
          </ul>
          <p>If you're interested in hosting an event at a property, please discuss your plans with our team before booking. We have several properties that are suitable for small gatherings and events with prior approval and potentially an additional event fee.</p>
          <p className="mt-4">We have relationships with local event planners who can help organize authorized events while ensuring compliance with property rules and local regulations.</p>
        </div>
      ),
      category: "policies"
    },
    {
      question: "Do you offer travel insurance options?",
      answer: (
        <div>
          <p>Yes, we offer premium travel insurance options specifically designed for luxury vacation rentals. Our insurance packages can include:</p>
          <ul className="list-disc ml-6 mt-2 mb-4">
            <li>Trip cancellation and interruption coverage</li>
            <li>Emergency medical coverage</li>
            <li>Baggage protection</li>
            <li>Travel delay compensation</li>
            <li>"Cancel for Any Reason" options (with certain plans)</li>
          </ul>
          <p>Insurance can be added during the booking process, and our team can provide detailed information about coverage options and costs. We strongly recommend purchasing travel insurance, especially for high-value bookings and trips during peak seasons when refunds may be limited.</p>
          <p className="mt-4">For more information about our travel insurance offerings, please visit our <Link to="/travel-insurance" className="text-gold hover:underline">Travel Insurance</Link> page.</p>
        </div>
      ),
      category: "policies"
    },
    {
      question: "What are check-in and check-out times?",
      answer: (
        <div>
          <p>Our standard check-in time is 4:00 PM, and check-out time is 11:00 AM. These times allow our professional cleaning teams to thoroughly prepare the property for each guest.</p>
          <p className="mt-4">Early check-in and late check-out may be available upon request, subject to availability and an additional fee. Please let us know at least 48 hours in advance if you would like to request adjusted check-in or check-out times.</p>
          <p className="mt-4">For guests with early arrivals or late departures, we can arrange luggage storage and suggest local activities or dining options to bridge any gap between your travel schedule and property access times.</p>
        </div>
      ),
      category: "policies"
    }
  ];

  const filteredFAQs = faqs.filter(faq => {
    const matchesCategory = activeCategory === 'all' || faq.category === activeCategory;
    const matchesSearch = !searchTerm ||
      faq.question.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (typeof faq.answer === 'string' && faq.answer.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  const categories = [
    { id: 'all', label: 'All Questions' },
    { id: 'bookings', label: 'Bookings' },
    { id: 'properties', label: 'Properties' },
    { id: 'payments', label: 'Payments' },
    { id: 'services', label: 'Services' },
    { id: 'policies', label: 'Policies' }
  ];

  const title = "Frequently Asked Questions | RestNest Luxury Properties";
  const description = "Frequently asked questions about RestNest luxury rentals. Find answers about bookings, amenities, check-in procedures, and our concierge services.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/faq"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* FAQ Structured Data - only include text-based answers for schema */}
      <StructuredData
        data={getFAQSchema(
          faqs
            .filter(faq => typeof faq.answer === 'string')
            .map(faq => ({
              question: faq.question,
              answer: faq.answer as string
            }))
        )}
      />

      {/* Breadcrumbs */}
      <div className="bg-white border-b border-gray-100">
        <div className="container mx-auto px-4 md:px-8 py-3">
          <Breadcrumbs
            items={[
              { label: 'Home', href: '/' },
              { label: 'FAQ' },
            ]}
          />
        </div>
      </div>

      {/* Hero Section */}
      <section className="relative min-h-[50vh] flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <img
            src="https://images.unsplash.com/photo-1611892440504-42a792e24d32?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury vacation rental in British Columbia"
            className="w-full h-full object-cover"
            loading="eager"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative text-center">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
            Frequently Asked <span className="text-gold">Questions</span>
          </h1>

          <div className="h-px w-16 bg-gold mx-auto my-8"></div>

          <p className="text-white/90 text-lg md:text-xl mb-8 fadeIn max-w-2xl mx-auto leading-relaxed">
            Find answers to the most common questions about our luxury properties and services
          </p>
        </div>
      </section>

      {/* Search & Categories Section */}
      <section className="py-12 md:py-16 bg-white border-b border-gray-100">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            {/* Search */}
            <div className="mb-12 fadeIn">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search for answers..."
                  className="w-full border border-dark/20 p-4 pr-12 focus:outline-none focus:border-gold transition-colors"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-dark/60 absolute right-4 top-1/2 -translate-y-1/2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                </svg>
              </div>
            </div>

            {/* Categories */}
            <div className="flex flex-wrap justify-center gap-3 md:gap-6 mb-8 fadeIn">
              {categories.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-6 py-3 border-2 transition-colors duration-300 ${
                    activeCategory === cat.id
                      ? 'border-gold bg-gold text-white'
                      : 'border-dark/20 text-dark hover:border-gold hover:text-gold'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Content Section */}
      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <div className="space-y-4">
              {filteredFAQs.map((faq, index) => (
                <div key={index} className="faq-item bg-white p-6 md:p-8 shadow-sm">
                  <div
                    className="faq-question flex justify-between items-center cursor-pointer"
                    onClick={() => toggleItem(index)}
                  >
                    <h3 className="text-xl font-light text-dark pr-8">{faq.question}</h3>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth="1.5"
                      stroke="currentColor"
                      className={`w-6 h-6 text-gold transition-transform duration-300 flex-shrink-0 ${openItems.includes(index) ? 'rotate-180' : ''}`}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                    </svg>
                  </div>
                  <div className={`faq-answer text-dark/80 leading-relaxed overflow-hidden transition-all duration-300 ${openItems.includes(index) ? 'mt-4' : 'max-h-0'}`}>
                    {typeof faq.answer === 'string' ? <p>{faq.answer}</p> : faq.answer}
                  </div>
                </div>
              ))}
            </div>

            {/* Contact Section */}
            <div className="text-center mt-16 fadeIn">
              <h2 className="text-2xl md:text-3xl font-light mb-6 text-dark">Still have questions?</h2>
              <p className="text-dark/80 mb-8 max-w-2xl mx-auto">
                Our concierge team is ready to assist with any additional questions or unique requests. Contact us for personalized assistance with your luxury vacation needs.
              </p>
              <div className="flex flex-col sm:flex-row justify-center gap-4">
                <a href="tel:+17788584942" className="px-8 py-4 bg-gold text-white hover:bg-opacity-90 transition-all duration-300">
                  CALL US
                </a>
                <Link to="/contact" className="px-8 py-4 border-2 border-dark/40 text-dark hover:border-gold hover:text-gold transition-colors duration-300">
                  CONTACT FORM
                </Link>
              </div>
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
