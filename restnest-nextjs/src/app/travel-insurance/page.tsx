import Link from 'next/link'
import Image from '@/components/OptimizedImage'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/travel-insurance', {
    title: 'Travel Insurance | RestNest Luxury Properties',
    description:
      'Comprehensive travel insurance options for your RestNest vacation rental. Protect your booking with flexible coverage plans tailored for luxury travel.',
    keywords:
      'travel insurance, vacation protection, trip cancellation insurance, luxury travel insurance',
    image:
      'https://images.unsplash.com/photo-1516738901171-8eb4fc13bd20?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80',
  })
}

const policyHighlights = [
  {
    title: 'Rental Coverage',
    description: 'Up to $100,000 reimbursement for rental costs.',
    path: 'M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 01-.75.75h-.75m-6-1.5H2.25m19.5 0v.75c0 .414-.336.75-.75.75h-.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 01-.75.75h-.75',
  },
  {
    title: 'Trip Delay',
    description: '$200 per day ($750 maximum) for expenses related to trip delay such as hotel accommodations.',
    path: 'M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    title: 'Medical Coverage',
    description: 'Up to $25,000 medical expense coverage.',
    path: 'M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z',
  },
  {
    title: 'Emergency Evacuation',
    description: 'Up to $525,000 in emergency medical evacuation and repatriation of remains coverage.',
    path: 'M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z',
  },
  {
    title: 'Baggage Delay',
    description: '$200 per day for baggage delay ($1000 maximum).',
    path: 'M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.631 8.41m5.96 5.96a14.926 14.926 0 01-5.841 2.58m-.119-8.54a6 6 0 00-7.381 5.84h4.8m2.581-5.84a14.927 14.927 0 00-2.58 5.84m2.699 2.7c-.103.021-.207.041-.311.06a15.09 15.09 0 01-2.448-2.448 14.9 14.9 0 01.06-.312m-2.24 2.39a4.493 4.493 0 00-1.757 4.306 4.493 4.493 0 004.306-1.758M16.5 9a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z',
  },
  {
    title: 'Baggage Protection',
    description: 'Up to $1250 for loss, theft, or damage to baggage (including sporting equipment).',
    path: 'M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z',
  },
]

const coverageItems = [
  ['Trip Cancellation & Interruption', 'Reimbursement for non-refundable payments if you must cancel or cut your trip short.'],
  ['Medical Emergencies', 'Up to $25,000 in medical expense coverage.'],
  ['Emergency Evacuation', 'Coverage up to $525,000.'],
  ['Trip Delays & Missed Connections', 'Assistance with lodging and meals due to delays.'],
  ['Baggage Protection', 'Coverage for lost, delayed, or damaged baggage.'],
  ['Natural Disasters', 'Covers trip cancellation due to uninhabitability of the vacation home or primary residence due to a natural disaster.'],
  ['Weather Conditions', 'Lack of snowfall causing ski facility closures.'],
  ['Health Emergencies', 'Coverage for sickness, injury, or death of you, a family member, or a traveling companion.'],
]

const faqs = [
  {
    question: 'When should I purchase travel insurance?',
    answer:
      'Travel insurance must be purchased before your trip begins. To be eligible for a pre-existing condition waiver, purchase within 21 days of your initial deposit.',
  },
  {
    question: 'What if I need to cancel my trip?',
    answer: 'If you cancel for a covered reason, you may be reimbursed for non-refundable expenses.',
  },
  {
    question: 'Does it cover COVID-19-related cancellations?',
    answer:
      'Certain plans may provide coverage for COVID-19-related cancellations or medical emergencies. Check your policy details for specifics.',
  },
  {
    question: 'How do I file a claim?',
    answer: 'You can file a claim online at Trip Preserver Claims or call 1-866-889-7409.',
  },
]

function CheckIcon() {
  return (
    <div className="w-10 h-10 mt-1 rounded-full bg-gold/10 flex items-center justify-center mr-4 flex-shrink-0">
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-gold">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </div>
  )
}

