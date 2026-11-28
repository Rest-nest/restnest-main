import { useEffect, useState, useMemo, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import PropertyGallery from '../components/PropertyGallery';
import Breadcrumbs from '../components/Breadcrumbs';
import StructuredData, { getPropertySchema } from '../components/StructuredData';
import { getPropertyBySlug, getFeaturedProperties, type Property } from '../lib/queries';
import { supabase, getLocationDetails } from '../lib/supabase';
import { getCardImageUrl } from '../lib/imageUtils';
import { useEntitySEO } from '../hooks/useSEO';
import HostawayCalendar from '../components/HostawayCalendar';
import HostawayBookingForm from '../components/HostawayBookingForm';
import { sendInquirySMS, extractFirstName } from '../services/smsService';
import { sendInquiryEmail } from '../services/emailService';
import { trackViewContent, trackLead, generateEventId, trackContact } from '../utils/metaPixel';

export default function PropertyPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [property, setProperty] = useState<Property | null>(null);
  const [relatedProperties, setRelatedProperties] = useState<Property[]>([]);
  const [_loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'bedrooms' | 'pricing'>('overview');
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkInDate, setCheckInDate] = useState<Date | null>(null);
  const [checkOutDate, setCheckOutDate] = useState<Date | null>(null);
  const [bookingStep, setBookingStep] = useState(1);
  const [mobileBookingOpen, setMobileBookingOpen] = useState(false);

  // Hostaway booking state
  const [hostawayCheckIn, setHostawayCheckIn] = useState<Date | null>(null);
  const [hostawayCheckOut, setHostawayCheckOut] = useState<Date | null>(null);
  const [hostawayPricePerNight, setHostawayPricePerNight] = useState<number>(0);
  const [calendarRefreshing, setCalendarRefreshing] = useState(false);
  // Counter to force calendar remount when modal reopens
  const [calendarKey, setCalendarKey] = useState(0);

  // Track ViewContent event to prevent duplicate fires
  const trackedPropertyId = useRef<string | null>(null);

  // Compute SEO defaults based on property data
  const seoDefaults = useMemo(() => {
    if (!property) {
      return {
        title: 'Property | RestNest Luxury Rentals',
        description: 'Luxury vacation rental property in British Columbia.',
        image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3',
        keywords: 'luxury rental, vacation rental, British Columbia',
        canonicalUrl: `https://restnest.ca/properties/${slug || ''}`
      };
    }

    const priceType = property.price_type === 'month' ? 'month' : 'night';
    const priceDisplay = property.price_type === 'inquire' ? 'Inquire for pricing' : `$${property.price_per_night?.toLocaleString() || 0}`;
    const locationName = getLocationDetails(property.location).name;

    return {
      title: `${property.title} | RestNest Luxury Rentals`,
      description: `Luxury rental property in ${locationName}. ${property.max_guests} guests, ${property.bedrooms} bedrooms, ${property.bathrooms} bathrooms. ${property.price_type === 'inquire' ? 'Contact us for pricing' : `From ${priceDisplay} per ${priceType}`}.`,
      image: property.featured_image_url || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3',
      keywords: `${property.title}, luxury rental, ${locationName}, vacation rental, ${property.bedrooms} bedroom, British Columbia`,
      canonicalUrl: `https://restnest.ca/properties/${property.slug}`
    };
  }, [property, slug]);

  // Use cached SEO data from Supabase
  const seoSettings = useEntitySEO('property', property?.id);

  useEffect(() => {
    const fetchProperty = async () => {
      try {
        if (!slug) {
          navigate('/properties/404');
          return;
        }

        const propertyData = await getPropertyBySlug(slug);

        if (!propertyData) {
          navigate('/properties/404');
          return;
        }

        setProperty(propertyData);

        // Track property view only once per property
        if (trackedPropertyId.current !== propertyData.id) {
          trackViewContent({
            content_name: propertyData.title,
            content_ids: [propertyData.id],
            content_type: 'hotel',
            content_category: getLocationDetails(propertyData.location).name,
            value: propertyData.price_per_night || 0,
            currency: 'CAD',
          });
          trackedPropertyId.current = propertyData.id;
        }

        // Fetch related properties
        const featured = await getFeaturedProperties(3);
        setRelatedProperties(featured.filter(p => p.id !== propertyData.id));

        setLoading(false);
      } catch (error) {
        console.error('Error fetching property:', error);
        navigate('/properties/404');
      }
    };

    fetchProperty();
  }, [slug, navigate]);

  // Step navigation functions
  const canProceedToNextStep = () => {
    if (bookingStep === 1) {
      return checkInDate && checkOutDate;
    }
    return true;
  };

  const handleNextStep = () => {
    if (canProceedToNextStep() && bookingStep < 2) {
      setBookingStep(bookingStep + 1);
    }
  };

  const handlePrevStep = () => {
    if (bookingStep > 1) {
      setBookingStep(bookingStep - 1);
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);

    const formData = new FormData(e.currentTarget);
    const data = {
      type: 'booking',
      name: formData.get('name') as string,
      email: formData.get('email') as string,
      phone: (formData.get('phone') as string) || null,
      check_in_date: checkInDate ? checkInDate.toISOString().split('T')[0] : '',
      check_out_date: checkOutDate ? checkOutDate.toISOString().split('T')[0] : '',
      guests: parseInt(formData.get('guests') as string),
      property_id: property?.id,
      message: null,
      status: 'inquiry'
    };

    const eventId = generateEventId();

    try {
      const { error } = await supabase.from('inquiries').insert([data]);

      if (error) throw error;

      // Send SMS notification if phone provided
      const phone = data.phone;
      if (phone) {
        const firstName = extractFirstName(data.name);
        await sendInquirySMS({ phone, firstName });
      }

      // Send email notification
      if (property) {
        await sendInquiryEmail({
          name: data.name,
          email: data.email,
          phone: data.phone || undefined,
          checkInDate: data.check_in_date || undefined,
          checkOutDate: data.check_out_date || undefined,
          guests: data.guests,
          propertyTitle: property.title,
          message: undefined,
          type: 'Booking Inquiry'
        });
      }

      // Track lead event
      if (property) {
        trackLead({
          content_name: property.title,
          content_category: 'guest_inquiry',
          value: property.price_per_night || 0,
          currency: 'CAD',
          eventID: eventId,
        });
      }

      // Reset form state
      (e.target as HTMLFormElement).reset();
      setCheckInDate(null);
      setCheckOutDate(null);
      setBookingStep(1);
      setBookingSuccess(true);

      // Open confirmation page in new tab
      if (property) {
        const confirmationUrl = `/booking/confirmation?property=${encodeURIComponent(property.slug)}&propertyName=${encodeURIComponent(property.title)}`;
        window.open(confirmationUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (error) {
      console.error('Error submitting booking:', error);
      alert('We apologize, but there was an issue submitting your booking request. Please try again or contact us directly for assistance.');
    } finally {
      setSubmitting(false);
    }
  };

  // Get property images - memoized to avoid re-sorting on every render
  const propertyImages = useMemo(() => {
    if (!property) return [];
    return property.property_images
      ? property.property_images
        .sort((a: any, b: any) => a.order_index - b.order_index)
        .map((img: any) => img.image_url)
      : property.featured_image_url
        ? [property.featured_image_url]
        : [];
  }, [property?.property_images, property?.featured_image_url]);

  // Get the OG image with proper fallback chain
  const ogImageUrl = useMemo(() => {
    if (!property) return 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3';
    return seoSettings?.og_image_url || property.featured_image_url || propertyImages[0] || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3';
  }, [seoSettings?.og_image_url, property?.featured_image_url, propertyImages]);

  if (!property) {
    return null;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Calculate minimum check-out date (day after check-in)
  const getMinCheckOutDate = () => {
    if (!checkInDate) return today;
    const minDate = new Date(checkInDate);
    minDate.setDate(minDate.getDate() + 1);
    return minDate;
  };

  // Calculate number of nights
  const calculateNights = () => {
    if (!checkInDate || !checkOutDate) return 0;
    const diffTime = checkOutDate.getTime() - checkInDate.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 0;
  };

  const nights = calculateNights();

  return (
    <Layout
      title={seoSettings?.meta_title || seoDefaults.title}
      description={seoSettings?.meta_description || seoDefaults.description}
      ogTitle={seoSettings?.og_title}
      ogDescription={seoSettings?.og_description}
      ogImage={seoSettings?.og_image_url || ogImageUrl}
      keywords={seoSettings?.keywords || seoDefaults.keywords}
      canonicalUrl={seoSettings?.canonical_url || seoDefaults.canonicalUrl}
      noindex={seoSettings?.noindex || property?.hidden}
      nofollow={seoSettings?.nofollow || property?.hidden}
    >
      <Header transparent={false} />

      {/* Property Structured Data (VacationRental Schema) */}
      <StructuredData
        data={getPropertySchema({
          name: property.title,
          description: seoSettings?.meta_description || seoDefaults.description,
          url: `https://restnest.ca/property/${property.slug}`,
          image: property.featured_image_url || propertyImages[0] || seoDefaults.image,
          location: getLocationDetails(property.location).name,
          pricePerNight: property.price_per_night || 0,
          bedrooms: property.bedrooms,
          bathrooms: property.bathrooms,
          maxGuests: property.max_guests,
          amenities: property.property_amenities
            ?.filter((pa: any) => pa.amenities)
            .map((pa: any) => pa.amenities.name),
          latitude: getLocationDetails(property.location).latitude,
          longitude: getLocationDetails(property.location).longitude,
        })}
      />

      {/* Breadcrumb Navigation with Schema */}
      <div className="bg-gradient-to-r from-dark/5 to-transparent border-b border-dark/10">
        <div className="container mx-auto px-4 md:px-8 py-3 md:py-4">
          <Breadcrumbs
            items={[
              { label: 'Home', href: '/' },
              { label: 'Properties', href: '/properties' },
              { label: property.title },
            ]}
          />
        </div>
      </div>

      {/* Property Gallery */}
      <section className="container mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-6 md:pb-10">
        <PropertyGallery images={propertyImages} propertyName={property.title} />
      </section>

      {/* Property Details */}
      <section className="container mx-auto px-4 md:px-8 pb-8 md:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 md:gap-16">
          {/* Left Column - Property Information */}
          <div className="lg:col-span-2">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-4">
              <h1 className="text-3xl md:text-4xl lg:text-5xl font-light mb-3 md:mb-0 reveal-text" style={{ lineHeight: 1.2 }}>
                {property.title}
              </h1>
              <div className="flex items-center gap-1 mb-4">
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
                <span className="text-dark/70 text-sm md:text-base">{getLocationDetails(property.location).name}</span>
              </div>
            </div>

            {/* Quick Stats */}
            <div className="bg-gradient-to-r from-gold/5 to-transparent border-l-4 border-gold  p-4 md:p-5 mb-6 md:mb-8">
              <p className="text-xs font-semibold text-gold uppercase tracking-wider mb-4">Property Highlights</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
                <div className="fadeIn" style={{ transitionDelay: '0.1s' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Guests</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.max_guests}
                  </div>
                </div>
                <div className="fadeIn" style={{ transitionDelay: '0.15s' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Bedrooms</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.bedrooms}
                  </div>
                </div>
                <div className="fadeIn" style={{ transitionDelay: '0.2s' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Bathrooms</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.bathrooms}
                  </div>
                </div>
                <div className="fadeIn" style={{ transitionDelay: '0.25s' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Sq. Feet</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.square_footage ? property.square_footage.toLocaleString() : 'N/A'}
                  </div>
                </div>
                <div className="fadeIn" style={{ transitionDelay: '0.3s' }}>
                  {property.price_type === 'inquire' ? (
                    <div>
                      <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">
                        Pricing
                      </div>
                      <div className="text-xl md:text-2xl font-semibold text-gold">
                        Inquire
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">
                        Per {property.price_type === 'month' ? 'Month' : 'Night'}
                      </div>
                      <div className="text-xl md:text-2xl font-semibold text-gold">
                        ${property.price_per_night ? property.price_per_night.toLocaleString() : 'N/A'}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Tabbed Content */}
            <div className="mb-6 md:mb-8">
              {/* Tab Navigation */}
              <div className="flex flex-wrap gap-2 mb-4 md:mb-6">
                <button
                  onClick={() => setActiveTab('overview')}
                  className={`px-6 py-3 font-medium transition-all  ${activeTab === 'overview'
                    ? 'bg-gold text-white shadow-md'
                    : 'bg-white border-2 border-dark/10 text-dark/70 hover:border-gold/50 hover:text-gold'
                    }`}
                >
                  Overview
                </button>
                <button
                  onClick={() => setActiveTab('bedrooms')}
                  className={`px-6 py-3 font-medium transition-all  ${activeTab === 'bedrooms'
                    ? 'bg-gold text-white shadow-md'
                    : 'bg-white border-2 border-dark/10 text-dark/70 hover:border-gold/50 hover:text-gold'
                    }`}
                >
                  Bedrooms & Spaces
                </button>
                <button
                  onClick={() => setActiveTab('pricing')}
                  className={`px-6 py-3 font-medium transition-all  ${activeTab === 'pricing'
                    ? 'bg-gold text-white shadow-md'
                    : 'bg-white border-2 border-dark/10 text-dark/70 hover:border-gold/50 hover:text-gold'
                    }`}
                >
                  Rates & Policies
                </button>
              </div>

              {/* Tab Content */}
              <div className="tab-content-wrapper">
                {property.overview_content && activeTab === 'overview' && (
                  <div className="prose prose-lg max-w-none" dangerouslySetInnerHTML={{ __html: property.overview_content }} />
                )}

                {property.bedrooms_content && activeTab === 'bedrooms' && (
                  <div className="prose prose-lg max-w-none" dangerouslySetInnerHTML={{ __html: property.bedrooms_content }} />
                )}

                {property.pricing_content && activeTab === 'pricing' && (
                  <div className="prose prose-lg max-w-none" dangerouslySetInnerHTML={{ __html: property.pricing_content }} />
                )}
              </div>
            </div>

            {/* Amenities */}
            {property.property_amenities && property.property_amenities.length > 0 && (
              <div className="mb-6 md:mb-8 pb-6 md:pb-8 border-b border-dark/10">
                <h2 className="text-2xl md:text-3xl font-light mb-2">Property Amenities</h2>
                <p className="text-dark/60 mb-6 text-sm">Everything you need for a comfortable stay</p>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {property.property_amenities
                    .filter((pa: any) => pa.amenities)
                    .map((pa: any, index: number) => (
                      <div key={index} className="flex items-center gap-2 text-dark/80">
                        {pa.amenities.icon ? (
                          <span className="text-xl">{pa.amenities.icon}</span>
                        ) : (
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth="1.5"
                            stroke="currentColor"
                            className="w-5 h-5 text-gold flex-shrink-0"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                            />
                          </svg>
                        )}
                        <span>{pa.amenities.name}</span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Sidebar - Booking Form */}
          <div className="lg:col-span-1">
            <div className="hidden lg:block lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
              <div id="booking-section" className="p-4 md:p-6 border-2 border-dark/10 shadow-lg bg-white ">

                {/* Check if Hostaway connected */}
                {property.hostaway_connected && property.hostaway_listing_id ? (
                  <>
                    {/* Hostaway Calendar & Booking */}
                    <div className="mb-4 pb-3 border-b border-dark/10">
                      <h3 className="text-2xl md:text-3xl font-light mb-2 text-dark">Check Availability & Book</h3>
                      <p className="text-dark/60 text-sm">Real-time availability with instant booking.</p>
                    </div>

                    <HostawayCalendar
                      listingId={property.hostaway_listing_id}
                      defaultPrice={property.price_per_night}
                      onDateSelect={(checkIn, checkOut) => {
                        setHostawayCheckIn(checkIn);
                        setHostawayCheckOut(checkOut);
                      }}
                      onPriceUpdate={(price) => setHostawayPricePerNight(price)}
                      externalCheckIn={hostawayCheckIn}
                      externalCheckOut={hostawayCheckOut}
                      onRefreshChange={setCalendarRefreshing}
                    />

                    <div className="mt-6">
                      <HostawayBookingForm
                        listingId={property.hostaway_listing_id}
                        checkIn={hostawayCheckIn}
                        checkOut={hostawayCheckOut}
                        pricePerNight={hostawayPricePerNight || property.price_per_night}
                        maxGuests={property.max_guests}
                        calendarRefreshing={calendarRefreshing}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    {/* Existing Inquiry Form */}
                    <div className="mb-4 pb-3 md:pb-4 border-b border-dark/10">
                      <h3 className="text-2xl md:text-3xl font-light mb-2 text-dark">Request to Book</h3>
                      <p className="text-dark/60 text-sm leading-relaxed">Start planning your luxury escape. We'll respond within 24 hours.</p>

                      {/* Progress Indicator */}
                      {!bookingSuccess && (
                        <div className="mt-4 flex items-center justify-center gap-2">
                          <div className="flex items-center gap-2">
                            <div className={`flex items-center justify-center w-8 h-8 border-2 transition-all ${bookingStep >= 1 ? 'bg-gold border-gold text-white' : 'border-dark/20 text-dark/40'}`}>
                              <span className="text-xs font-semibold">1</span>
                            </div>
                            <span className={`text-xs font-medium ${bookingStep >= 1 ? 'text-dark' : 'text-dark/40'}`}>Dates</span>
                          </div>
                          <div className={`h-px w-8 ${bookingStep >= 2 ? 'bg-gold' : 'bg-dark/20'}`}></div>
                          <div className="flex items-center gap-2">
                            <div className={`flex items-center justify-center w-8 h-8 border-2 transition-all ${bookingStep >= 2 ? 'bg-gold border-gold text-white' : 'border-dark/20 text-dark/40'}`}>
                              <span className="text-xs font-semibold">2</span>
                            </div>
                            <span className={`text-xs font-medium ${bookingStep >= 2 ? 'text-dark' : 'text-dark/40'}`}>Details</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Success message */}
                    {bookingSuccess ? (
                      <div className="animate-fadeIn">
                        <div className="py-8 text-center">
                          <div className="w-20 h-20 mx-auto mb-6 bg-green-50 flex items-center justify-center border-4 border-green-100">
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              className="h-10 w-10 text-green-600"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                            </svg>
                          </div>
                          <h3 className="text-2xl font-medium mb-3 text-dark">Request Received!</h3>
                          <p className="text-dark/70 mb-2 leading-relaxed">
                            Thank you for your interest in {property.title}.
                          </p>
                          <p className="text-dark/70 mb-6 leading-relaxed">
                            Our concierge team will review your request and get back to you within 24 hours to confirm availability and finalize details.
                          </p>
                          <div className="bg-gold/10 border border-gold/20  p-4 mb-6">
                            <p className="text-sm text-dark/80">
                              <strong>A confirmation page has been opened in a new tab.</strong> If you don't see it, check your browser's popup blocker settings.
                            </p>
                          </div>
                          <button
                            onClick={() => setBookingSuccess(false)}
                            className="px-8 py-3 bg-gold text-white hover:bg-opacity-90 transition-all duration-300  font-medium"
                          >
                            Submit Another Request
                          </button>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleBookingSubmit} className="space-y-4">
                        <input type="hidden" name="propertyId" value={property.id || ''} />

                        {/* Step 1: Date Selection */}
                        {bookingStep === 1 && (
                          <>
                            <div className="bg-gold/5 border border-gold/20  p-4 mb-5">
                              <p className="text-xs font-semibold text-gold uppercase tracking-wide mb-3 flex items-center gap-1">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                                </svg>
                                Your Stay Dates
                              </p>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                  <label htmlFor="check-in" className="block text-sm font-medium text-dark mb-2">
                                    Check-In <span className="text-red-500">*</span>
                                  </label>
                                  <DatePicker
                                    selected={checkInDate}
                                    onChange={(date) => {
                                      setCheckInDate(date);
                                      // Reset checkout if it's before the new check-in
                                      if (checkOutDate && date && date >= checkOutDate) {
                                        setCheckOutDate(null);
                                      }
                                    }}
                                    minDate={today}
                                    dateFormat="MMM dd, yyyy"
                                    placeholderText="Arrival date"
                                    className="w-full h-11 border-2 border-dark/20 px-3 py-2 focus:outline-none focus:border-gold transition-all text-sm  hover:border-gold/50 bg-white"
                                    wrapperClassName="w-full"
                                    required
                                    autoComplete="off"
                                  />
                                </div>
                                <div>
                                  <label htmlFor="check-out" className="block text-sm font-medium text-dark mb-2">
                                    Check-Out <span className="text-red-500">*</span>
                                  </label>
                                  <div className="relative">
                                    <DatePicker
                                      selected={checkOutDate}
                                      onChange={(date) => setCheckOutDate(date)}
                                      minDate={getMinCheckOutDate()}
                                      dateFormat="MMM dd, yyyy"
                                      placeholderText={checkInDate ? "Departure date" : "Select arrival first"}
                                      className="w-full h-11 border-2 border-dark/20 px-3 py-2 focus:outline-none focus:border-gold transition-all text-sm  hover:border-gold/50 disabled:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 bg-white"
                                      wrapperClassName="w-full"
                                      disabled={!checkInDate}
                                      required
                                      autoComplete="off"
                                    />
                                  </div>
                                </div>
                              </div>

                              {/* Show nights if both dates selected */}
                              {nights > 0 && (
                                <div className="bg-white border-2 border-gold/40  p-3 flex items-center justify-between animate-fadeIn">
                                  <div className="flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
                                    </svg>
                                    <span className="text-sm font-medium text-dark">{nights} {nights === 1 ? 'Night' : 'Nights'}</span>
                                  </div>
                                  <span className="text-sm font-semibold text-gold">${(property.price_per_night! * nights).toLocaleString()}</span>
                                </div>
                              )}
                            </div>

                            <div>
                              <label htmlFor="guests" className="block text-sm font-medium text-dark mb-2">
                                Number of Guests <span className="text-red-500">*</span>
                              </label>
                              <select
                                id="guests"
                                name="guests"
                                className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm  hover:border-gold/50 bg-white"
                                required
                              >
                                <option value="">How many guests?</option>
                                {Array.from({ length: property.max_guests || 1 }, (_, i) => i + 1).map((num) => (
                                  <option key={num} value={num}>
                                    {num} {num === 1 ? ' guest' : ' guests'}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Next Button for Step 1 */}
                            <button
                              type="button"
                              onClick={handleNextStep}
                              disabled={!canProceedToNextStep()}
                              className="w-full bg-gold hover:bg-gold/90 text-white py-4 transition-all duration-300 text-sm font-semibold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl uppercase flex items-center justify-center gap-2"
                            >
                              Continue to Contact Details
                              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                              </svg>
                            </button>
                          </>
                        )}

                        {/* Step 2: Contact Details */}
                        {bookingStep === 2 && (
                          <>
                            <div>
                              <label htmlFor="name" className="block text-sm font-medium text-dark mb-2">
                                Full Name <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="text"
                                id="name"
                                name="name"
                                placeholder="Enter your full name"
                                className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm  hover:border-gold/50"
                                required
                              />
                            </div>

                            <div>
                              <label htmlFor="email" className="block text-sm font-medium text-dark mb-2">
                                Email Address <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="email"
                                id="email"
                                name="email"
                                placeholder="your@email.com"
                                className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm  hover:border-gold/50"
                                required
                              />
                            </div>

                            <div>
                              <label htmlFor="phone" className="block text-sm font-medium text-dark mb-2">
                                Phone Number <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="tel"
                                id="phone"
                                name="phone"
                                placeholder="+1 (555) 000-0000"
                                className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm  hover:border-gold/50"
                                required
                              />
                            </div>

                            <input type="hidden" name="propertyDisplayName" value={property.title} />

                            {/* Trust Signal */}
                            <div className="bg-blue-50 border border-blue-100  p-4 mt-4">
                              <div className="flex items-start gap-3">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                                </svg>
                                <div>
                                  <p className="text-xs font-semibold text-blue-900 mb-1">No payment required now</p>
                                  <p className="text-xs text-blue-700 leading-relaxed">This is an inquiry only. We'll contact you to discuss availability and pricing before any booking is confirmed.</p>
                                </div>
                              </div>
                            </div>

                            {/* Navigation Buttons for Step 2 */}
                            <div className="flex gap-3">
                              <button
                                type="button"
                                onClick={handlePrevStep}
                                className="flex-1 bg-white border-2 border-dark/20 hover:border-gold text-dark hover:text-gold py-4 transition-all duration-300 text-sm font-semibold tracking-wide shadow-md hover:shadow-lg uppercase flex items-center justify-center gap-2"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                                </svg>
                                Back
                              </button>

                              <button
                                type="submit"
                                disabled={submitting}
                                className="flex-1 bg-gold hover:bg-gold/90 text-white py-4 transition-all duration-300 text-sm font-semibold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl uppercase flex items-center justify-center gap-2"
                              >
                                {submitting ? (
                                  <>
                                    <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                    </svg>
                                    Submitting...
                                  </>
                                ) : (
                                  <>
                                    Submit Request
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                                    </svg>
                                  </>
                                )}
                              </button>
                            </div>

                            <p className="text-center text-dark/60 text-xs leading-relaxed">
                              By submitting, you agree to our{' '}
                              <Link to="/terms" className="text-gold hover:text-gold/80 underline font-medium">
                                terms and conditions
                              </Link>
                              . <span className="text-red-500">*</span> indicates required field.
                            </p>
                          </>
                        )}
                      </form>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Location Section */}
      {(() => {
        const locationDetails = getLocationDetails(property.location);
        const locationName = locationDetails.name;
        const hasCoordinates = locationDetails.latitude && locationDetails.longitude;

        return (
          <section className="py-8 md:py-12 bg-light">
            <div className="container mx-auto px-4 md:px-8">
              <h2 className="text-2xl md:text-3xl font-light mb-3 text-dark">Where You'll Stay</h2>
              <p className="text-dark/70 mb-8 md:mb-12">Discover the area surrounding {property.title}</p>

              <div className="bg-white border-2 border-dark/10 shadow-lg overflow-hidden">
                {/* Google Map or Placeholder */}
                <div className="relative h-64 md:h-96 bg-gradient-to-br from-gold/5 via-white to-gold/10 overflow-hidden">
                  {hasCoordinates ? (
                    // Show Google Map with area view (lower zoom for privacy - no exact location)
                    <div className="relative w-full h-full">
                      <iframe
                        title={`Area map near ${property.title}`}
                        width="100%"
                        height="100%"
                        style={{ border: 0 }}
                        loading="lazy"
                        allowFullScreen
                        referrerPolicy="no-referrer-when-downgrade"
                        src={`https://www.google.com/maps/embed/v1/view?key=${import.meta.env.VITE_GOOGLE_MAPS_API_KEY}&center=${locationDetails.latitude},${locationDetails.longitude}&zoom=14&maptype=roadmap`}
                      ></iframe>
                      {/* Privacy circle overlay - shows approximate area */}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="relative">
                          {/* Outer glow */}
                          <div className="absolute inset-0 w-32 h-32 md:w-40 md:h-40 rounded-full bg-gold/20 blur-xl"></div>
                          {/* Main circle */}
                          <div className="w-32 h-32 md:w-40 md:h-40 rounded-full border-4 border-gold/60 bg-gold/10 backdrop-blur-[1px] flex items-center justify-center shadow-lg">
                            <div className="text-center">
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className="w-8 h-8 md:w-10 md:h-10 text-gold mx-auto mb-1"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M11.54 22.351l.07.04.028.016a.76.76 0 00.723 0l.028-.015.071-.041a16.975 16.975 0 001.144-.742 19.58 19.58 0 002.683-2.282c1.944-1.99 3.963-4.98 3.963-8.827a8.25 8.25 0 00-16.5 0c0 3.846 2.02 6.837 3.963 8.827a19.58 19.58 0 002.682 2.282 16.975 16.975 0 001.145.742zM12 13.5a3 3 0 100-6 3 3 0 000 6z"
                                  clipRule="evenodd"
                                />
                              </svg>
                              <span className="text-xs md:text-sm font-medium text-gold/90">Approximate<br />Location</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    // Fallback placeholder when no coordinates
                    <>
                      {/* Decorative Grid Pattern */}
                      <div className="absolute inset-0" style={{
                        backgroundImage: `
                      linear-gradient(rgba(172, 149, 118, 0.05) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(172, 149, 118, 0.05) 1px, transparent 1px)
                    `,
                        backgroundSize: '40px 40px'
                      }}></div>

                      {/* Radial Gradient Overlay */}
                      <div className="absolute inset-0 bg-gradient-radial from-transparent via-transparent to-white/40"></div>

                      {/* Center Location Pin */}
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="relative">
                          {/* Static Ring */}
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-32 h-32 border-2 border-gold/30 rounded-full"></div>
                          </div>
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-24 h-24 border-2 border-gold/40 rounded-full"></div>
                          </div>

                          {/* Location Pin */}
                          <div className="relative w-20 h-20 bg-gold flex items-center justify-center shadow-2xl">
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              fill="currentColor"
                              className="w-10 h-10 text-white"
                            >
                              <path
                                fillRule="evenodd"
                                d="M11.54 22.351l.07.04.028.016a.76.76 0 00.723 0l.028-.015.071-.041a16.975 16.975 0 001.144-.742 19.58 19.58 0 002.683-2.282c1.944-1.99 3.963-4.98 3.963-8.827a8.25 8.25 0 00-16.5 0c0 3.846 2.02 6.837 3.963 8.827a19.58 19.58 0 002.682 2.282 16.975 16.975 0 001.145.742zM12 13.5a3 3 0 100-6 3 3 0 000 6z"
                                clipRule="evenodd"
                              />
                            </svg>
                          </div>
                        </div>
                      </div>

                      {/* Decorative Corner Accents */}
                      <div className="absolute top-0 left-0 w-32 h-32 border-t-2 border-l-2 border-gold/20"></div>
                      <div className="absolute top-0 right-0 w-32 h-32 border-t-2 border-r-2 border-gold/20"></div>
                      <div className="absolute bottom-0 left-0 w-32 h-32 border-b-2 border-l-2 border-gold/20"></div>
                      <div className="absolute bottom-0 right-0 w-32 h-32 border-b-2 border-r-2 border-gold/20"></div>
                    </>
                  )}
                </div>

                {/* Location Details */}
                <div className="p-6 md:p-8 border-t-2 border-gold/10">
                  <div className="flex flex-col gap-4">
                    <div>
                      <h3 className="text-xl md:text-2xl font-medium text-dark mb-2">{locationName}</h3>
                      <p className="text-dark/70 leading-relaxed">
                        This luxury property is located in {locationName}, one of British Columbia's most desirable areas.
                        The location offers easy access to local attractions, dining, and activities.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Related Properties Section */}
      {relatedProperties.length > 0 && (
        <section className="py-10 md:py-14 bg-white">
          <div className="container mx-auto px-4 md:px-8">
            <h2 className="text-2xl md:text-3xl font-light mb-3 reveal-text">
              Explore Similar Properties
            </h2>
            <p className="text-dark/60 mb-8 md:mb-12">Other luxury accommodations you might love</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {relatedProperties.map((relatedProp) => {
                // Get the correct featured image - use same logic as Extraordinary Spaces section
                let imageUrl = '';
                if (relatedProp.property_images && relatedProp.property_images.length > 0) {
                  // Sort images by order_index and get the first one
                  const sortedImages = [...relatedProp.property_images].sort((a: any, b: any) => a.order_index - b.order_index);
                  imageUrl = getCardImageUrl(sortedImages[0].image_url);
                } else if (relatedProp.featured_image_url) {
                  imageUrl = getCardImageUrl(relatedProp.featured_image_url);
                } else {
                  imageUrl = getCardImageUrl('https://images.unsplash.com/photo-1600585154340-be6161a56a0c');
                }

                return (
                  <Link
                    key={relatedProp.id}
                    to={`/properties/${relatedProp.slug}`}
                    className="block group"
                  >
                    <div className="relative overflow-hidden h-64 mb-4">
                      <img
                        src={imageUrl}
                        alt={relatedProp.title}
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                      />
                    </div>
                    <h3 className="text-xl font-medium mb-2">{relatedProp.title}</h3>
                    <p className="text-dark/70 mb-2">{getLocationDetails(relatedProp.location).name}</p>
                    <p className="text-lg font-medium text-gold">
                      {relatedProp.price_type === 'inquire' ? (
                        'Inquire for Price'
                      ) : (
                        <>
                          ${relatedProp.price_per_night?.toLocaleString()} /{' '}
                          {relatedProp.price_type === 'month' ? 'month' : 'night'}
                        </>
                      )}
                    </p>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Contact Section */}
      <section className="py-8 md:py-12 bg-gradient-to-br from-gold/5 to-gold/10">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-light mb-4 md:mb-6 text-dark">
              Questions About {property.title}?
            </h2>
            <p className="text-dark text-base md:text-lg mb-8 md:mb-10 leading-relaxed opacity-80">
              Our luxury concierge team is here to help. Whether you need custom arrangements, have special requests, or want to learn more about this property, we're ready to assist you.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
              <Link
                to="/contact"
                className="inline-flex items-center gap-2 px-8 md:px-12 py-3 md:py-4 bg-gold text-white hover:bg-gold/90 transition-all duration-300  shadow-lg hover:shadow-xl font-medium"
              >
                Contact Our Team
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                </svg>
              </Link>
              <a
                href="tel:7788584942"
                className="inline-flex items-center gap-2 px-8 py-3 md:py-4 bg-white border-2 border-gold text-gold hover:bg-gold hover:text-white transition-all duration-300  font-medium"
                onClick={() => {
                  trackContact({
                    content_category: 'guest_inquiry',
                    content_name: 'phone_call',
                  });
                }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                </svg>
                778-858-4942
              </a>
            </div>
            <p className="text-sm text-dark/80 mt-6 font-medium">Available 7 days a week, 9 AM - 9 PM EST</p>
          </div>
        </div>
      </section>

      {/* Mobile Sticky Bottom Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-gradient-to-t from-white to-white/95 backdrop-blur-lg border-t border-gold/20 shadow-[0_-10px_40px_rgba(0,0,0,0.1)] transition-transform duration-300 z-40">
        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-gold/40 to-transparent"></div>
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <span className="text-[10px] text-dark/60 uppercase tracking-widest font-medium mb-1">
                {property.price_type === 'inquire' ? 'Pricing' : 'Starting from'}
              </span>
              {property.price_type === 'inquire' ? (
                <div className="text-2xl font-bold text-dark">Inquire</div>
              ) : (
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold text-dark">${property.price_per_night?.toLocaleString()}</span>
                  <span className="text-sm text-dark/60 font-medium">/ {property.price_type === 'month' ? 'month' : 'night'}</span>
                </div>
              )}
            </div>
            <button
              onClick={() => {
                setMobileBookingOpen(true);
                // Increment calendar key to trigger fresh mount
                setCalendarKey(prev => prev + 1);
              }}
              className="relative bg-gradient-to-r from-gold to-gold/90 hover:from-gold/90 hover:to-gold text-white px-8 py-4 text-sm font-bold tracking-wider transition-all duration-300 shadow-xl hover:shadow-2xl uppercase flex items-center gap-3 rounded-md overflow-hidden group"
            >
              <span className="relative z-10">Book Now</span>
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-5 h-5 relative z-10 group-hover:translate-x-1 transition-transform">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
              </svg>
              <div className="absolute inset-0 bg-gradient-to-r from-gold/0 via-white/20 to-gold/0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Booking Modal */}
      {mobileBookingOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end animate-fadeIn z-50">
          <div className="absolute inset-0" onClick={() => {
            setMobileBookingOpen(false);
            // Reset Hostaway state when closing modal
            setHostawayCheckIn(null);
            setHostawayCheckOut(null);
            setHostawayPricePerNight(0);
            setCalendarRefreshing(false);
          }}></div>
          <div className="relative bg-white w-full max-h-[85vh] rounded-t-3xl overflow-hidden shadow-2xl" style={{ animation: 'slideUp 0.4s cubic-bezier(0.4, 0, 0.2, 1)' }}>
            {/* Header with property info */}
            <div className="sticky top-0 bg-gradient-to-b from-white to-white/95 backdrop-blur-md border-b border-gold/10 px-5 py-5 flex items-center justify-between z-10">
              <div className="flex-1">
                <h3 className="text-xl font-bold text-dark mb-1">Book {property.title}</h3>
                <p className="text-sm text-dark/60">{getLocationDetails(property.location).name}</p>
              </div>
              <button
                onClick={() => {
                  setMobileBookingOpen(false);
                  // Reset Hostaway state when closing modal
                  setHostawayCheckIn(null);
                  setHostawayCheckOut(null);
                  setHostawayPricePerNight(0);
                  setCalendarRefreshing(false);
                }}
                className="p-3 bg-dark/5 hover:bg-dark/10 transition-colors rounded-full active:scale-95 transform"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Hostaway Mobile Booking */}
            {property.hostaway_connected && property.hostaway_listing_id ? (
              <div className="overflow-y-auto" style={{ maxHeight: 'calc(85vh - 80px)' }}>
                <div className="p-5 pb-24">
                  <HostawayCalendar
                    key={calendarKey}
                    listingId={property.hostaway_listing_id}
                    defaultPrice={property.price_per_night}
                    onDateSelect={(checkIn, checkOut) => {
                      setHostawayCheckIn(checkIn);
                      setHostawayCheckOut(checkOut);
                    }}
                    onPriceUpdate={(price) => setHostawayPricePerNight(price)}
                    externalCheckIn={hostawayCheckIn}
                    externalCheckOut={hostawayCheckOut}
                    onRefreshChange={setCalendarRefreshing}
                  />
                  <div className="mt-6">
                    <HostawayBookingForm
                      listingId={property.hostaway_listing_id}
                      checkIn={hostawayCheckIn}
                      checkOut={hostawayCheckOut}
                      pricePerNight={hostawayPricePerNight || property.price_per_night}
                      maxGuests={property.max_guests}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Progress Indicator for Inquiry Form */}
                <div className="px-5 py-4 bg-gold/5 border-b border-gold/10">
                  <div className="flex items-center justify-center gap-3">
                    <div className="flex items-center gap-2">
                      <div className={`flex items-center justify-center w-10 h-10 rounded-full transition-all ${bookingStep >= 1 ? 'bg-gold text-white shadow-lg scale-110' : 'bg-white border-2 border-dark/20 text-dark/40'}`}>
                        <span className="text-sm font-bold">1</span>
                      </div>
                      <span className={`text-sm font-semibold transition-colors ${bookingStep >= 1 ? 'text-dark' : 'text-dark/40'}`}>Dates</span>
                    </div>
                    <div className={`h-0.5 w-12 rounded transition-colors ${bookingStep >= 2 ? 'bg-gold' : 'bg-dark/10'}`}></div>
                    <div className="flex items-center gap-2">
                      <div className={`flex items-center justify-center w-10 h-10 rounded-full transition-all ${bookingStep >= 2 ? 'bg-gold text-white shadow-lg scale-110' : 'bg-white border-2 border-dark/20 text-dark/40'}`}>
                        <span className="text-sm font-bold">2</span>
                      </div>
                      <span className={`text-sm font-semibold transition-colors ${bookingStep >= 2 ? 'text-dark' : 'text-dark/40'}`}>Details</span>
                    </div>
                  </div>
                </div>
                <div className="overflow-y-auto" style={{ maxHeight: 'calc(85vh - 140px)' }}>
                  <div className="p-5 pb-8">
                    {bookingSuccess ? (
                      <div className="py-8 text-center">
                        <div className="w-20 h-20 mx-auto mb-6 bg-green-50 flex items-center justify-center border-4 border-green-100">
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                        <h3 className="text-2xl font-medium mb-3 text-dark">Request Received!</h3>
                        <p className="text-dark/70 mb-2">Your booking request has been submitted successfully.</p>
                        <p className="text-dark/60 text-sm mb-6">A confirmation page has been opened in a new tab.</p>
                        <button
                          onClick={() => {
                            setBookingSuccess(false);
                            setMobileBookingOpen(false);
                            setBookingStep(1);
                          }}
                          className="px-8 py-3 bg-gold text-white hover:bg-opacity-90 transition-all duration-300 font-medium"
                        >
                          Close
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleBookingSubmit} className="space-y-4">
                        <input type="hidden" name="propertyId" value={property.id || ''} />
                        {bookingStep === 1 && (
                          <>
                            <div className="bg-gradient-to-br from-gold/5 to-gold/10 border border-gold/20 p-5 rounded-2xl">
                              <p className="text-sm font-bold text-gold uppercase tracking-wider mb-4 flex items-center gap-2">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                                </svg>
                                Select Your Dates
                              </p>
                              <div className="space-y-4">
                                <div>
                                  <label className="block text-sm font-semibold text-dark mb-2.5 flex items-center gap-1">
                                    Check-In Date <span className="text-red-500">*</span>
                                  </label>
                                  <DatePicker selected={checkInDate} onChange={(date) => { setCheckInDate(date); if (checkOutDate && date && date >= checkOutDate) { setCheckOutDate(null); } }} minDate={today} dateFormat="MMM dd, yyyy" placeholderText="Select arrival date" className="w-full h-14 border-2 border-dark/10 px-4 py-3 focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all text-base hover:border-gold/50 bg-white rounded-lg font-medium" wrapperClassName="w-full" required autoComplete="off" />
                                </div>
                                <div>
                                  <label className="block text-sm font-semibold text-dark mb-2.5 flex items-center gap-1">
                                    Check-Out Date <span className="text-red-500">*</span>
                                  </label>
                                  <DatePicker selected={checkOutDate} onChange={(date) => setCheckOutDate(date)} minDate={getMinCheckOutDate()} dateFormat="MMM dd, yyyy" placeholderText={checkInDate ? "Select departure date" : "Select check-in first"} className="w-full h-14 border-2 border-dark/10 px-4 py-3 focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all text-base hover:border-gold/50 disabled:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 bg-white rounded-lg font-medium" wrapperClassName="w-full" disabled={!checkInDate} required autoComplete="off" />
                                </div>
                              </div>
                              {nights > 0 && (
                                <div className="bg-white border-2 border-gold/30 rounded-lg p-4 flex items-center justify-between mt-4 shadow-sm">
                                  <div className="flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-gold">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
                                    </svg>
                                    <span className="text-base font-semibold text-dark">{nights} {nights === 1 ? 'Night' : 'Nights'}</span>
                                  </div>
                                  <span className="text-lg font-bold text-gold">${(property.price_per_night! * nights).toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                            <div>
                              <label className="block text-sm font-semibold text-dark mb-2.5 flex items-center gap-2">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-gold">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                                </svg>
                                Number of Guests <span className="text-red-500">*</span>
                              </label>
                              <select name="guests" className="w-full h-14 border-2 border-dark/10 px-4 py-3 focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all text-base hover:border-gold/50 bg-white rounded-lg font-medium appearance-none bg-[url('data:image/svg+xml,%3Csvg%20width%3D%2212%22%20height%3D%228%22%20viewBox%3D%220%200%2012%208%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M1%201L6%206L11%201%22%20stroke%3D%22%23666%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-[position:right_1rem_center] bg-no-repeat" required>
                                <option value="">Select number of guests</option>
                                {Array.from({ length: property.max_guests || 1 }, (_, i) => i + 1).map((num) => (
                                  <option key={num} value={num}>{num} {num === 1 ? ' Guest' : ' Guests'}</option>
                                ))}
                              </select>
                            </div>
                            <button type="button" onClick={handleNextStep} disabled={!canProceedToNextStep()} className="w-full bg-gradient-to-r from-gold to-gold/90 hover:from-gold/90 hover:to-gold text-white py-5 transition-all duration-300 text-base font-bold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed shadow-xl hover:shadow-2xl uppercase flex items-center justify-center gap-3 rounded-lg active:scale-[0.98] transform">
                              Continue to Details
                              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-5 h-5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                              </svg>
                            </button>
                          </>
                        )}
                        {bookingStep === 2 && (
                          <>
                            <div className="space-y-4">
                              <div>
                                <label className="block text-sm font-semibold text-dark mb-2.5 flex items-center gap-2">
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-gold">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                                  </svg>
                                  Full Name <span className="text-red-500">*</span>
                                </label>
                                <input type="text" name="name" placeholder="Enter your full name" className="w-full h-14 border-2 border-dark/10 px-4 py-3 focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all text-base hover:border-gold/50 rounded-lg font-medium" required />
                              </div>
                              <div>
                                <label className="block text-sm font-semibold text-dark mb-2.5 flex items-center gap-2">
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-gold">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                                  </svg>
                                  Email Address <span className="text-red-500">*</span>
                                </label>
                                <input type="email" name="email" placeholder="your@email.com" className="w-full h-14 border-2 border-dark/10 px-4 py-3 focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all text-base hover:border-gold/50 rounded-lg font-medium" required />
                              </div>
                              <div>
                                <label className="block text-sm font-semibold text-dark mb-2.5 flex items-center gap-2">
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-gold">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                                  </svg>
                                  Phone Number <span className="text-red-500">*</span>
                                </label>
                                <input type="tel" name="phone" placeholder="+1 (555) 000-0000" className="w-full h-14 border-2 border-dark/10 px-4 py-3 focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all text-base hover:border-gold/50 rounded-lg font-medium" required />
                              </div>
                            </div>
                            <input type="hidden" name="propertyDisplayName" value={property.title} />
                            <div className="bg-gradient-to-br from-blue-50 to-blue-50/50 border border-blue-200 p-5 rounded-2xl">
                              <div className="flex items-start gap-3">
                                <div className="p-2 bg-blue-100 rounded-full">
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-6 h-6 text-blue-600">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                                  </svg>
                                </div>
                                <div>
                                  <p className="text-sm font-bold text-blue-900 mb-1">No Payment Required</p>
                                  <p className="text-sm text-blue-700 leading-relaxed">This is just an inquiry. Our concierge team will contact you within 24 hours to discuss availability and pricing.</p>
                                </div>
                              </div>
                            </div>
                            <div className="flex gap-3">
                              <button type="button" onClick={handlePrevStep} className="flex-1 bg-white border-2 border-dark/10 hover:border-gold text-dark hover:text-gold py-5 transition-all duration-300 text-base font-bold tracking-wide shadow-lg hover:shadow-xl uppercase flex items-center justify-center gap-2 rounded-lg active:scale-[0.98] transform">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-5 h-5">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                                </svg>
                                Back
                              </button>
                              <button type="submit" disabled={submitting} className="flex-1 bg-gradient-to-r from-gold to-gold/90 hover:from-gold/90 hover:to-gold text-white py-5 transition-all duration-300 text-base font-bold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed shadow-xl hover:shadow-2xl uppercase flex items-center justify-center gap-2 rounded-lg active:scale-[0.98] transform">
                                {submitting ? (
                                  <>
                                    <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                    </svg>
                                    Submitting...
                                  </>
                                ) : (
                                  <>
                                    Submit Request
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                                    </svg>
                                  </>
                                )}
                              </button>
                            </div>
                            <p className="text-center text-dark/60 text-xs leading-relaxed">
                              By submitting, you agree to our <Link to="/terms" className="text-gold hover:text-gold/80 underline font-medium">terms and conditions</Link>
                            </p>
                          </>
                        )}
                      </form>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <Footer />

      {/* Prose and DatePicker styles */}
      <style>{`
        .prose h2 {
          font-size: 1.5rem;
          font-weight: 500;
          margin-top: 1.5rem;
          margin-bottom: 1rem;
        }

        .prose h3 {
          font-size: 1.25rem;
          font-weight: 500;
          margin-top: 1rem;
          margin-bottom: 0.75rem;
        }

        .prose p {
          margin-bottom: 1rem;
          color: rgba(34, 41, 51, 0.8);
          line-height: 1.75;
        }

        .prose ul {
          list-style-type: disc;
          margin-left: 1.5rem;
          margin-bottom: 1rem;
        }

        .prose li {
          margin-bottom: 0.5rem;
        }

        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-fadeIn {
          animation: fadeIn 0.3s ease-in-out;
        }

        @keyframes slideUp {
          from {
            transform: translateY(100%) scale(0.98);
            opacity: 0;
          }
          to {
            transform: translateY(0) scale(1);
            opacity: 1;
          }
        }

        .animate-slideUp {
          animation: slideUp 0.4s cubic-bezier(0.4, 0, 0.2, 1);
        }

        /* Custom scrollbar for booking form */
        @media (min-width: 1024px) {
          .lg\\:overflow-y-auto::-webkit-scrollbar {
            width: 8px;
          }

          .lg\\:overflow-y-auto::-webkit-scrollbar-track {
            background: rgba(172, 149, 118, 0.1);
          }

          .lg\\:overflow-y-auto::-webkit-scrollbar-thumb {
            background: rgba(172, 149, 118, 0.3);
          }

          .lg\\:overflow-y-auto::-webkit-scrollbar-thumb:hover {
            background: rgba(172, 149, 118, 0.5);
          }
        }

        /* React DatePicker Custom Styles */
        .react-datepicker-wrapper {
          width: 100%;
        }

        .react-datepicker {
          font-family: inherit;
          border: 2px solid rgba(34, 41, 51, 0.2);
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
        }

        .react-datepicker__header {
          background-color: #ac9576;
          border-bottom: none;
          padding-top: 12px;
        }

        .react-datepicker__current-month,
        .react-datepicker-time__header,
        .react-datepicker-year-header {
          color: white;
          font-weight: 600;
          font-size: 1rem;
        }

        .react-datepicker__day-name {
          color: white;
          font-weight: 500;
        }

        .react-datepicker__day {
          color: #222933;
          transition: all 0.2s ease;
        }

        .react-datepicker__day:hover {
          background-color: rgba(172, 149, 118, 0.2);
        }

        .react-datepicker__day--selected,
        .react-datepicker__day--in-selecting-range,
        .react-datepicker__day--in-range {
          background-color: #ac9576;
          color: white;
        }

        .react-datepicker__day--keyboard-selected {
          background-color: rgba(172, 149, 118, 0.3);
        }

        .react-datepicker__day--disabled {
          color: rgba(34, 41, 51, 0.3);
          cursor: not-allowed;
        }

        .react-datepicker__day--disabled:hover {
          background-color: transparent;
        }

        .react-datepicker__navigation {
          top: 12px;
        }

        .react-datepicker__navigation-icon::before {
          border-color: white;
        }

        .react-datepicker__navigation:hover *::before {
          border-color: rgba(255, 255, 255, 0.8);
        }

        .react-datepicker__triangle {
          display: none;
        }

        /* Mobile responsive */
        @media (max-width: 768px) {
          .react-datepicker {
            font-size: 0.875rem;
          }

          .react-datepicker__day-name,
          .react-datepicker__day {
            width: 2rem;
            line-height: 2rem;
          }
        }
      `}</style>
    </Layout>
  );
}