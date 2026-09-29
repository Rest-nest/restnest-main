'use client'

import Link from 'next/link'
import { useState } from 'react'

const faqs = [
  {
    question: 'How do I make a reservation?',
    answer: 'You can make a reservation by browsing our properties and clicking the "Book Now" button, or by contacting us directly at info@restnest.ca or calling 778-858-3333. Our team will guide you through the booking process and answer any questions.',
  },
  {
    question: 'What is your cancellation policy?',
    answer: 'Cancellation policies vary by property. Generally, cancellations made 30+ days prior to arrival receive a full refund, 14-30 days receive 50% refund, and less than 14 days are non-refundable. Specific property policies are listed on each property page.',
  },
  {
    question: 'Are pets allowed?',
    answer: 'Some of our properties are pet-friendly. Please check individual property listings or contact us to find pet-friendly accommodations. Additional fees may apply for pets.',
  },
  {
    question: 'What amenities are included?',
    answer: 'All our properties include luxury linens, towels, basic toiletries, fully equipped kitchens, WiFi, and more. Many properties also feature hot tubs, fireplaces, stunning views, and other premium amenities.',
  },
  {
    question: 'Is there a minimum stay requirement?',
    answer: 'Most properties have a 2-3 night minimum stay, with longer minimums during holidays and peak seasons. Some properties require weekly or monthly rentals. Check individual property pages for specific requirements.',
  },
  {
    question: 'Do you offer concierge services?',
    answer: 'Yes! We offer comprehensive concierge services including pre-arrival grocery stocking, private chef services, activity planning, transportation arrangements, and more. Contact us to customize your stay.',
  },
  {
    question: 'How do I check in?',
    answer: 'Check-in procedures vary by property. Most properties offer keyless entry or lockbox access. Detailed check-in instructions, including parking information and WiFi details, are sent 7 days before your arrival.',
  },
  {
    question: 'What is your payment policy?',
    answer: 'We accept major credit cards. A 50% deposit is required to confirm your reservation, with the remaining balance due 30 days prior to arrival. For bookings within 30 days, full payment is required at booking.',
  },
]

export default function FAQPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  const toggleFAQ = (index: number) => {
    setOpenIndex(openIndex === index ? null : index)
  }

  return (
    <>
      {/* Hero Section */}
      <section className="bg-gradient-to-br from-dark to-gray-900 text-white py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-5xl md:text-6xl font-serif mb-6">Frequently Asked Questions</h1>
          <p className="text-xl text-gray-300 max-w-3xl mx-auto">
            Find answers to common questions about our properties, booking process, and policies
          </p>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="py-16 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="space-y-4">
            {faqs.map((faq, index) => (
              <div key={index} className="border border-gray-200 rounded-lg overflow-hidden">
                <button
                  onClick={() => toggleFAQ(index)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between bg-white hover:bg-gray-50 transition-colors"
                >
                  <span className="text-lg font-semibold text-dark">{faq.question}</span>
                  <svg
                    className={`w-5 h-5 text-gold transition-transform ${
                      openIndex === index ? 'rotate-180' : ''
                    }`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {openIndex === index && (
                  <div className="px-6 py-4 bg-gray-50">
                    <p className="text-gray-700">{faq.answer}</p>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Contact CTA */}
          <div className="mt-12 text-center p-8 bg-gold/10 rounded-lg">
            <h2 className="text-2xl font-serif text-dark mb-4">Can&apos;t Find Your Answer?</h2>
            <p className="text-gray-600 mb-6">
              Our team is here to help. Contact us with any questions you have.
            </p>
            <Link
              href="/contact"
              className="inline-block bg-gold text-white px-8 py-3 rounded-lg font-medium hover:bg-opacity-90 transition-colors"
            >
              Contact Us
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
