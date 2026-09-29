import { useSearchParams, Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { useState, useEffect } from 'react';
import { getPropertyBySlug } from '../lib/queries';
import { getLocationDetails } from '../lib/supabase';
import { getCardImageUrl } from '../lib/imageUtils';
import type { Property } from '../lib/queries';
import { trackSchedule } from '../utils/metaPixel';

const BookingConfirmation = () => {
  const [searchParams] = useSearchParams();
  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [tracked, setTracked] = useState(false);

  const propertySlug = searchParams.get('property');
  const propertyName = searchParams.get('propertyName') || 'the property';

  useEffect(() => {
    const fetchProperty = async () => {
      if (propertySlug) {
        try {
          const propertyData = await getPropertyBySlug(propertySlug);
          setProperty(propertyData);
        } catch (error) {
          console.error('Error fetching property:', error);
        } finally {
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    };

    fetchProperty();
  }, [propertySlug]);

  // Track booking confirmation event once when property loads
  useEffect(() => {
    if (property && !tracked && propertySlug) {
      trackSchedule({
        content_name: property.title,
        content_category: 'booking_confirmation',
        content_ids: [property.id],
      });
      setTracked(true);
      console.log('[Meta Pixel] Booking confirmation tracked for:', property.title);
    }
  }, [property, tracked, propertySlug]);

  const imageUrl = property?.property_images && property.property_images.length > 0
    ? getCardImageUrl(property.property_images.sort((a: any, b: any) => a.order_index - b.order_index)[0].image_url)
    : property?.featured_image_url
      ? getCardImageUrl(property.featured_image_url)
      : 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c';

  return (
    <Layout
      title="Booking Request Received | RestNest Luxury Rentals"
      description="Your booking request has been received. We will send you a confirmation email with payment details shortly."
    >
      <Header transparent={false} />

      <div className="min-h-[70vh]">
        {/* Hero Section */}
        <div className="bg-gradient-to-br from-green-50 via-green-50/30 to-white py-16 md:py-24">
          <div className="container mx-auto px-4 text-center">
            {/* Success Icon */}
            <div className="w-24 h-24 mx-auto mb-8 bg-white rounded-full flex items-center justify-center shadow-lg">
              <svg
                className="w-12 h-12 text-green-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.5}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>

            <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-4 text-dark animate-fadeIn">
              Request Received!
            </h1>

            <p className="text-lg md:text-xl text-dark/70 leading-relaxed max-w-2xl mx-auto mb-6">
              Thank you for your interest in <span className="font-semibold text-gold">{propertyName}</span>.
            </p>

            <p className="text-base text-dark/60 max-w-xl mx-auto">
              Our concierge team will review your request and contact you within 24 hours to confirm availability and finalize details.
            </p>
          </div>
        </div>

        {/* Property Details Section */}
        {property && !loading && (
          <div className="container mx-auto px-4 py-12 md:py-16">
            <div className="max-w-4xl mx-auto">
              <div className="flex flex-col lg:flex-row gap-8 items-center">
                {/* Property Image */}
                <div className="lg:w-2/5">
                  <img
                    src={imageUrl}
                    alt={property.title}
                    className="w-full h-64 object-cover rounded-2xl shadow-xl"
                  />
                </div>

                {/* Property Info */}
                <div className="lg:w-3/5 lg:pl-8">
                  <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark">{property.title}</h2>

                  <div className="flex items-center gap-2 text-dark/70 mb-8">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="w-5 h-5 text-gold"
                    >
                      <path
                        fillRule="evenodd"
                        d="M11.54 22.351l.07.04.028.016a.76.76 0 00.723 0l.028-.015.071-.041a16.975 16.975 0 001.144-.742 19.58 19.58 0 002.683-2.282c1.944-1.99 3.963-4.98 3.963-8.827a8.25 8.25 0 00-16.5 0c0 3.846 2.02 6.837 3.963 8.827a19.58 19.58 0 002.682 2.282 16.975 16.975 0 001.145.742zM12 13.5a3 3 0 100-6 3 3 0 000 6z"
                        clipRule="evenodd"
                      />
                    </svg>
                    {getLocationDetails(property.location).name}
                  </div>

                  {/* Property Details Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-10">
                    <div className="text-center">
                      <div className="w-12 h-12 mx-auto mb-2 bg-gold/10 rounded-full flex items-center justify-center">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008z" />
                        </svg>
                      </div>
                      <div className="text-sm text-dark/60 uppercase tracking-wide mb-1">Bedrooms</div>
                      <div className="text-2xl font-semibold text-dark">{property.bedrooms}</div>
                    </div>

                    <div className="text-center">
                      <div className="w-12 h-12 mx-auto mb-2 bg-gold/10 rounded-full flex items-center justify-center">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                        </svg>
                      </div>
                      <div className="text-sm text-dark/60 uppercase tracking-wide mb-1">Guests</div>
                      <div className="text-2xl font-semibold text-dark">{property.max_guests}</div>
                    </div>

                    <div className="text-center">
                      <div className="w-12 h-12 mx-auto mb-2 bg-gold/10 rounded-full flex items-center justify-center">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008H3.75V6.75zm0 3h.007v.008H3.75V9.75zm0 3h.007v.008H3.75v-.008zm0 3h.007v.008H3.75v-.008z" />
                        </svg>
                      </div>
                      <div className="text-sm text-dark/60 uppercase tracking-wide mb-1">Bathrooms</div>
                      <div className="text-2xl font-semibold text-dark">{property.bathrooms}</div>
                    </div>

                    <div className="text-center">
                      <div className="w-12 h-12 mx-auto mb-2 bg-gold/10 rounded-full flex items-center justify-center">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.252 10.726-3.252 0 00-1.414 1.414L2 17m0 0l2.588-2.59c.23-.26.336-.397.556-.397H4.5v-.25c0-.414.336-.75.75-.75h2.5c.414 0 .75.336.75.75v5.25c0 .414-.336.75-.75.75-.75h-2.5c-.414 0-.75.336-.75-.75v-5.25z" clipRule="evenodd" />
                        </svg>
                      </div>
                      <div className="text-sm text-dark/60 uppercase tracking-wide mb-1">Starting from</div>
                      <div className="text-2xl font-semibold text-gold">${property.price_per_night?.toLocaleString()}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* What's Next Section */}
        {/* <div className="bg-gold/5 py-12 md:py-16">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto">
              <h3 className="text-2xl md:text-3xl font-light mb-8 text-center text-dark">What's Next?</h3>

              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-white p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-start gap-4 mb-3">
                    <div className="flex-shrink-0 w-10 h-10 bg-gold/20 text-gold flex items-center justify-center text-lg font-bold rounded-full">1</div>
                    <h4 className="text-lg font-medium text-dark">Review</h4>
                  </div>
                  <p className="text-dark/70 leading-relaxed">Our concierge team will review your request and contact you within 24 hours</p>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-start gap-4 mb-3">
                    <div className="flex-shrink-0 w-10 h-10 bg-gold/20 text-gold flex items-center justify-center text-lg font-bold rounded-full">2</div>
                    <h4 className="text-lg font-medium text-dark">Confirm</h4>
                  </div>
                  <p className="text-dark/70 leading-relaxed">We'll confirm availability and discuss any special requests you may have</p>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-start gap-4 mb-3">
                    <div className="flex-shrink-0 w-10 h-10 bg-gold/20 text-gold flex items-center justify-center text-lg font-bold rounded-full">3</div>
                    <h4 className="text-lg font-medium text-dark">Email Confirmation</h4>
                  </div>
                  <p className="text-dark/70 leading-relaxed">You'll receive a confirmation email with your booking reference number</p>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-start gap-4 mb-3">
                    <div className="flex-shrink-0 w-10 h-10 bg-gold/20 text-gold flex items-center justify-center text-lg font-bold rounded-full">4</div>
                    <h4 className="text-lg font-medium text-dark">Check-in Details</h4>
                  </div>
                  <p className="text-dark/70 leading-relaxed">Check-in instructions will be sent 24 hours before your arrival</p>
                </div>
              </div>
            </div>
          </div>
        </div> */}

        {/* CTA Section */}
        <div className="py-12 md:py-16">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto text-center">
              <h3 className="text-2xl font-light mb-8 text-dark">Ready to Explore More?</h3>

              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Link
                  to="/properties"
                  className="inline-flex items-center justify-center gap-2 px-10 py-4 bg-gold text-white hover:bg-gold/90 transition-all duration-300 font-medium uppercase tracking-wide shadow-lg hover:shadow-xl text-lg"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75zm0 3h.007v.008H3.75V9.75zm0 3h.007v.008H3.75v-.008zm0 3h.007v.008H3.75v-.008z" />
                  </svg>
                  Browse All Properties
                </Link>
                <Link
                  to="/contact"
                  className="inline-flex items-center justify-center gap-2 px-10 py-4 border-2 border-gold text-gold hover:bg-gold hover:text-white transition-all duration-300 font-medium uppercase tracking-wide text-lg"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375m-13.5 3.01c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.184-4.183a1.14 1.14 0 01.778-.332 48.294 48.294 0 005.83-.498c1.585-.233 2.708-1.626 2.708-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
                  </svg>
                  Contact Our Team
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Contact Info Footer */}
        <div className="bg-dark py-12">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto text-center">
              <p className="text-white/80 mb-6 text-lg">Need assistance? We're here to help.</p>
              <div className="flex flex-wrap items-center justify-center gap-6 text-white">
                <a
                  href="mailto:info@restnest.ca"
                  className="inline-flex items-center gap-2 text-gold hover:text-gold/80 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  info@restnest.ca
                </a>
                <span className="text-white/30">|</span>
                <a
                  href="tel:7788584942"
                  className="inline-flex items-center gap-2 text-gold hover:text-gold/80 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.25 6.75c0 8.284 6.716 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                  </svg>
                  778-858-4942
                </a>
              </div>
              <p className="text-white/50 text-sm mt-4">Available 7 days a week, 9 AM - 9 PM PST</p>
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </Layout>
  );
};

export default BookingConfirmation;
