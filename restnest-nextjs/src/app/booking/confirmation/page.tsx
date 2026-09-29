import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Booking Request Received | RestNest Luxury Rentals',
  description: 'Your booking request has been received. Our concierge team will contact you shortly to confirm availability and finalize details.',
}

interface BookingConfirmationPageProps {
  searchParams?: Promise<{
    property?: string
    propertyName?: string
  }>
}

export default async function BookingConfirmationPage({ searchParams }: BookingConfirmationPageProps) {
  const params = searchParams ? await searchParams : undefined
  const propertyName = params?.propertyName || params?.property || 'your selected property'

  return (
    <main className="min-h-[70vh]">
      <div className="bg-gradient-to-br from-green-50 via-green-50/30 to-white py-16 md:py-24">
        <div className="container mx-auto px-4 text-center">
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

          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-4 text-dark">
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

      <div className="py-12 md:py-16">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-2xl font-light mb-8 text-dark">Ready to Explore More?</h2>

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                href="/properties"
                className="inline-flex items-center justify-center gap-2 px-10 py-4 bg-gold text-white hover:bg-gold/90 transition-all duration-300 font-medium uppercase tracking-wide shadow-lg hover:shadow-xl text-lg"
              >
                Browse All Properties
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center justify-center gap-2 px-10 py-4 border-2 border-gold text-gold hover:bg-gold hover:text-white transition-all duration-300 font-medium uppercase tracking-wide text-lg"
              >
                Contact Our Team
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-dark py-12">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-white/80 mb-6 text-lg">Need assistance? We&apos;re here to help.</p>
            <div className="flex flex-wrap items-center justify-center gap-6 text-white">
              <a
                href="mailto:info@restnest.ca"
                className="inline-flex items-center gap-2 text-gold hover:text-gold/80 transition-colors"
              >
                info@restnest.ca
              </a>
              <span className="text-white/30">|</span>
              <a
                href="tel:7788584942"
                className="inline-flex items-center gap-2 text-gold hover:text-gold/80 transition-colors"
              >
                778-858-4942
              </a>
            </div>
            <p className="text-white/50 text-sm mt-4">Available 7 days a week, 9 AM - 9 PM PST</p>
          </div>
        </div>
      </div>
    </main>
  )
}
