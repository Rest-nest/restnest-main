'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { hostawayCheckoutUrl, hostawayDraftKey, readHostawayCheckoutAccess, readHostawayCheckoutStay, type Stay } from '@/lib/checkout/hostaway-browser'
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import HostawayCalendar from '@/components/HostawayCalendar'
import {
  formatDateLocal,
  getPriceCalculation,
  type PriceBreakdown,
} from '@/lib/hostaway-client'
import { trackBookingRedirect, trackPropertyInquiry } from '@/lib/analytics'

interface PropertyBookingFormProps {
  propertyId: string
  propertySlug: string
  propertyTitle: string
  hostawayConnected?: boolean
  hostawayListingId?: number | null
  defaultPrice?: number | null
  maxGuests?: number | null
  priceType?: 'night' | 'week' | 'month' | 'inquire'
}

export default function PropertyBookingForm({
  propertyId,
  propertySlug,
  propertyTitle,
  hostawayConnected,
  hostawayListingId,
  defaultPrice,
  maxGuests,
  priceType,
}: PropertyBookingFormProps) {
  const [mobileBookingOpen, setMobileBookingOpen] = useState(false)
  const [bookingStep, setBookingStep] = useState(1)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [priceLoading, setPriceLoading] = useState(false)
  const [checkInDate, setCheckInDate] = useState<Date | null>(null)
  const [checkOutDate, setCheckOutDate] = useState<Date | null>(null)
  const [guests, setGuests] = useState(1)
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [priceBreakdown, setPriceBreakdown] = useState<PriceBreakdown | null>(null)
  const [pricingError, setPricingError] = useState<string | null>(null)
  const [isDesktopViewport, setIsDesktopViewport] = useState(false)
  const [stagingCheckoutEnabled, setStagingCheckoutEnabled] = useState(false)
  const [hostawayCheckoutEnabled, setHostawayCheckoutEnabled] = useState(false)
  const propertyPath = `/properties/${encodeURIComponent(propertySlug)}`
  const formId = useId()
  const mobileBodyRef = useRef<HTMLDivElement | null>(null)
  const mobileTitleRef = useRef<HTMLHeadingElement | null>(null)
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

  const isInquiryPricing = priceType === 'inquire'
  const isHostawayBooking = !isInquiryPricing && Boolean(hostawayConnected && hostawayListingNumber)

  const nights = useMemo(() => {
    if (!checkInDate || !checkOutDate) return 0
    const diffDays = (Date.parse(formatDateLocal(checkOutDate)) - Date.parse(formatDateLocal(checkInDate))) / 86400000
    return diffDays > 0 ? diffDays : 0
  }, [checkInDate, checkOutDate])

  const fallbackTotalPrice = !isInquiryPricing && !isHostawayBooking && nights > 0 && defaultPrice ? defaultPrice * nights : 0
  const displayPrice = priceBreakdown?.totalPrice ?? fallbackTotalPrice
  const displayCurrency = priceBreakdown?.currency || 'CAD'
  const formattedTotal = displayPrice.toLocaleString('en-US', { style: 'currency', currency: displayCurrency, currencyDisplay: 'narrowSymbol' })

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)')
    const updateViewport = () => setIsDesktopViewport(mediaQuery.matches)

    updateViewport()
    mediaQuery.addEventListener('change', updateViewport)

    return () => mediaQuery.removeEventListener('change', updateViewport)
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/checkout/config', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : { staging: false })
      .then(result => {
        if (!active) return
        setStagingCheckoutEnabled(result.staging === true)
        setHostawayCheckoutEnabled(result.hostaway === true)
        if (result.hostaway !== true) return
        if (new URLSearchParams(window.location.search).get('booking') !== 'details') {
          if (!readHostawayCheckoutAccess(propertyPath)) return
          window.location.replace(hostawayCheckoutUrl(propertySlug))
          return
        }
        if (readHostawayCheckoutAccess(propertyPath)) return
        const stay = readHostawayCheckoutStay(propertyPath)
        if (!stay) return
        setCheckInDate(new Date(`${stay.checkIn}T00:00:00`))
        setCheckOutDate(new Date(`${stay.checkOut}T00:00:00`))
        setGuests(stay.guests)
        setGuestName(stay.name)
        setGuestEmail(stay.email)
        setGuestPhone(stay.phone)
        setBookingStep(2)
        if (!window.matchMedia('(min-width: 1024px)').matches) setMobileBookingOpen(true)
      })
      .catch(() => { if (active) setStagingCheckoutEnabled(false) })
    return () => { active = false }
  }, [propertyPath, propertySlug])

  useEffect(() => {
    if (!mobileBookingOpen || !mobileBodyRef.current) return
    mobileBodyRef.current.scrollTop = 0
    mobileTitleRef.current?.focus({ preventScroll: true })
  }, [bookingStep, mobileBookingOpen])

  useEffect(() => {
    if (!isDesktopViewport) return
    setMobileBookingOpen(false)
  }, [isDesktopViewport])

  useEffect(() => {
    if (!isHostawayBooking || !hostawayListingNumber || !checkInDate || !checkOutDate || nights <= 0) {
      setPriceBreakdown(null)
      setPricingError(null)
      setPriceLoading(false)
      return
    }

    let cancelled = false

    const fetchPricing = async () => {
      try {
        setPriceLoading(true)
        setPriceBreakdown(null)
        setPricingError(null)
        const pricing = await getPriceCalculation(
          hostawayListingNumber,
          formatDateLocal(checkInDate),
          formatDateLocal(checkOutDate),
          guests
        )

        if (!cancelled) {
          setPriceBreakdown(pricing)
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Error fetching Hostaway pricing:', error)
          setPriceBreakdown(null)
          setPricingError(
            error instanceof Error
              ? error.message
              : 'Hostaway could not calculate this stay. Please choose different dates or try again.'
          )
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
  }, [checkInDate, checkOutDate, guests, hostawayListingNumber, isHostawayBooking, nights])

  const getMinCheckOutDate = () => {
    if (!checkInDate) return today
    const minDate = new Date(checkInDate)
    minDate.setDate(minDate.getDate() + 1)
    return minDate
  }

  const canProceedToNextStep = () => {
    if (bookingStep === 1) {
      return Boolean(
        checkInDate
        && checkOutDate
        && nights > 0
        && (!isHostawayBooking || (!priceLoading && priceBreakdown && !pricingError))
      )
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
    setPricingError(null)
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
        if (!priceBreakdown || pricingError) {
          throw new Error('A valid Hostaway price is required before continuing to payment.')
        }

        if (!phone) {
          throw new Error('Please enter your phone number to continue to checkout.')
        }

        if (hostawayCheckoutEnabled) {
          const stay: Stay = { checkIn: bookingPayload.check_in_date, checkOut: bookingPayload.check_out_date, guests, name, email, phone }
          window.sessionStorage.setItem(hostawayDraftKey(propertyPath), JSON.stringify(stay))
          trackBookingRedirect(propertyTitle, propertyId)
          window.location.assign(hostawayCheckoutUrl(propertySlug))
          return
        }

        if (!stagingCheckoutEnabled) throw new Error('Checkout is temporarily unavailable. Please try again shortly.')
        sessionStorage.setItem(`restnest-staging-checkout-prefill:${propertyId}`, JSON.stringify({
          checkIn: bookingPayload.check_in_date,
          checkOut: bookingPayload.check_out_date,
          guests,
          name,
          email,
          phone,
          returnUrl: window.location.pathname,
        }))
        trackBookingRedirect(propertyTitle, propertyId)
        window.location.assign(`/booking/checkout?property=${encodeURIComponent(propertyId)}`)
        return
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
  const bookingSummaryLabel = isInquiryPricing
    ? 'Pricing on request'
    : defaultPrice
      ? `From $${defaultPrice.toLocaleString('en-US')}/night`
      : bookingTitle

  const bookingAction = (
    <button
      type="submit"
      form={formId}
      disabled={bookingStep === 1 ? !canProceedToNextStep() : submitting}
      className="flex min-h-11 w-full items-center justify-center gap-2 bg-gold px-3 py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-gold/90 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {bookingStep === 1 ? 'Continue to Contact Details' : submitting ? 'Processing...' : submitButtonLabel}
      {!submitting && <span aria-hidden="true">→</span>}
    </button>
  )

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
          id={formId}
          ref={bookingFormRef}
          onSubmit={(event) => {
            event.preventDefault()
            if (bookingStep === 1) handleNextStep()
            else if (!submitting) void handleBookingSubmit()
          }}
          className="space-y-4"
        >
          <input type="hidden" name="propertyId" value={propertyId} />

          {bookingStep === 1 && (
            <>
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
                    setPriceBreakdown(null)
                    setPricingError(null)
                    setGuests(parseInt(e.target.value, 10))
                    setErrorMessage(null)
                    setSuccessMessage(null)
                  }}
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:text-base max-lg:focus:ring-2 max-lg:focus:ring-gold/30 hover:border-gold/50 bg-white"
                  required
                >
                  {Array.from({ length: maxGuests || 1 }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      {num} {num === 1 ? 'guest' : 'guests'}
                    </option>
                  ))}
                </select>
              </div>
              <div className={isHostawayBooking ? '' : 'border border-gold/20 bg-gold/5 p-2.5 sm:p-4'}>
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
                      setPriceBreakdown(null)
                      setPricingError(null)
                      setCheckInDate(checkIn)
                      setCheckOutDate(checkOut)
                      setErrorMessage(null)
                      setSuccessMessage(null)
                    }}
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="check-in" className="block text-sm font-medium text-dark mb-2 max-lg:font-semibold max-lg:mb-2.5">
                        Check-In <span className="text-red-500">*</span>
                      </label>
                      <DatePicker
                        id="check-in"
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
                        className="w-full h-11 border-2 border-dark/20 px-3 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:text-base max-lg:focus:ring-2 max-lg:focus:ring-gold/30 hover:border-gold/50 bg-white"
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
                        id="check-out"
                        selected={checkOutDate}
                        onChange={(date) => {
                          setCheckOutDate(date)
                          setErrorMessage(null)
                          setSuccessMessage(null)
                        }}
                        minDate={getMinCheckOutDate()}
                        dateFormat="MMM dd, yyyy"
                        placeholderText={checkInDate ? 'Departure date' : 'Select arrival first'}
                        className="w-full h-11 border-2 border-dark/20 px-3 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:text-base max-lg:focus:ring-2 max-lg:focus:ring-gold/30 hover:border-gold/50 disabled:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 bg-white"
                        wrapperClassName="w-full"
                        disabled={!checkInDate}
                        required
                        autoComplete="off"
                      />
                    </div>
                  </div>
                )}

                {nights > 0 && (
                  <div className="bg-white border-2 border-gold/40 p-3 flex items-center justify-between animate-fadeIn max-lg:hidden mt-3">
                    <div className="flex items-center gap-2">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
                      </svg>
                      <span className="text-sm font-medium text-dark max-lg:text-base max-lg:font-semibold">
                        {nights} {nights === 1 ? 'Night' : 'Nights'}
                      </span>
                    </div>
                    <span className="text-sm font-semibold text-gold max-lg:text-lg max-lg:font-bold">
                      {isInquiryPricing
                        ? 'Pricing confirmed after inquiry'
                        : priceLoading
                          ? 'Calculating...'
                          : `${displayCurrency === 'CAD' ? 'CA$' : '$'}${displayPrice.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`}
                    </span>
                  </div>
                )}

                {priceBreakdown && (
                  <div className="mt-3 space-y-2 border-t border-gold/20 pt-3 text-sm text-dark/75 max-lg:hidden">
                    {priceBreakdown.components.map((component, index) => (
                      <div key={`${component.name || component.title}-${index}`} className="flex justify-between gap-4">
                        <span>{component.title}</span>
                        <span className="shrink-0">
                          {displayCurrency === 'CAD' ? 'CA$' : '$'}
                          {component.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {pricingError && (
                  <div className="mt-3 border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-700" role="alert">
                    {pricingError}
                  </div>
                )}
              </div>


              {errorMessage && (
                <div className="bg-red-50 border border-red-200 p-4 text-red-600 text-sm">
                  {errorMessage}
                </div>
              )}

              {isDesktopViewport && bookingAction}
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
                  <span className="font-semibold text-dark">{isInquiryPricing ? 'Pricing' : 'Total'}</span>
                  <span className="text-lg font-bold text-gold">
                    {isInquiryPricing
                      ? 'Confirmed after inquiry'
                      : `${displayCurrency === 'CAD' ? 'CA$' : '$'}${displayPrice.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`}
                  </span>
                </div>
                {isHostawayBooking && (
                  <p className="text-xs text-dark/50 text-right mt-1">Total calculated directly by Hostaway.</p>
                )}
              </div>

              <div>
                <label htmlFor="name" className="block text-sm font-medium text-dark mb-2">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  id="name"
                  name="name"
                  ref={guestNameRef}
                  value={guestName}
                  onChange={(e) => {
                    setGuestName(e.target.value)
                    setErrorMessage(null)
                  }}
                  placeholder="Enter your full name"
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:text-base max-lg:focus:ring-2 max-lg:focus:ring-gold/30 hover:border-gold/50"
                  required
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-dark mb-2">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  id="email"
                  name="email"
                  ref={guestEmailRef}
                  value={guestEmail}
                  onChange={(e) => {
                    setGuestEmail(e.target.value)
                    setErrorMessage(null)
                  }}
                  placeholder="your@email.com"
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:text-base max-lg:focus:ring-2 max-lg:focus:ring-gold/30 hover:border-gold/50"
                  required
                />
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-dark mb-2">
                  Phone Number {isHostawayBooking && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="tel"
                  autoComplete="tel"
                  id="phone"
                  name="phone"
                  ref={guestPhoneRef}
                  value={guestPhone}
                  onChange={(e) => {
                    setGuestPhone(e.target.value)
                    setErrorMessage(null)
                  }}
                  placeholder={isHostawayBooking ? '+1 (555) 000-0000' : '(optional)'}
                  className="w-full h-11 border-2 border-dark/20 px-4 py-2 focus:outline-none focus:border-gold transition-all text-sm lg:text-sm max-lg:text-base max-lg:focus:ring-2 max-lg:focus:ring-gold/30 hover:border-gold/50"
                  required={isHostawayBooking}
                />
              </div>

              {!isHostawayBooking && (
                <p className="border border-gold/20 bg-gold/5 p-3 text-sm text-dark/80">
                  Our concierge team will review your request and contact you to confirm availability.
                </p>
              )}

              {errorMessage && (
                <div className="bg-red-50 border border-red-200 p-4 text-red-600 text-sm">
                  {errorMessage}
                </div>
              )}

              {isDesktopViewport && bookingAction}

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
        <p className="text-xs font-semibold uppercase tracking-wider text-gold">{isInquiryPricing ? 'Pricing' : 'Starting from'}</p>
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
        <div className={`lg:hidden fixed inset-x-0 bottom-0 z-[90] border-t border-gold/20 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_rgba(0,0,0,0.08)] ${mobileBookingOpen ? 'opacity-0 pointer-events-none' : ''}`}>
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

      {!isDesktopViewport && (
        <Dialog open={mobileBookingOpen} onClose={setMobileBookingOpen} className="relative z-[95] lg:hidden">
          <div aria-hidden="true" className="fixed inset-0 bg-black/60" />
          <div className="fixed inset-0 flex items-end justify-center">
            <DialogPanel className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl">
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-dark/10 px-4 py-3">
                <div className="min-w-0">
                  {!successMessage && (
                    <p className="text-xs font-semibold text-dark/65">Step {bookingStep} of 2</p>
                  )}
                  <DialogTitle as="h2" ref={mobileTitleRef} tabIndex={-1} className="text-xl font-medium text-dark outline-none">
                    {successMessage ? bookingTitle : bookingStep === 1 ? 'Dates & guests' : 'Contact details'}
                  </DialogTitle>
                </div>
                <button
                  type="button"
                  aria-label="Close booking"
                  onClick={() => setMobileBookingOpen(false)}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-dark/5 text-xl text-dark hover:bg-dark/10"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>

              <div ref={mobileBodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
                {bookingContent}
              </div>

              {!successMessage && (
                <div className="shrink-0 border-t border-gold/20 bg-white px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                  {bookingStep === 1 && (!canProceedToNextStep() || displayPrice > 0) && (
                    <div className="mb-2 text-sm text-dark/75" aria-live="polite">
                      {canProceedToNextStep() ? (
                        <div className="flex items-baseline justify-between gap-2">
                          <span>{nights} {nights === 1 ? 'night' : 'nights'} · {guests} {guests === 1 ? 'guest' : 'guests'}</span>
                          <strong className="text-base text-dark">{formattedTotal} {displayCurrency}</strong>
                        </div>
                      ) : (
                        <p className="text-center text-xs">
                          {!checkInDate ? 'Choose your check-in date.' : !checkOutDate ? 'Choose your check-out date.' : pricingError ? 'Review the pricing message above.' : 'Checking the total for your stay.'}
                        </p>
                      )}
                    </div>
                  )}
                  {bookingAction}
                </div>
              )}
            </DialogPanel>
          </div>
        </Dialog>
      )}
    </>
  )
}
