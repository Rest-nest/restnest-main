import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { createBooking, type PriceBreakdown } from '../services/hostawayService';
import { sendInquiryEmail } from '../services/emailService';
import { supabase } from '../lib/supabase';
import { trackBookingRedirect } from '../utils/metaPixel';

interface HostawayBookingFormProps {
  listingId: number;
  checkIn: Date | null;
  checkOut: Date | null;
  pricePerNight: number;
  maxGuests: number;
  calendarRefreshing?: boolean;
}

interface FormData {
  guests: number;
  name: string;
  email: string;
  phone: string;
}

// Helper to format date as YYYY-MM-DD in local timezone
const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const HostawayBookingForm = ({
  listingId,
  checkIn,
  checkOut,
  pricePerNight,
  maxGuests,
  calendarRefreshing = false,
}: HostawayBookingFormProps) => {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [priceLoading, setPriceLoading] = useState(false);
  const [priceBreakdown, setPriceBreakdown] = useState<PriceBreakdown | null>(null);
  const [formData, setFormData] = useState<FormData>({
    guests: 1,
    name: '',
    email: '',
    phone: '',
  });

  const nights = checkIn && checkOut
    ? Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24))
    : 0;

  // Fallback base price calculation (used if API price fetch fails)
  const fallbackBasePrice = nights * pricePerNight;

  // Fetch price breakdown when dates or guests change
  useEffect(() => {
    const fetchPricing = async () => {
      if (!checkIn || !checkOut || nights <= 0) {
        setPriceBreakdown(null);
        return;
      }

      try {
        setPriceLoading(true);

        // Note: Hostaway reservationPrice endpoint is not available
        // Skipping API call and using fallback pricing directly
        /*
        const pricing = await getPriceCalculation(
          listingId,
          formatDateLocal(checkIn),
          formatDateLocal(checkOut),
          formData.guests
        );
        */

        // Use fallback pricing directly (API endpoint doesn't exist)
        throw new Error('Using fallback pricing');
      } catch (err) {
        // Silently use fallback pricing if API fails
        // This is expected for properties without the price calculation endpoint
        setPriceBreakdown({
          basePrice: fallbackBasePrice,
          cleaningFee: 0,
          taxAmount: 0,
          totalPrice: fallbackBasePrice,
          currency: 'CAD',
          nights,
          pricePerNight,
        });
      } finally {
        setPriceLoading(false);
      }
    };

    fetchPricing();
  }, [checkIn, checkOut, formData.guests, listingId, nights, pricePerNight, fallbackBasePrice]);

  // Clear success message after 10 seconds
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 10000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  const handleInputChange = (field: keyof FormData, value: string | number) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setError(null);
    setSuccess(null); // Clear success message when user changes input
  };

  const handleNextStep = () => {
    if (!checkIn || !checkOut) {
      setError('Please select check-in and check-out dates');
      return;
    }
    setError(null);
    setStep(2);
  };

  const handlePrevStep = () => {
    setError(null);
    setStep(1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!checkIn || !checkOut) {
      setError('Please select check-in and check-out dates');
      return;
    }

    if (!formData.name.trim()) {
      setError('Please enter your full name');
      return;
    }

    if (!formData.email.trim() || !/\S+@\S+\.\S+/.test(formData.email)) {
      setError('Please enter a valid email address');
      return;
    }

    if (!formData.phone.trim()) {
      setError('Please enter your phone number');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const result = await createBooking({
        listingId,
        checkIn: formatDateLocal(checkIn),
        checkOut: formatDateLocal(checkOut),
        guests: formData.guests,
        guestName: formData.name,
        guestEmail: formData.email,
        guestPhone: formData.phone,
        // Send basePrice only - let Hostaway calculate taxes and total
        ...(priceBreakdown && {
          basePrice: priceBreakdown.basePrice,
          currency: priceBreakdown.currency,
        }),
      });

      // Save to inquiries table for tracking
      await supabase.from('inquiries').insert({
        type: 'booking',
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        check_in_date: formatDateLocal(checkIn),
        check_out_date: formatDateLocal(checkOut),
        guests: formData.guests,
        message: `Hostaway booking initiated. Base Price: ${priceBreakdown?.basePrice || 0} ${priceBreakdown?.currency || 'CAD'}`,
        status: 'inquiry',
      });

      // Track booking redirect event
      trackBookingRedirect({
        content_name: `Property #${listingId}`,
        content_ids: [String(listingId)],
        content_category: 'guest_booking',
        value: priceBreakdown?.basePrice || 0,
        currency: priceBreakdown?.currency || 'CAD',
        destination_url: result.checkoutUrl,
      });

      // Open Hostaway checkout in new tab
      window.open(result.checkoutUrl, '_blank', 'noopener,noreferrer');

      // Send email notification
      await sendInquiryEmail({
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        checkInDate: formatDateLocal(checkIn),
        checkOutDate: formatDateLocal(checkOut),
        guests: formData.guests,
        propertyTitle: `Property #${listingId}`,
        message: `Base Price: ${priceBreakdown?.basePrice || 0} ${priceBreakdown?.currency || 'CAD'}`,
        type: 'Hostaway Booking'
      });

      // Show success message and reset form
      setSuccess('Booking created successfully! The payment portal has opened in a new tab. Please complete your payment there.');
      setError(null);
      // Reset form
      setFormData({
        guests: 1,
        name: '',
        email: '',
        phone: '',
      });
      setStep(1);

    } catch (err) {
      console.error('Booking error:', err);
      setError('Unable to complete booking. Please try again or contact us directly.');
      setSuccess(null);
    } finally {
      setSubmitting(false);
    }
  };

  const isStep1Valid = checkIn && checkOut && nights > 0;
  const isStep2Valid = formData.name && formData.email && formData.phone;

  return (
    <div className="space-y-4">
      {/* Step Indicator */}
      <div className="flex items-center justify-center gap-2 mb-6">
        <div className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold ${step >= 1 ? 'bg-gold text-white' : 'bg-dark/10 text-dark/50'}`}>
          1
        </div>
        <div className={`w-12 h-0.5 ${step >= 2 ? 'bg-gold' : 'bg-dark/10'}`} />
        <div className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold ${step >= 2 ? 'bg-gold text-white' : 'bg-dark/10 text-dark/50'}`}>
          2
        </div>
      </div>

      {/* Step 1: Dates & Pricing */}
      {step === 1 && (
        <div className="space-y-4">
          {/* Date Summary */}
          <div className="bg-gold/10 border border-gold/20 p-4">
            <div className="grid grid-cols-2 gap-4 mb-3">
              <div>
                <span className="text-xs text-dark/50 uppercase tracking-wide block mb-1">Check-In</span>
                <p className="font-medium text-dark">
                  {checkIn ? checkIn.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : 'Select date'}
                </p>
              </div>
              <div>
                <span className="text-xs text-dark/50 uppercase tracking-wide block mb-1">Check-Out</span>
                <p className="font-medium text-dark">
                  {checkOut ? checkOut.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : 'Select date'}
                </p>
              </div>
            </div>

            {/* Pricing Breakdown */}
            {nights > 0 && (
              <div className="pt-3 border-t border-gold/20 space-y-2">
                {priceLoading || calendarRefreshing ? (
                  <div className="flex items-center justify-center py-4">
                    <div className="w-5 h-5 border-2 border-gold border-t-transparent rounded-full animate-spin mr-2" />
                    <span className="text-sm text-dark/60">
                      {calendarRefreshing ? 'Updating calendar...' : 'Calculating price...'}
                    </span>
                  </div>
                ) : priceBreakdown ? (
                  <>
                    {/* Base Rate */}
                    <div className="flex justify-between text-sm">
                      <span className="text-dark/70">
                        {priceBreakdown.currency === 'CAD' ? 'CA$' : '$'}
                        {(priceBreakdown.pricePerNight ?? pricePerNight).toLocaleString()} × {nights} night{nights > 1 ? 's' : ''}
                      </span>
                      <span className="text-dark">
                        {priceBreakdown.currency === 'CAD' ? 'CA$' : '$'}{priceBreakdown.basePrice.toLocaleString()}
                      </span>
                    </div>

                    {/* Cleaning Fee */}
                    {priceBreakdown.cleaningFee > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-dark/70">Cleaning fee</span>
                        <span className="text-dark">
                          {priceBreakdown.currency === 'CAD' ? 'CA$' : '$'}{priceBreakdown.cleaningFee.toLocaleString()}
                        </span>
                      </div>
                    )}

                    {/* Taxes */}
                    {priceBreakdown.taxAmount > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-dark/70">VAT/GST</span>
                        <span className="text-dark">
                          {priceBreakdown.currency === 'CAD' ? 'CA$' : '$'}{priceBreakdown.taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    )}

                    {/* Total */}
                    <div className="flex justify-between pt-2 border-t border-gold/30 mt-2">
                      <span className="font-semibold text-dark">Total</span>
                      <span className="text-lg font-bold text-gold">
                        {priceBreakdown.currency === 'CAD' ? 'CA$' : '$'}{priceBreakdown.totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <p className="text-xs text-dark/50 text-right mt-1">*Price excludes taxes</p>
                  </>
                ) : (
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-dark">{nights} night{nights > 1 ? 's' : ''}</span>
                    <span className="text-lg font-bold text-gold">${fallbackBasePrice.toLocaleString()}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Guests */}
          <div>
            <label htmlFor="guests" className="block text-sm font-medium text-dark mb-2">
              Number of Guests <span className="text-red-500">*</span>
            </label>
            <select
              id="guests"
              value={formData.guests}
              onChange={(e) => handleInputChange('guests', parseInt(e.target.value))}
              className="w-full h-12 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm hover:border-gold/50 bg-white"
              required
            >
              {Array.from({ length: maxGuests }, (_, i) => i + 1).map(num => (
                <option key={num} value={num}>{num} guest{num > 1 ? 's' : ''}</option>
              ))}
            </select>
          </div>

          {/* Success Message */}
          {success && (
            <div className="bg-green-50 border border-green-200 p-4 text-green-600 text-sm flex items-start gap-3">
              <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="font-medium">{success}</p>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 p-4 text-red-600 text-sm flex items-start gap-3">
              <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="font-medium">{error}</p>
            </div>
          )}

          {/* Continue Button */}
          <button
            type="button"
            onClick={handleNextStep}
            disabled={!isStep1Valid || priceLoading || calendarRefreshing}
            className="w-full bg-gold text-white py-4 font-semibold hover:bg-gold/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300 shadow-lg hover:shadow-xl uppercase tracking-wide flex items-center justify-center gap-2"
          >
            Continue to Guest Details
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
            </svg>
          </button>
        </div>
      )}

      {/* Step 2: Guest Information */}
      {step === 2 && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Booking Summary */}
          <div className="bg-dark/5 border border-dark/10 p-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-dark/70">
                {checkIn?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - {checkOut?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </span>
              <span className="text-sm text-dark/70">{nights} night{nights > 1 ? 's' : ''} • {formData.guests} guest{formData.guests > 1 ? 's' : ''}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="font-semibold text-dark">Total</span>
              <span className="text-lg font-bold text-gold">
                {priceBreakdown?.currency === 'CAD' ? 'CA$' : '$'}{(priceBreakdown?.totalPrice || fallbackBasePrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <p className="text-xs text-dark/50 text-right mt-1">*Price excludes taxes</p>
          </div>

          {/* Guest Information */}
          <div>
            <p className="text-xs text-dark/50 uppercase tracking-wide mb-3 font-semibold">Guest Information</p>

            <div className="space-y-3">
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-dark mb-2">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  id="name"
                  value={formData.name}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full h-12 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm hover:border-gold/50"
                  required
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-dark mb-2">
                  Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  id="email"
                  value={formData.email}
                  onChange={(e) => handleInputChange('email', e.target.value)}
                  placeholder="your@email.com"
                  className="w-full h-12 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm hover:border-gold/50"
                  required
                />
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-dark mb-2">
                  Phone <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  id="phone"
                  value={formData.phone}
                  onChange={(e) => handleInputChange('phone', e.target.value)}
                  placeholder="+1 (555) 000-0000"
                  className="w-full h-12 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm hover:border-gold/50"
                  required
                />
              </div>
            </div>
          </div>

          {/* Payment Info Notice */}
          <div className="bg-blue-50 border border-blue-200 p-4 text-sm">
            <div className="flex items-start gap-3">
              <svg className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <div>
                <p className="font-semibold text-blue-900 mb-1">Secure Payment</p>
                <p className="text-blue-700">You'll be redirected to our secure payment portal to complete your booking.</p>
              </div>
            </div>
          </div>

          {/* Success Message */}
          {success && (
            <div className="bg-green-50 border border-green-200 p-4 text-green-600 text-sm flex items-start gap-3">
              <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <p className="font-medium">{success}</p>
                <p className="text-xs mt-1">Please check the new tab for the payment portal.</p>
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 p-4 text-red-600 text-sm flex items-start gap-3">
              <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <p className="font-medium">{error}</p>
                <p className="text-xs mt-1">If the problem persists, please <Link to="/contact" className="underline">contact us</Link> directly.</p>
              </div>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={handlePrevStep}
              className="flex-1 border-2 border-dark/20 text-dark py-4 font-semibold hover:border-gold hover:text-gold transition-all duration-300 uppercase tracking-wide flex items-center justify-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 17l-5-5m0 0l5-5m-5 5h12" />
              </svg>
              Back
            </button>
            <button
              type="submit"
              disabled={submitting || !isStep2Valid}
              className="flex-[2] bg-gold text-white py-4 font-semibold hover:bg-gold/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300 shadow-lg hover:shadow-xl uppercase tracking-wide flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Processing...
                </>
              ) : (
                <>
                  Proceed to Payment
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </>
              )}
            </button>
          </div>

          {/* Terms Notice */}
          <p className="text-center text-dark/60 text-xs">
            By proceeding, you agree to our{' '}
            <Link to="/terms" className="text-gold hover:text-gold/80 underline">terms and conditions</Link>.
          </p>
        </form>
      )}
    </div>
  );
};

export default HostawayBookingForm;
