'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import HostawayCalendar from '@/components/HostawayCalendar'
import CheckoutPreviewLink from '@/components/CheckoutPreviewLink'
import {
  createHostawayBooking,
  formatDateLocal,
  getPriceCalculation,
  type PriceBreakdown,
} from '@/lib/hostaway-client'
import { trackBookingRedirect, trackPropertyInquiry } from '@/lib/analytics'

interface PropertyBookingFormProps {
  propertyId: string
  propertyTitle: string
  hostawayConnected?: boolean
  hostawayListingId?: number | null
  defaultPrice?: number | null
  maxGuests?: number | null
  priceType?: 'night' | 'week' | 'month' | 'inquire'
}

export default function PropertyBookingForm({
  propertyId,
  propertyTitle,
  hostawayConnected,
  hostawayListingId,
  defaultPrice,
  maxGuests,
  priceType,
}: PropertyBookingFormProps) {
  if (priceType === 'inquire') return null
  const [mobileBookingOpen, setMobileBookingOpen] = useState(false)
  const [bookingStep, setBookingStep] = useState(1)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [priceLoading, setPriceLoading] = useState(false)
  const [calendarRefreshing, setCalendarRefreshing] = useState(false)
  const [checkInDate, setCheckInDate] = useState<Date | null>(null)
  const [checkOutDate, setCheckOutDate] = useState<Date | null>(null)
  const [guests, setGuests] = useState(1)
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [hostawayPricePerNight, setHostawayPricePerNight] = useState(defaultPrice || 0)
  const [priceBreakdown, setPriceBreakdown] = useState<PriceBreakdown | null>(null)
  const [isDesktopViewport, setIsDesktopViewport] = useState(false)
  const bookingFormRef = useRef<HTMLFormElement | null>(null)
  const guestNameRef = useRef<HTMLInputElement | null>(null)
  const guestEmailRef = useRef<HTMLInputElement | null>(null)
  const guestPhoneRef = useRef<HTMLInputElement | null>(null)

  const today = useMemo(() => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    return date
  }, [])

  const hostawayListingNumber = useMemo(() => {
    if (!hostawayListingId) return null
    const parsed = Number(hostawayListingId)
    return Number.isFinite(parsed) ? parsed : null
  }, [hostawayListingId])

  const isHostawayBooking = Boolean(hostawayConnected && hostawayListingNumber)

  const nights = useMemo(() => {
    if (!checkInDate || !checkOutDate) return 0
    const diffTime = checkOutDate.getTime() - checkInDate.getTime()
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
    return diffDays > 0 ? diffDays : 0
  }, [checkInDate, checkOutDate])

  const fallbackTotalPrice = nights > 0 && defaultPrice ? defaultPrice * nights : 0
  const displayPrice = priceBreakdown?.totalPrice ?? fallbackTotalPrice
  const displayCurrency = priceBreakdown?.currency || 'CAD'

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)')
    const updateViewport = () => setIsDesktopViewport(mediaQuery.matches)

    updateViewport()
    mediaQuery.addEventListener('change', updateViewport)

    return () => mediaQuery.removeEventListener('change', updateViewport)
  }, [])

  useEffect(() => {
    if (!isDesktopViewport) return
    setMobileBookingOpen(false)
  }, [isDesktopViewport])

  useEffect(() => {
    if (!isHostawayBooking || !hostawayListingNumber || !checkInDate || !checkOutDate || nights <= 0) {
      setPriceBreakdown(null)
      setPriceLoading(false)
      return
    }

    let cancelled = false

    const fetchPricing = async () => {
      try {
        setPriceLoading(true)
        const pricing = await getPriceCalculation(
          hostawayListingNumber,
          formatDateLocal(checkInDate),
          formatDateLocal(checkOutDate),
          guests,
          hostawayPricePerNight || defaultPrice || 0
        )

        if (!cancelled) {
          setPriceBreakdown(pricing)
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Error fetching Hostaway pricing:', error)
          setPriceBreakdown(null)
        }
      } finally {
        if (!cancelled) {
          setPriceLoading(false)
        }
      }
    }

    fetchPricing()

    return () => {
      cancelled = true
    }
  }, [checkInDate, checkOutDate, defaultPrice, guests, hostawayListingNumber, hostawayPricePerNight, isHostawayBooking, nights])

  const getMinCheckOutDate = () => {
    if (!checkInDate) return today
    const minDate = new Date(checkInDate)
    minDate.setDate(minDate.getDate() + 1)
    return minDate
  }

  const canProceedToNextStep = () => {
    if (bookingStep === 1) {
      return Boolean(checkInDate && checkOutDate && nights > 0 && (!isHostawayBooking || (!priceLoading && !calendarRefreshing)))
    }
    return true
  }

  const resetFormState = (form?: HTMLFormElement) => {
    form?.reset()
    setCheckInDate(null)
    setCheckOutDate(null)
    setGuests(1)
    setGuestName('')
    setGuestEmail('')
    setGuestPhone('')
    setBookingStep(1)
    setPriceBreakdown(null)
    setHostawayPricePerNight(defaultPrice || 0)
    setErrorMessage(null)
  }

  const handleNextStep = () => {
    setErrorMessage(null)
    setSuccessMessage(null)

    if (canProceedToNextStep() && bookingStep < 2) {
      setBookingStep(bookingStep + 1)
    }
  }

  const handlePrevStep = () => {
    setErrorMessage(null)
    if (bookingStep > 1) {
      setBookingStep(bookingStep - 1)
    }
  }

  const saveInquiry = async (payload: Record<string, unknown>) => {
    const response = await fetch('/api/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      throw new Error('Failed to save inquiry')
    }

    return response.json()
  }

  const handleBookingSubmit = async () => {
    setSubmitting(true)
    setErrorMessage(null)
    setSuccessMessage(null)

    const form = bookingFormRef.current
    if (!form) {
      setSubmitting(false)
      setErrorMessage('Booking form is not ready yet. Please try again.')
      return
    }
    const formData = new FormData(form)
    const name = (guestNameRef.current?.value || guestName || (formData.get('name') as string) || '').trim()
    const email = (guestEmailRef.current?.value || guestEmail || (formData.get('email') as string) || '').trim()
    const phone = (guestPhoneRef.current?.value || guestPhone || (formData.get('phone') as string) || '').trim()

    const bookingPayload = {
      type: 'booking',
      name,
      email,
      phone: phone || null,
      check_in_date: checkInDate ? formatDateLocal(checkInDate) : '',
      check_out_date: checkOutDate ? formatDateLocal(checkOutDate) : '',
      guests,
      property_id: propertyId,
      status: 'inquiry',
    }

    try {
      if (!name || !email) {
        throw new Error('Please complete your contact details.')
      }

      if (!checkInDate || !checkOutDate || nights <= 0) {
        throw new Error('Please select valid stay dates.')
      }

      if (isHostawayBooking && hostawayListingNumber) {
        if (!phone) {
          throw new Error('Please enter your phone number to continue to checkout.')
        }

        const activePrice =
          priceBreakdown ||
          ({
            basePrice: fallbackTotalPrice,
            cleaningFee: 0,
            taxAmount: 0,
            totalPrice: fallbackTotalPrice,
            currency: 'CAD',
            nights,
            pricePerNight: defaultPrice || 0,
          } satisfies PriceBreakdown)

        const bookingResult = await createHostawayBooking({
          listingId: hostawayListingNumber,
          checkIn: bookingPayload.check_in_date,
          checkOut: bookingPayload.check_out_date,
          guests,
          guestName: name,
          guestEmail: email,
          guestPhone: phone,
          basePrice: activePrice.basePrice,
          cleaningFee: activePrice.cleaningFee,
          taxAmount: activePrice.taxAmount,
          totalPrice: activePrice.totalPrice,
          currency: activePrice.currency,
        })

        await saveInquiry({
          ...bookingPayload,
          message: `Hostaway booking initiated. Reservation: ${bookingResult.reservationId}. Base Price: ${activePrice.basePrice} ${activePrice.currency}.`,
        })

        trackBookingRedirect(propertyTitle, propertyId)
        window.open(bookingResult.checkoutUrl, '_blank', 'noopener,noreferrer')

        resetFormState(form)
        setSuccessMessage(
          'Booking created successfully. The secure Hostaway payment portal has opened in a new tab.'
        )
      } else {
        await saveInquiry({
          ...bookingPayload,
          message: null,
        })

        trackPropertyInquiry(propertyTitle, propertyId)

        resetFormState(form)
        setSuccessMessage(
          `Thank you for your interest in ${propertyTitle}. Our concierge team will respond within 24 hours.`
        )

        const confirmationUrl = `/booking/confirmation?property=${encodeURIComponent(propertyTitle)}`
        window.open(confirmationUrl, '_blank', 'noopener,noreferrer')
      }
    } catch (error) {
      console.error('Error submitting booking:', error)
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'There was an issue submitting your booking request. Please try again.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  const bookingTitle = isHostawayBooking ? 'Book Instantly' : 'Request to Book'
  const bookingSubtitle = isHostawayBooking
    ? 'Choose your dates and we’ll take you to secure checkout.'
    : "Start planning your luxury escape. We'll respond within 24 hours."

  const successHeading = isHostawayBooking ? 'Booking Started' : 'Request Received'
  const submitButtonLabel = isHostawayBooking ? 'Proceed to Payment' : 'Submit Booking Request'
  const mobileButtonLabel = isHostawayBooking ? 'Book Now' : 'Request to Book'
  const bookingSummaryLabel = defaultPrice ? `From $${defaultPrice.toLocaleString('en-US')}/night` : bookingTitle

  const bookingContent = (
    <div
      id="booking-section"
      className="border-2 border-dark/10 bg-white p-4 shadow-lg max-lg:border-0 max-lg:p-0 max-lg:shadow-none md:p-6"
    >
      <div className="mb-4 border-b border-dark/10 pb-3 max-lg:hidden md:pb-4">
        <h3 className="text-2xl md:text-3xl font-light mb-2 text-dark">{bookingTitle}</h3>
        <p className="text-dark/60 text-sm leading-relaxed">{bookingSubtitle}</p>

        {!successMessage && (
          <div className="mt-4 flex items-center justify-center gap-2 max-lg:bg-gold/5 max-lg:px-5 max-lg:py-4 max-lg:border-b max-lg:border-gold/10">
            <div className="flex items-center gap-2">
              <div className={`flex items-center justify-center w-8 h-8 border-2 transition-all max-lg:w-10 max-lg:h-10 max-lg:rounded-full ${bookingStep >= 1 ? 'bg-gold border-gold text-white' : 'border-dark/20 text-dark/40 bg-white'}`}>
                <span className="text-xs font-semibold">1</span>
              </div>
              <span className={`text-xs font-medium ${bookingStep >= 1 ? 'text-dark' : 'text-dark/40'}`}>Dates</span>
            </div>
            <div className={`h-px w-8 max-lg:w-12 ${bookingStep >= 2 ? 'bg-gold' : 'bg-dark/20'}`} />
            <div className="flex items-center gap-2">
              <div className={`flex items-center justify-center w-8 h-8 border-2 transition-all max-lg:w-10 max-lg:h-10 max-lg:rounded-full ${bookingStep >= 2 ? 'bg-gold border-gold text-white' : 'border-dark/20 text-dark/40 bg-white'}`}>
                <span className="text-xs font-semibold">2</span>
              </div>
              <span className={`text-xs font-medium ${bookingStep >= 2 ? 'text-dark' : 'text-dark/40'}`}>Details</span>
            </div>
          </div>
        )}
      </div>

      {isHostawayBooking && <CheckoutPreviewLink propertyId={propertyId} />}
      {successMessage ? (
        <div className="animate-fadeIn py-8 text-center">
          <div className="w-20 h-20 mx-auto mb-6 bg-green-50 flex items-center justify-center border-4 border-green-100">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h3 className="text-2xl font-medium mb-3 text-dark">{successHeading}</h3>
          <p className="text-dark/70 mb-6 leading-relaxed">{successMessage}</p>
          <button
            onClick={() => setSuccessMessage(null)}
            className="px-8 py-3 bg-gold text-white hover:bg-opacity-90 transition-all duration-300 font-medium"
          >
            Start Another Booking
          </button>
        </div>
      ) : (
        <form
          ref={bookingFormRef}
          onSubmit={(e) => e.preventDefault()}
          className="space-y-4"
        >
          <input type="hidden" name="propertyId" value={propertyId} />

          {bookingStep === 1 && (
            <>
              <div className="bg-gold/5 border border-gold/20 p-4 mb-5 max-lg:bg-gradient-to-br max-lg:from-gold/5 max-lg:to-gold/10 max-lg:p-5 max-lg:rounded-2xl">
                <p className="text-xs font-semibold text-gold uppercase tracking-wide mb-3 flex items-center gap-1">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                  </svg>
                  Your Stay Dates
                </p>
                {isHostawayBooking && hostawayListingNumber ? (
                  <HostawayCalendar
                    listingId={hostawayListingNumber}
                    defaultPrice={defaultPrice || 0}
                    externalCheckIn={checkInDate}
                    externalCheckOut={checkOutDate}
                    onDateSelect={(checkIn, checkOut) => {
                      setCheckInDate(checkIn)
                      setCheckOutDate(checkOut)
                      setErrorMessage(null)
                      setSuccessMessage(null)
                    }}
                    onPriceUpdate={(pricePerNight) => {
                      setHostawayPricePerNight(pricePerNight)
                    }}
                    onRefreshChange={setCalendarRefreshing}
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="check-in" className="block text-sm font-medium text-dark mb-2 max-lg:font-semibold max-lg:mb-2.5">
                        Check-In <span className="text-red-500">*</span>
                      </label>
                      <DatePicker
                        selected={checkInDate}
                        onChange={(date) => {
                          setCheckInDate(date)
                          setErrorMessage(null)
                          setSuccessMessage(null)
                          if (checkOutDate && date && date >= checkOutDate) {
                            setCheckOutDate(null)
                          }
                        }}
                        minDate={today}
                        dateFormat="MMM dd, yyyy"
                        placeholderText="Arrival date"
                        className="w-full h-11 border-2 border-dark/20 px-3 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:h-14 max-lg:px-4 max-lg:py-3 max-lg:text-base max-lg:rounded-lg max-lg:font-medium max-lg:focus:ring-4 max-lg:focus:ring-gold/10 hover:border-gold/50 bg-white"
                        wrapperClassName="w-full"
                        required
                        autoComplete="off"
                      />
                    </div>
                    <div>
                      <label htmlFor="check-out" className="block text-sm font-medium text-dark mb-2 max-lg:font-semibold max-lg:mb-2.5">
                        Check-Out <span className="text-red-500">*</span>
                      </label>
                      <DatePicker
                        selected={checkOutDate}
                        onChange={(date) => {
                          setCheckOutDate(date)
                          setErrorMessage(null)
                          setSuccessMessage(null)
                        }}
                        minDate={getMinCheckOutDate()}
                        dateFormat="MMM dd, yyyy"
                        placeholderText={checkInDate ? 'Departure date' : 'Select arrival first'}
                        className="w-full h-11 border-2 border-dark/20 px-3 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:h-14 max-lg:px-4 max-lg:py-3 max-lg:text-base max-lg:rounded-lg max-lg:font-medium max-lg:focus:ring-4 max-lg:focus:ring-gold/10 hover:border-gold/50 disabled:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 bg-white"
                        wrapperClassName="w-full"
                        disabled={!checkInDate}
                        required
                        autoComplete="off"
                      />
                    </div>
                  </div>
                )}

                {nights > 0 && (
                  <div className="bg-white border-2 border-gold/40 p-3 flex items-center justify-between animate-fadeIn max-lg:rounded-lg max-lg:p-4 max-lg:shadow-sm mt-3">
                    <div className="flex items-center gap-2">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
                      </svg>
                      <span className="text-sm font-medium text-dark max-lg:text-base max-lg:font-semibold">
                        {nights} {nights === 1 ? 'Night' : 'Nights'}
                      </span>
                    </div>
                    <span className="text-sm font-semibold text-gold max-lg:text-lg max-lg:font-bold">
                      {priceLoading || calendarRefreshing ? 'Calculating...' : `${displayCurrency === 'CAD' ? 'CA$' : '$'}${displayPrice.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`}
                    </span>
                  </div>
                )}

                {priceBreakdown && (
                  <div className="mt-3 space-y-2 border-t border-gold/20 pt-3 text-sm text-dark/75">
                    <div className="flex justify-between">
                      <span>{displayCurrency === 'CAD' ? 'CA$' : '$'}{(priceBreakdown.pricePerNight || defaultPrice || 0).toLocaleString('en-US')} × {nights} night{nights > 1 ? 's' : ''}</span>
                      <span>{displayCurrency === 'CAD' ? 'CA$' : '$'}{priceBreakdown.basePrice.toLocaleString('en-US')}</span>
                    </div>
                    {priceBreakdown.cleaningFee > 0 && (
                      <div className="flex justify-between">
                        <span>Cleaning fee</span>
                        <span>{displayCurrency === 'CAD' ? 'CA$' : '$'}{priceBreakdown.cleaningFee.toLocaleString('en-US')}</span>
                      </div>
                    )}
                    {priceBreakdown.taxAmount > 0 && (
                      <div className="flex justify-between">
                        <span>Taxes</span>
                        <span>{displayCurrency === 'CAD' ? 'CA$' : '$'}{priceBreakdown.taxAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="guests" className="block text-sm font-semibold text-dark mb-2.5 flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                  </svg>
                  Number of Guests <span className="text-red-500">*</span>
                </label>
                <select
                  id="guests"
                  name="guests"
                  value={guests}
                  onChange={(e) => {
                    setGuests(parseInt(e.target.value, 10))
                    setErrorMessage(null)
                    setSuccessMessage(null)
                  }}
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:h-14 max-lg:px-4 max-lg:py-3 max-lg:text-base max-lg:rounded-lg max-lg:font-medium max-lg:focus:ring-4 max-lg:focus:ring-gold/10 hover:border-gold/50 bg-white"
                  required
                >
                  {Array.from({ length: maxGuests || 1 }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      {num} {num === 1 ? 'guest' : 'guests'}
                    </option>
                  ))}
                </select>
              </div>

              {errorMessage && (
                <div className="bg-red-50 border border-red-200 p-4 text-red-600 text-sm">
                  {errorMessage}
                </div>
              )}

              <button
                type="button"
                onClick={handleNextStep}
                disabled={!canProceedToNextStep()}
                className="w-full bg-gold hover:bg-gold/90 text-white py-4 transition-all duration-300 text-sm font-semibold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl uppercase flex items-center justify-center gap-2 max-lg:rounded-lg max-lg:bg-gradient-to-r max-lg:from-gold max-lg:to-gold/90 max-lg:py-5 max-lg:text-base max-lg:font-bold max-lg:shadow-xl max-lg:active:scale-[0.98]"
              >
                Continue to Contact Details
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                </svg>
              </button>
            </>
          )}

          {bookingStep === 2 && (
            <>
              <button
                type="button"
                onClick={handlePrevStep}
                className="text-sm text-dark/60 hover:text-gold mb-4 flex items-center gap-1 transition-colors max-lg:font-medium"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                </svg>
                Back to date selection
              </button>

              <div className="bg-dark/5 border border-dark/10 p-4">
                <div className="flex justify-between items-center mb-2 text-sm text-dark/70">
                  <span>
                    {checkInDate?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - {checkOutDate?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                  <span>
                    {nights} night{nights > 1 ? 's' : ''} • {guests} guest{guests > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-dark">Total</span>
                  <span className="text-lg font-bold text-gold">
                    {displayCurrency === 'CAD' ? 'CA$' : '$'}{displayPrice.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                  </span>
                </div>
                {isHostawayBooking && (
                  <p className="text-xs text-dark/50 text-right mt-1">Taxes and fees reflect Hostaway pricing when available.</p>
                )}
              </div>

              <div>
                <label htmlFor="name" className="block text-sm font-medium text-dark mb-2">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  ref={guestNameRef}
                  value={guestName}
                  onChange={(e) => {
                    setGuestName(e.target.value)
                    setErrorMessage(null)
                  }}
                  placeholder="Enter your full name"
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:h-14 max-lg:px-4 max-lg:py-3 max-lg:text-base max-lg:rounded-lg max-lg:font-medium max-lg:focus:ring-4 max-lg:focus:ring-gold/10 hover:border-gold/50"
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
                  ref={guestEmailRef}
                  value={guestEmail}
                  onChange={(e) => {
                    setGuestEmail(e.target.value)
                    setErrorMessage(null)
                  }}
                  placeholder="your@email.com"
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:h-14 max-lg:px-4 max-lg:py-3 max-lg:text-base max-lg:rounded-lg max-lg:font-medium max-lg:focus:ring-4 max-lg:focus:ring-gold/10 hover:border-gold/50"
                  required
                />
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-dark mb-2">
                  Phone Number {isHostawayBooking && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="tel"
                  id="phone"
                  name="phone"
                  ref={guestPhoneRef}
                  value={guestPhone}
                  onChange={(e) => {
                    setGuestPhone(e.target.value)
                    setErrorMessage(null)
                  }}
                  placeholder={isHostawayBooking ? '+1 (555) 000-0000' : '(optional)'}
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:h-14 max-lg:px-4 max-lg:py-3 max-lg:text-base max-lg:rounded-lg max-lg:font-medium max-lg:focus:ring-4 max-lg:focus:ring-gold/10 hover:border-gold/50"
                  required={isHostawayBooking}
                />
              </div>

              {isHostawayBooking ? (
                <div className="bg-blue-50 border border-blue-200 p-4 text-sm">
                  <div className="flex items-start gap-3">
                    <svg className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    <div>
                      <p className="font-semibold text-blue-900 mb-1">Secure payment</p>
                      <p className="text-blue-700">You’ll be redirected to Hostaway’s secure guest portal to complete your booking.</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-gold/10 border border-gold/20 p-4 text-sm text-dark/80">
                  Our concierge team will review your request and contact you to confirm availability and details.
                </div>
              )}

              {errorMessage && (
                <div className="bg-red-50 border border-red-200 p-4 text-red-600 text-sm">
                  {errorMessage}
                </div>
              )}

              <button
                type="button"
                onClick={handleBookingSubmit}
                disabled={submitting}
                className="w-full bg-gold hover:bg-gold/90 text-white py-4 transition-all duration-300 text-sm font-semibold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl uppercase max-lg:rounded-lg max-lg:bg-gradient-to-r max-lg:from-gold max-lg:to-gold/90 max-lg:py-5 max-lg:text-base max-lg:font-bold max-lg:shadow-xl max-lg:active:scale-[0.98]"
              >
                {submitting ? 'Processing...' : submitButtonLabel}
              </button>

              <p className="text-xs text-dark/50 text-center leading-relaxed">
                By submitting this form, you agree to our Terms of Service and Privacy Policy.
              </p>
            </>
          )}
        </form>
      )}
    </div>
  )

  const desktopBookingFallback = (
    <div
      id="booking-section"
      className="border-2 border-dark/10 bg-white p-4 shadow-lg md:p-6"
    >
      <h3 className="text-2xl md:text-3xl font-light text-dark">{bookingTitle}</h3>
      <p className="mt-2 text-sm leading-relaxed text-dark/60">{bookingSubtitle}</p>
      <div className="mt-6 border-t border-dark/10 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-gold">Starting from</p>
        <p className="mt-1 text-2xl font-semibold text-dark">{bookingSummaryLabel}</p>
      </div>
    </div>
  )

  return (
    <>
      <div className="hidden lg:block lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
        {isDesktopViewport ? bookingContent : desktopBookingFallback}
      </div>

      {!isDesktopViewport && (
        <div className="lg:hidden fixed inset-x-0 bottom-0 z-[90] border-t border-gold/20 bg-white p-4 shadow-[0_-10px_30px_rgba(0,0,0,0.08)]">
          <button
            type="button"
            onClick={() => setMobileBookingOpen(true)}
            className="relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-md bg-gradient-to-r from-gold to-gold/90 px-5 py-4 text-white shadow-xl transition-all duration-300 active:scale-[0.98]"
          >
            <span className="relative z-10 text-sm font-bold uppercase tracking-wider">{mobileButtonLabel}</span>
            <span className="relative z-10 flex items-center gap-2 text-sm font-medium normal-case">
              {bookingSummaryLabel}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
              </svg>
            </span>
            <div className="absolute inset-0 bg-gradient-to-r from-gold/0 via-white/20 to-gold/0 opacity-0 transition-opacity duration-500 hover:opacity-100" />
          </button>
        </div>
      )}

      {!isDesktopViewport && mobileBookingOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/60">
          <div className="absolute inset-0" onClick={() => setMobileBookingOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-fadeIn z-20">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gold/10 bg-gradient-to-b from-white to-white/95 px-5 py-5">
              <div className="min-w-0 pr-4">
                <h3 className="truncate text-xl font-bold text-dark">{bookingTitle}</h3>
                <p className="text-sm text-dark/60">{propertyTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileBookingOpen(false)}
                className="rounded-full bg-dark/5 p-3 text-dark transition-colors hover:bg-dark/10 active:scale-95"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="h-5 w-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="max-h-[calc(85vh-88px)] overflow-y-auto p-5 pb-28">
              {bookingContent}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