export default function TravelInsurancePage() {
  return (
    <main className="min-h-screen">
      <section className="relative min-h-[60vh] flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <Image
            src="https://images.unsplash.com/photo-1516738901171-8eb4fc13bd20?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury travel with peace of mind"
            fill
            sizes="100vw"
            className="object-cover"
            priority
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 relative text-center">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
            Protect Your <span className="text-gold">Vacation</span> with Travel Insurance
          </h1>
          <div className="h-px w-16 bg-gold mx-auto my-8"></div>
          <p className="text-white/90 text-lg md:text-xl mb-10 fadeIn max-w-2xl mx-auto leading-relaxed">
            Your vacation is a significant investment, and unexpected events can disrupt even the best-laid plans. We&apos;ve partnered with Trip Preserver to offer travel insurance that covers cancellations, trip delays, medical emergencies, and more.
          </p>
          <Link
            href="/get-travel-insurance"
            className="inline-block px-10 py-4 bg-gold text-white uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
          >
            GET TRAVEL INSURANCE
          </Link>
        </div>
      </section>

      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-12 fadeIn">
              <h2 className="text-3xl md:text-4xl font-light mb-8 reveal-text">Why Buy Travel Insurance?</h2>
              <ul className="text-dark/80 leading-relaxed text-lg space-y-3 text-left list-disc pl-6">
                <li>Reimbursement for trip cancellations due to illness, family emergencies, or other covered reasons.</li>
                <li>Coverage for trip interruptions and delays, including weather-related disruptions.</li>
                <li>Medical expense protection in case of accidents or sickness while traveling.</li>
                <li>Emergency medical evacuation and repatriation of remains.</li>
                <li>Coverage for lost, stolen, or damaged baggage.</li>
                <li>Rental car damage coverage.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">Policy Highlights</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {policyHighlights.map((item, index) => (
              <div
                key={item.title}
                className="bg-white p-8 md:p-10 shadow-lg transition-transform duration-300 hover:-translate-y-2 fadeIn"
                style={{ transitionDelay: `${0.1 * index}s` }}
              >
                <div className="flex items-center mb-6">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d={item.path} />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark">{item.title}</h3>
                </div>
                <p className="text-dark/80 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-12 fadeIn">
              <h2 className="text-3xl md:text-4xl font-light mb-8 reveal-text">What&apos;s Covered?</h2>
              <p className="text-dark/80 leading-relaxed text-lg mb-6">
                Trip Preserver provides comprehensive coverage for:
              </p>
              <div className="text-left">
                {coverageItems.map(([title, description]) => (
                  <div key={title} className="flex items-start mb-6 last:mb-0">
                    <CheckIcon />
                    <div>
                      <h3 className="text-lg font-medium text-dark mb-2">{title}</h3>
                      <p className="text-dark/80">{description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">Frequently Asked Questions</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="max-w-3xl mx-auto space-y-6 fadeIn">
            {faqs.map((faq) => (
              <div key={faq.question} className="bg-white p-6 md:p-8">
                <h3 className="text-xl font-medium text-dark mb-4">{faq.question}</h3>
                <p className="text-dark/80 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>

          <div className="text-center mt-12">
            <p className="text-dark/70 mb-8">For complete details, visit the Trip Preserver Website.</p>
            <Link
              href="/get-travel-insurance"
              className="inline-block px-10 py-4 bg-gold text-white uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
            >
              PROTECT YOUR TRIP NOW
            </Link>
          </div>
        </div>
      </section>

      <section id="contact-form" className="relative py-24 min-h-[70vh]">
        <div className="absolute inset-0 -z-10">
          <Image
            src="https://images.unsplash.com/photo-1518623001395-125242310d0c?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Peaceful luxury travel"
            fill
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl md:text-5xl font-light mb-6 text-white reveal-text">
              Secure Your Travel Protection
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-white/90 text-lg mb-12 max-w-2xl mx-auto fadeIn">
              Ready to protect your luxury getaway? Select your plan now and travel with complete peace of mind, knowing you&apos;re covered by premium travel protection designed specifically for discerning travelers.
            </p>

            <div className="flex flex-col md:flex-row justify-center gap-6 mt-8">
              <Link
                href="/get-travel-insurance"
                className="px-8 py-4 bg-gold text-white hover:bg-opacity-90 transition-all duration-300 fadeIn"
              >
                GET TRAVEL INSURANCE
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
