'use client'

import { useState, useEffect } from 'react'
import Image from '@/components/OptimizedImage'

export default function DiscountPopup() {
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showSuccess, setShowSuccess] = useState(false)
  const [showError, setShowError] = useState(false)

  useEffect(() => {
    // Popup is disabled (returns early as in the original)
    return

    // Original code below (never executed)
    /*
    if (sessionStorage.getItem('popupShown')) {
      return;
    }

    let scrollCount = 0;
    let timeOnPage = 0;

    const handleScroll = () => {
      scrollCount++;
      if (scrollCount > 3 && timeOnPage > 30) {
        setIsVisible(true);
        sessionStorage.setItem('popupShown', 'true');
      }
    };

    const timer = setInterval(() => {
      timeOnPage++;
      if (scrollCount > 3 && timeOnPage > 30) {
        setIsVisible(true);
        sessionStorage.setItem('popupShown', 'true');
        clearInterval(timer);
      }
    }, 1000);

    const handleMouseLeave = (e: MouseEvent) => {
      if (e.clientY <= 0) {
        setIsVisible(true);
        sessionStorage.setItem('popupShown', 'true');
      }
    };

    window.addEventListener('scroll', handleScroll);
    document.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('mouseleave', handleMouseLeave);
      clearInterval(timer);
    };
    */
  }, [])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    e.stopPropagation()

    if (isSubmitting) return

    setIsSubmitting(true)
    setShowSuccess(false)
    setShowError(false)

    const formData = new FormData(e.currentTarget)
    const email = formData.get('email') as string

    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

      if (!supabaseUrl || !supabaseAnonKey) {
        throw new Error('Missing Supabase configuration')
      }

      const response = await fetch(`${supabaseUrl}/rest/v1/subscribers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          email: email,
          source: 'discount-popup',
          status: 'active'
        })
      })

      if (response.ok) {
        setShowSuccess(true)
        ;(e.target as HTMLFormElement).reset()
        setTimeout(() => setIsVisible(false), 3000)
      } else {
        setShowError(true)
        const errorText = await response.text()
        console.error('Form submission error:', errorText)
      }
    } catch (error) {
      setShowError(true)
      console.error('Form submission error:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isVisible) return null

  return (
    <div id="discount-popup" className="fixed inset-0 z-[100]">
      {/* Overlay */}
      <div className="absolute inset-0 bg-dark/80 backdrop-blur-sm" />

      {/* Popup Content */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-lg bg-white shadow-2xl">
        {/* Background Image */}
        <div className="absolute inset-0 -z-10">
          <Image
            src="/hero.avif"
            alt="Luxury property background"
            fill
            sizes="90vw"
            className="object-cover opacity-20"
          />
        </div>

        {/* Close Button */}
        <button
          onClick={() => setIsVisible(false)}
          className="absolute top-4 right-4 text-dark/60 hover:text-dark transition-colors"
          aria-label="Close popup"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="1.5"
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        {/* Content */}
        <div className="p-8 md:p-12" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
          {/* Discount Badge */}
          <div className="bg-gold text-white text-sm uppercase tracking-wider py-1 px-3 inline-block mb-6">
            Limited Time Offer
          </div>

          <h2 className="text-4xl md:text-5xl font-light mb-4">
            Save up to <span className="text-gold">70%</span>
          </h2>

          <p className="text-dark/80 text-lg mb-6">
            Exclusive spontaneous travel deals on luxury stays across British Columbia. Book within the next 48 hours for
            last-minute getaways at incredible prices.
          </p>

          <p className="text-dark/70 mb-8">
            Subscribe now and get instant access to member-only flash deals, plus receive personalized luxury travel
            recommendations tailored to your preferences.
          </p>

          <h3 className="text-xl font-light mb-6">Ready to unlock premium savings?</h3>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <input
                type="email"
                name="email"
                placeholder="Enter your email address"
                className="w-full border border-dark/20 p-4 focus:outline-none focus:border-gold transition-colors"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-gold text-white py-4 hover:bg-opacity-90 transition-all duration-300"
            >
              {isSubmitting ? 'PROCESSING...' : 'UNLOCK 70% DISCOUNT'}
            </button>

            {/* Form Status Messages */}
            {(showSuccess || showError) && (
              <div>
                {showSuccess && (
                  <div className="text-green-600 text-center py-2">
                    Thank you! Your discount has been unlocked. Check your email.
                  </div>
                )}
                {showError && (
                  <div className="text-red-600 text-center py-2">
                    Sorry, there was an error. Please try again later.
                  </div>
                )}
              </div>
            )}

            <p className="text-dark/50 text-sm text-center">
              By subscribing, you agree to receive marketing communications from us. You can unsubscribe at any time.
            </p>
          </form>
        </div>
      </div>
    </div>
  )
}
