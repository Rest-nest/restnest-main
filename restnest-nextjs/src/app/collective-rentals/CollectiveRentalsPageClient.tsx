'use client'

import { useEffect, useState } from 'react'
import Image from '@/components/OptimizedImage'
import { trackContactSubmit, trackEmailClick, trackEvent, trackPhoneCall } from '@/lib/analytics'

const steps = [
  {
    title: 'Initial Contact',
    description:
      "Reach out to explore the partnership. We'll discuss your community's needs and how our program can benefit your members.",
  },
  {
    title: 'Partnership Discussion',
    description:
      "We'll walk you through the opportunity, answer questions, and customize an agreement that aligns with your goals.",
  },
  {
    title: 'Agreement Finalization',
    description:
      "Once you're ready, we'll sign and finalize the partnership, setting the groundwork for your members' luxury stays.",
  },
  {
    title: 'Member Bookings',
    description:
      'Your members select their preferred dates within the 90-day period, enjoying the property during their chosen timeframe while sharing the overall booking with fellow members.',
  },
]

export default function CollectiveRentalsPageClient() {
  const [formStatus, setFormStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [formData, setFormData] = useState({
    name: '',
    organization: '',
    email: '',
    phone: '',
    message: '',
  })

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormStatus('submitting')

    try {
      const response = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'collective-rentals',
          name: formData.name,
          email: formData.email,
          phone: formData.phone || null,
          message: `Organization: ${formData.organization}\n\n${formData.message}`,
          status: 'new',
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to submit inquiry')
      }

      if (formData.phone) {
        await fetch('/api/sms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: formData.phone,
            firstName: formData.name.trim().split(/\s+/)[0],
          }),
        }).catch(() => {})
      }

      trackContactSubmit()
      trackEvent('generate_lead', 'collective-rentals', 'partnership_inquiry')

      setFormStatus('success')
      setFormData({
        name: '',
        organization: '',
        email: '',
        phone: '',
        message: '',
      })
    } catch {
      setFormStatus('error')
    }
  }

  const updateField = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  return (
    <main className="min-h-screen">
      <section className="relative min-h-screen flex items-center justify-center">
        <div className="absolute inset-0 -z-10">
          <Image
            src="/hero.avif"
            alt="Luxury mountain home in British Columbia"
            fill
            sizes="100vw"
            className="object-cover"
            priority
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 py-20 md:py-0 relative mt-16">
          <div className="max-w-3xl">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-white leading-tight reveal-text">
              Exclusive Escapes
              <br />
              <span className="text-gold font-light">A RestNest Partnership</span>
            </h1>

            <div className="h-px w-16 bg-gold my-8"></div>

            <p className="text-white/90 text-lg md:text-xl mb-10 fadeIn max-w-2xl leading-relaxed">
              Your Collective Members, Our Homes. RestNest has curated a selection of unparalleled homes in the most desirable destinations across BC for your collective members.
            </p>

            <a
              href="#contact"
              className="inline-block px-10 py-4 bg-gold text-white uppercase tracking-wider hover:bg-gold/90 transition-colors duration-300 text-sm font-medium"
            >
              LET&apos;S CHAT
            </a>
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 md:gap-24 items-center">
            <div>
              <div className="fadeIn">
                <h2 className="text-3xl md:text-4xl lg:text-5xl mb-6 font-light reveal-text">
                  Your Collective Members, Our Homes
                </h2>
                <div className="h-px w-16 bg-gold mb-8"></div>
              </div>

              <p className="text-dark/80 leading-relaxed mb-6 fadeIn">
                RestNest has curated a selection of unparalleled homes in the most desirable destinations across BC for your collective members. With new regulations limiting short-term rentals, accessing private vacation retreats for stays under 90 days has become a challenge.
              </p>

              <p className="text-dark/80 leading-relaxed mb-6 fadeIn">
                RestNest partners with your community to design a tailored program, allowing your members to continue enjoying premier destinations like Kelowna and Whistler, without the hassle.
              </p>

              <p className="text-dark/80 leading-relaxed fadeIn">
                Think of this as a 3-month timeshare, no long-term commitment, just memorable experiences.
              </p>
            </div>

            <div className="relative h-[400px] md:h-[600px] fadeIn">
              <Image
                src="https://images.unsplash.com/photo-1582268611958-ebfd161ef9cf?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
                alt="Luxury property shared among collective members"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">The Problem</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-dark/70 text-lg max-w-3xl mx-auto">
              Accessing Luxury Stays Amid BC&apos;s New Rental Regulations
            </p>
          </div>

          <div className="max-w-4xl mx-auto bg-white p-8 md:p-12 shadow-lg fadeIn">
            <p className="text-dark/80 leading-relaxed mb-6">
              Recent changes to BC&apos;s short-term rental regulations now require a minimum 90-day rental period for vacation homes, making it difficult for families that used to rent high-end homes for shorter stays.
            </p>
            <p className="text-dark/80 leading-relaxed mb-6">
              Since most luxury homes in Kelowna and Whistler are secondary residences, owners are no longer allowed to rent them out for shorter periods. As a result, many of these beautiful properties remain underutilized, leaving travelers with limited options when visiting for only a few weeks.
            </p>
            <p className="text-dark/80 leading-relaxed">
              Additionally, coordinating a 90-day booking with a group can be complex. That&apos;s why we simplify the process for you, making it easy and stress-free to access luxury accommodations.
            </p>
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">Our Solution</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="max-w-4xl mx-auto text-center fadeIn">
            <p className="text-dark/80 leading-relaxed mb-16 text-lg">
              We partner with select clubs, collectives, and community groups to provide their members exclusive access to luxury vacation homes that are now off the market due to recent rental regulations. By partnering with RestNest, you can offer your members a tailored vacation experience, allowing them to continue enjoying the best of BC&apos;s destinations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-center max-w-5xl mx-auto">
            <div className="bg-gray-50 p-8 md:p-12 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Shared 90-Day Booking</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                As a partner, your group can reserve a 90-day rental for a luxury vacation home from our exclusive selection. The stay is shared among your members, each selecting their preferred dates within the 90-day period. This means your members pay only for the time they stay, making it an affordable way to access premium accommodations.
              </p>
            </div>

            <div className="bg-gray-50 p-8 md:p-12 shadow-lg fadeIn">
              <div className="flex items-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                  </svg>
                </div>
                <h3 className="text-xl font-medium text-dark">Personalized Experience</h3>
              </div>
              <p className="text-dark/80 leading-relaxed">
                We design a curated stay experience based on your members&apos; preferences and interests, offering them flexibility in choosing dates and properties that match their needs. Our team manages all aspects of the booking and trip planning, so you can focus on providing a valuable, seamless benefit to your members.
              </p>
            </div>
          </div>

          <div className="max-w-4xl mx-auto text-center mt-16 fadeIn">
            <p className="text-dark/80 leading-relaxed text-lg">
              By joining forces with RestNest, you can offer your members access to beautiful homes in Kelowna and Whistler, ensuring they continue to enjoy exclusive getaways while staying compliant with BC&apos;s rental regulations.
            </p>
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-gray-50 relative overflow-hidden">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">How It Works</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-dark/70 text-lg max-w-3xl mx-auto">From Partnership to Perfect Stays</p>
          </div>

          <div className="relative max-w-5xl mx-auto">
            <div className="absolute top-12 left-12 md:left-1/2 h-[calc(100%-80px)] w-px bg-gold/30 hidden md:block"></div>

            {steps.map((step, index) => (
              <div key={step.title} className={`flex flex-col md:flex-row items-start relative ${index < steps.length - 1 ? 'mb-16 md:mb-24' : ''}`}>
                <div className="md:w-1/2 pr-0 md:pr-16 text-right hidden md:block">
                  <div className="fadeIn">
                    <h3 className="text-2xl font-light mb-4 text-dark">{step.title}</h3>
                    <p className="text-dark/70 leading-relaxed">{step.description}</p>
                  </div>
                </div>

                <div className="w-16 h-16 md:absolute md:left-1/2 md:-ml-8 bg-white rounded-full flex items-center justify-center shadow-md mb-4 md:mb-0 border-4 border-gold/20 fadeIn">
                  <div className="w-10 h-10 rounded-full bg-gold/10 flex items-center justify-center">
                    <span className="text-gold font-medium">{index + 1}</span>
                  </div>
                </div>

                <div className="md:w-1/2 md:pl-16 md:hidden">
                  <div className="fadeIn">
                    <h3 className="text-2xl font-light mb-4 text-dark">{step.title}</h3>
                    <p className="text-dark/70 leading-relaxed">{step.description}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">Why Partner with Us?</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12 max-w-6xl mx-auto">
            {[
              {
                title: 'Hassle-Free Coordination',
                description:
                  'Leave the details to us. We manage everything from booking logistics to trip planning, allowing you to offer a premium service to your members without any extra effort on your part.',
                path: 'M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z',
              },
              {
                title: 'Earn Additional Revenue',
                description:
                  "Benefit from a new revenue stream by partnering with us, as we share commissions on every booking. It's a win-win for both your club and your members.",
                path: 'M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
              },
              {
                title: 'Exclusive Access to High-End Homes',
                description:
                  'Provide your members with access to luxury vacation homes that are now off the market due to new regulations. These sought-after properties are available exclusively through this partnership.',
                path: 'M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25',
              },
              {
                title: 'Tailored Stays for Your Members',
                description:
                  "Each stay is personalized to meet the needs and preferences of your members. Whether it's a lakeside retreat or a cozy mountain getaway, we ensure a bespoke experience every time.",
                path: 'M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z',
              },
            ].map((feature) => (
              <div key={feature.title} className="bg-gray-50 p-8 shadow-lg fadeIn">
                <div className="flex items-center mb-6">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mr-4">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-gold">
                      <path strokeLinecap="round" strokeLinejoin="round" d={feature.path} />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-dark">{feature.title}</h3>
                </div>
                <p className="text-dark/80 leading-relaxed">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 md:py-24 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-light mb-4 text-dark reveal-text">Frequently Asked Questions</h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
          </div>

          <div className="max-w-4xl mx-auto bg-white p-8 md:p-12 shadow-lg fadeIn">
            {[
              [
                'How does the 90-day rental system work?',
                'The 90-day booking works similarly to a timeshare. Your collective reserves a luxury vacation home for a 90-day period, and each participating member gets their designated portion of that time. For example, one member might enjoy the home for a week, while others use it for different weeks within the 90 days. This allows members to benefit from a high-end property without needing to rent the entire period, sharing the booking but not the home at the same time.',
              ],
              [
                'What types of groups can become partners?',
                'We partner with private clubs, professional associations, corporate employee programs, alumni groups, and other community collectives that would benefit from offering exclusive vacation experiences to their members.',
              ],
              [
                'What is included in the partnership?',
                'Our partnership includes access to our portfolio of luxury properties, a dedicated booking system for your members, concierge services for each stay, property management and maintenance, and optional additional services like private chefs, transportation, and experience planning.',
              ],
              [
                'How are costs structured?',
                'The 90-day booking cost is divided among participating members based on their length of stay. Your organization can choose to subsidize portions of the cost or allow members to pay directly. We offer flexible payment structures to accommodate various organizational needs.',
              ],
              [
                'What makes this different from a standard timeshare?',
                "Unlike traditional timeshares, our program requires no long-term commitment or property ownership. It's simply a way to coordinate shared use of a luxury property for a 90-day period, complying with BC regulations while offering maximum flexibility and minimal administrative burden.",
              ],
            ].map(([question, answer], index, arr) => (
              <div key={question} className={index < arr.length - 1 ? 'mb-8' : ''}>
                <h3 className="text-xl font-medium mb-4">{question}</h3>
                <p className="text-dark/80 leading-relaxed">{answer}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="relative py-24 min-h-[70vh]">
        <div className="absolute inset-0 -z-10">
          <Image
            src="https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1740&q=80"
            alt="Luxury vacation home in Kelowna"
            fill
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-dark opacity-70"></div>
        </div>

        <div className="container mx-auto px-4 md:px-8 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl md:text-5xl font-light mb-6 text-white reveal-text">
              Let&apos;s Start a Conversation
            </h2>
            <div className="h-px w-16 bg-gold mx-auto mb-8"></div>
            <p className="text-white/90 text-lg mb-8 fadeIn">
              Interested in learning more about our collective rental partnership? Contact us today to schedule a consultation with our partnership team.
            </p>

            <form
              id="contact-form"
              className="bg-white/10 backdrop-blur-md p-8 md:p-12 fadeIn"
              onSubmit={handleSubmit}
            >
              {formStatus !== 'idle' && (
                <div className="p-4 mb-4 text-center">
                  {formStatus === 'success' && (
                    <div className="bg-green-700/30 text-white p-3">
                      <p>Thank you for your message! We will get back to you soon.</p>
                    </div>
                  )}
                  {formStatus === 'error' && (
                    <div className="bg-red-700/30 text-white p-3">
                      <p>There was an error. Please try again or contact us directly.</p>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label htmlFor="name" className="block text-white/80 text-sm mb-2">Name</label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    className="w-full border border-white/20 bg-transparent p-3 text-base text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.name}
                    onChange={(e) => updateField('name', e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="organization" className="block text-white/80 text-sm mb-2">Organization</label>
                  <input
                    type="text"
                    id="organization"
                    name="organization"
                    className="w-full border border-white/20 bg-transparent p-3 text-base text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.organization}
                    onChange={(e) => updateField('organization', e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label htmlFor="email" className="block text-white/80 text-sm mb-2">Email</label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    className="w-full border border-white/20 bg-transparent p-3 text-base text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.email}
                    onChange={(e) => updateField('email', e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="phone" className="block text-white/80 text-sm mb-2">Phone</label>
                  <input
                    type="tel"
                    id="phone"
                    name="phone"
                    className="w-full border border-white/20 bg-transparent p-3 text-base text-white focus:outline-none focus:border-gold"
                    required
                    value={formData.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                  />
                </div>
              </div>

              <div className="mb-6">
                <label htmlFor="message" className="block text-white/80 text-sm mb-2">How can we help?</label>
                <textarea
                  id="message"
                  name="message"
                  rows={4}
                  className="w-full border border-white/20 bg-transparent p-3 text-base text-white focus:outline-none focus:border-gold"
                  required
                  value={formData.message}
                  onChange={(e) => updateField('message', e.target.value)}
                ></textarea>
              </div>

              <div className="flex justify-center">
                <button
                  type="submit"
                  className="px-12 py-4 bg-gold text-white hover:bg-opacity-90 transition-all duration-300"
                  disabled={formStatus === 'submitting'}
                >
                  {formStatus === 'submitting' ? 'SENDING...' : 'SUBMIT INQUIRY'}
                </button>
              </div>
            </form>

            <div className="mt-8 text-white/90 fadeIn">
              <p>
                Prefer to talk directly? Call us at{' '}
                <a
                  href="tel:+17788584942"
                  className="text-gold hover:underline"
                  onClick={(e) => {
                    e.preventDefault()
                    trackPhoneCall('778-858-4942')
                    window.location.href = 'tel:+17788584942'
                  }}
                >
                  778-858-4942
                </a>
              </p>
              <p>
                Or email us at{' '}
                <a
                  href="mailto:info@restnest.ca"
                  className="text-gold hover:underline"
                  onClick={() => trackEmailClick('info@restnest.ca')}
                >
                  info@restnest.ca
                </a>
              </p>
            </div>
          </div>
        </div>
      </section>

      <style jsx>{`
        .backdrop-blur-md {
          backdrop-filter: blur(12px);
        }

        @media (max-width: 768px) {
          .backdrop-blur-md {
            backdrop-filter: blur(8px);
          }
        }
      `}</style>
    </main>
  )
}
