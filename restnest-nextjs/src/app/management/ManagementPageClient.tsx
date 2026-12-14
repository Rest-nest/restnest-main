'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Image from '@/components/OptimizedImage'
import {
  trackContactSubmit,
  trackEmailClick,
  trackEvent,
  trackPageView,
  trackPhoneCall,
} from '@/lib/analytics'

const heroImage = '/restnest-pool-twilight.webp'
const propertyImage = '/restnest-lake-view-interior.webp'

const highlights = ['Local property care', 'Guest screening', 'Owner reporting']

const propertyTypes = ['Luxe Homes', 'Condos', 'Townhomes', 'Cabins and chalets', 'Family homes']

const servicePillars = [
  {
    title: 'Pricing & bookings',
    description:
      'Listing setup and marketing, seasonal pricing, and calendar management across booking channels.',
  },
  {
    title: 'Guests & property care',
    description:
      'Guest screening and communication, turnover cleaning, inspections and maintenance coordination.',
  },
  {
    title: 'Owner visibility',
    description:
      'Reporting on bookings and earnings, plus a calendar for the dates you want to keep for yourself.',
  },
]

type CalendarStatus = 'available' | 'booked' | 'owner'

// July 2027 opens on a Thursday, so the first three cells of the first week are empty.
const sampleCalendar: Array<Array<CalendarStatus | null>> = [
  [null, null, null, null, 'available', 'available', 'available'],
  ['available', 'available', 'available', 'available', 'available', 'booked', 'booked'],
  ['booked', 'booked', 'available', 'available', 'available', 'booked', 'booked'],
  ['booked', 'booked', 'available', 'available', 'available', 'owner', 'owner'],
  ['owner', 'available', 'available', 'available', 'booked', 'booked', 'available'],
]

const calendarWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const calendarStatusLabels: Record<CalendarStatus, string> = {
  available: 'Available',
  booked: 'Guest booking',
  owner: 'Owner stay',
}

const sampleStatementRows = [
  { label: 'Previous balance', value: '$0.00' },
  { label: 'Booking revenue', value: '$5,072.00' },
  { label: 'Approved expenses', value: '−$659.40' },
  { label: 'Example commission (25%)', value: '−$1,268.00' },
  { label: 'Ending balance before payout', value: '$3,144.60' },
]

const sampleRevenueByBooking = [
  { label: 'Booking 1042 · Jul 9–12', value: '$1,842.00' },
  { label: 'Booking 1056 · Jul 16–20', value: '$2,310.00' },
  { label: 'Booking 1061 · Jul 29–31', value: '$920.00' },
]

const sampleTrustLedger = [
  { label: 'Jul 14 · Booking 1042 proceeds', value: '+$1,842.00' },
  { label: 'Jul 19 · Dock gate repair', value: '−$150.00' },
  { label: 'Jul 22 · Booking 1056 proceeds', value: '+$2,310.00' },
  { label: 'Jul 28 · Hot tub and grounds service', value: '−$509.40' },
  { label: 'Jul 31 · Booking 1061 proceeds', value: '+$920.00' },
  { label: 'Jul 31 · Commission', value: '−$1,268.00' },
  { label: 'Jul 31 · Owner payout', value: '−$3,144.60' },
  { label: 'Closing balance after payout', value: '$0.00' },
]

const sampleCareLog = [
  {
    date: '2027-07-08',
    caption: 'Jul 8 · Completed',
    title: 'Pre-arrival inspection',
    note: 'Checked entry access, hot tub and outdoor areas before check-in.',
  },
  {
    date: '2027-07-19',
    caption: 'Jul 19 · Resolved',
    title: 'Dock gate latch',
    note: 'Replaced the loose latch and verified the gate closes securely.',
  },
  {
    date: '2027-07-28',
    caption: 'Jul 28 · Completed',
    title: 'Hot tub service',
    note: 'Water testing, filter cleaning and equipment check.',
  },
]

const sampleWeeklyReport = [
  {
    heading: 'July 19 · Repair completed.',
    body: 'The team replaced the dock gate latch and verified it closed securely.',
  },
  {
    heading: 'July 20 · Turnover completed.',
    body: 'The team cleaned the home and checked the entry, kitchen and outdoor areas.',
  },
  {
    heading: 'Next visit · July 28.',
    body: 'Hot tub service and grounds maintenance.',
  },
]

const nextSteps = [
  {
    title: 'Request your estimate',
    body: 'Share your contact details and the property address, bedrooms, and bathrooms. We’ll review your request and follow up by email.',
  },
  {
    title: 'Talk through your plans',
    body: 'A RestNest team member will be in touch to talk through your rental plans.',
  },
  {
    title: 'Review your property',
    body: 'We’ll review your intended rental use, local demand and what we’d need to represent your home.',
  },
  {
    title: 'Walk through the home and review a proposal',
    body: 'If it looks like a fit, we’ll arrange a walkthrough and prepare a proposal with services, fees, and next steps.',
  },
]

const ownerFaqs = [
  {
    question: 'Can you review a condo or a smaller home?',
    answer:
      'Yes. We review condos, townhomes, cabins and houses. Fit depends on where the property is, whether it can operate as a rental and how you want to use it.',
  },
  {
    question: 'What if I’m unsure about licensing?',
    answer:
      'You can still request a review. We’ll discuss which local, provincial and, where applicable, strata requirements you’ll need to check before listing.',
  },
  {
    question: 'How much does RestNest charge?',
    answer:
      'Your proposal outlines our commission, the services included and any separate costs, such as repairs or supplies. Rates may vary by booking length and agreement.',
  },
  {
    question: 'Can I keep dates for myself?',
    answer:
      'Yes. We’ll plan the rental calendar around your own stays and review any existing guest bookings with you.',
  },
  {
    question: 'What happens to my current bookings if I switch?',
    answer:
      'We’ll review your upcoming reservations, your current agreement and the booking channels involved. Then we’ll agree who handles each stay, what needs to happen with the calendars, and when RestNest can take over. Transfer options depend on the platform and account.',
  },
]

const bedroomOptions = ['Studio', ...Array.from({ length: 20 }, (_, index) => String(index + 1))]

const goalOptions = [
  'Earn rental income',
  'Make use of a property that sits empty',
  'Hand off hosting',
  'Explore my options',
  'Other',
]

const situationOptions = ['New to renting', 'I manage it myself', 'I work with a manager']

const availabilityOptions = ['Year-round', 'Seasonal or selected dates', 'Still deciding']

const licenceOptions = ['Licensed', 'Application in progress', 'Haven’t applied', 'Unsure']

const bookingsOptions = ['Yes', 'No', 'Unsure']

const fieldClass =
  'mt-2 w-full rounded border border-[#958875] bg-white px-3 py-2.5 text-dark transition-colors duration-200 placeholder:text-dark/40 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold'

const fieldLabelClass = 'block min-w-0 text-sm font-medium text-dark/80'

const solidButtonClass =
  'inline-flex items-center justify-center bg-gold px-8 py-3.5 text-sm font-medium uppercase tracking-[0.18em] text-white transition-colors duration-300 hover:bg-[#947b5c] disabled:cursor-not-allowed disabled:opacity-60'

const outlineButtonClass =
  'inline-flex items-center justify-center border border-gold px-8 py-3.5 text-sm font-medium uppercase tracking-[0.18em] text-gold transition-colors duration-300 hover:bg-gold hover:text-white'

// Cormorant display scale, kept in one place so every heading on the page shares
// the same size ramp, line-height and negative tracking.
const revealHeading = 'management-heading reveal-text'

const displayH1 = `${revealHeading} font-serif font-light leading-[1.06] tracking-[-0.03em] text-[2.9rem] text-dark md:text-[3.6rem] lg:text-[4.4rem]`

const displayH2 = `${revealHeading} font-serif font-light leading-[1.08] tracking-[-0.025em] text-[2.15rem] text-dark md:text-[2.7rem] lg:text-[3.4rem]`

const displayH2Inverse = `${revealHeading} font-serif font-light leading-[1.08] tracking-[-0.025em] text-[2.15rem] text-white md:text-[2.7rem] lg:text-[3.4rem]`

const cardH3 = 'font-serif text-[1.75rem] font-light leading-[1.16] text-dark'

function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-xs font-semibold uppercase tracking-[0.2em] text-gold md:text-sm ${className}`}>
      {children}
    </p>
  )
}

function SampleTable({
  caption,
  rows,
}: {
  caption: string
  rows: Array<{ label: string; value: string }>
}) {
  return (
    <table className="w-full border-collapse text-sm">
      <caption className="mb-2 text-left font-semibold text-dark">{caption}</caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className="border-b border-[#d2c7b7] last:border-b-0">
            <th scope="row" className="py-2 pr-2 text-left font-medium text-[#554d43]/95">
              {row.label}
            </th>
            <td className="whitespace-nowrap py-2 pl-2 text-right tabular-nums text-dark">{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

type Panel = 'estimate' | 'received' | 'questionnaire' | 'complete'
type SubmitStatus = 'idle' | 'submitting' | 'error'

const emptyEstimate = {
  name: '',
  email: '',
  phone: '',
  address: '',
  bedrooms: '',
  bathrooms: '',
  dates: '',
}

const emptyAnswers = {
  goal: '',
  situation: '',
  start: '',
  availability: '',
  personalDates: '',
  licence: '',
  agreementEnd: '',
  bookings: '',
  listing: '',
}

const answerLabels: Record<keyof typeof emptyAnswers, string> = {
  goal: 'Why considering renting',
  situation: 'How they rent today',
  start: 'When they would like to start',
  availability: 'When guests could stay',
  personalDates: 'Dates to keep for themselves',
  licence: 'Short-term rental licence status',
  agreementEnd: 'When the current agreement ends',
  bookings: 'Upcoming guest bookings',
  listing: 'Current listing link',
}

async function readInquiryError(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; details?: string }
    return body.details || body.error || fallback
  } catch {
    try {
      const text = await response.text()
      return text || fallback
    } catch {
      return fallback
    }
  }
}

export default function ManagementPageClient() {
  const [panel, setPanel] = useState<Panel>('estimate')
  const [estimate, setEstimate] = useState(emptyEstimate)
  const [sentEstimate, setSentEstimate] = useState(emptyEstimate)
  const [inquiryId, setInquiryId] = useState('')
  const [answers, setAnswers] = useState(emptyAnswers)
  const [status, setStatus] = useState<SubmitStatus>('idle')
  const [questionnaireStatus, setQuestionnaireStatus] = useState<SubmitStatus>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const panelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const scrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }

    scrollToTop()
    const frameOne = window.requestAnimationFrame(scrollToTop)
    const frameTwo = window.requestAnimationFrame(() => window.requestAnimationFrame(scrollToTop))
    const timeoutId = window.setTimeout(scrollToTop, 120)

    trackPageView(window.location.href, 'Vacation Rental Management | RestNest')
    trackEvent('view_content', 'owner', 'Property Management Services')

    return () => {
      window.cancelAnimationFrame(frameOne)
      window.cancelAnimationFrame(frameTwo)
      window.clearTimeout(timeoutId)
    }
  }, [])

  useEffect(() => {
    let isCancelled = false
    const splitInstances: Array<{ revert?: () => void }> = []
    const observers: IntersectionObserver[] = []
    const fallbackTimers: number[] = []

    const initHeadingAnimations = async () => {
      const [{ default: SplitType }, { gsap }] = await Promise.all([
        import('split-type'),
        import('gsap'),
      ])

      const headings = Array.from(
        document.querySelectorAll<HTMLElement>('.management-heading.reveal-text')
      )

      headings.forEach((heading, index) => {
        let chars = heading.querySelectorAll<HTMLElement>('.char')

        if (chars.length === 0) {
          const splitInstance = new SplitType(heading, { types: 'chars,words' }) as {
            revert?: () => void
          }
          splitInstances.push(splitInstance)
          chars = heading.querySelectorAll<HTMLElement>('.char')
        }

        if (chars.length === 0) return

        gsap.set(chars, { y: '100%' })

        const playAnimation = () => {
          if (isCancelled || heading.dataset.animated === 'true') return

          heading.dataset.animated = 'true'
          heading.classList.add('visible')
          gsap.killTweensOf(chars)
          gsap.to(chars, {
            y: '0%',
            duration: 0.8,
            stagger: 0.02,
            ease: 'power3.out',
            delay: 0.1,
          })
        }

        const observer = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return
              playAnimation()
              observer.unobserve(heading)
            })
          },
          {
            threshold: 0.2,
          }
        )

        observer.observe(heading)
        observers.push(observer)

        const rect = heading.getBoundingClientRect()
        if (index === 0 || rect.top < window.innerHeight * 0.95) {
          playAnimation()
          observer.unobserve(heading)
        }

        const fallbackTimer = window.setTimeout(playAnimation, 900)
        fallbackTimers.push(fallbackTimer)
      })
    }

    initHeadingAnimations().catch((error) => {
      console.error('Error initializing management heading animations:', error)
    })

    return () => {
      isCancelled = true
      observers.forEach((observer) => observer.disconnect())
      fallbackTimers.forEach((timer) => window.clearTimeout(timer))
      splitInstances.forEach((instance) => instance.revert?.())
    }
  }, [])

  // Move focus to the panel the owner just reached, without jumping the page.
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [panel])

  const handleEstimateChange = (field: keyof typeof emptyEstimate, value: string) => {
    setEstimate((prev) => ({ ...prev, [field]: value }))
    if (status === 'error') {
      setStatus('idle')
      setErrorMessage('')
    }
  }

  const handleAnswerChange = (field: keyof typeof emptyAnswers, value: string) => {
    setAnswers((prev) => ({ ...prev, [field]: value }))
    if (questionnaireStatus === 'error') {
      setQuestionnaireStatus('idle')
      setErrorMessage('')
    }
  }

  const submitEstimate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('submitting')
    setErrorMessage('')

    const propertyLines = [
      `Property address: ${estimate.address}`,
      `Bedrooms: ${estimate.bedrooms === 'Studio' ? 'Studio' : `${estimate.bedrooms} bedroom(s)`}`,
      `Bathrooms: ${estimate.bathrooms}`,
      `Phone: ${estimate.phone}`,
    ]

    if (estimate.dates.trim()) {
      propertyLines.splice(3, 0, `Dates you plan to offer: ${estimate.dates.trim()}`)
    }

    const message = ['Vacation rental management — estimate request', '', ...propertyLines].join('\n')

    const submitted = estimate

    try {
      const response = await fetch('/api/inquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'contact',
          name: submitted.name,
          email: submitted.email,
          phone: submitted.phone || null,
          subject: 'property-management',
          message,
          status: 'new',
        }),
      })

      if (!response.ok) {
        throw new Error(await readInquiryError(response, 'Failed to submit management inquiry'))
      }

      const data = (await response.json()) as { inquiryId?: string }

      setInquiryId(data.inquiryId || '')
      setSentEstimate(submitted)
      setEstimate(emptyEstimate)
      setStatus('idle')
      setPanel('received')

      trackContactSubmit()
      trackEvent('generate_lead', 'owner_lead', 'Management Estimate Request')

      if (submitted.phone) {
        await fetch('/api/sms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: submitted.phone,
            firstName: submitted.name.trim().split(/\s+/)[0],
          }),
        }).catch((error) => {
          console.error('SMS notification failed:', error)
        })
      }
    } catch (error) {
      console.error('Management estimate submission error:', error)
      setErrorMessage(error instanceof Error ? error.message : 'Unknown error')
      setStatus('error')
    }
  }

  const submitQuestionnaire = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const filled = (Object.keys(emptyAnswers) as Array<keyof typeof emptyAnswers>).filter(
      (field) => answers[field].trim() !== ''
    )

    if (filled.length === 0) {
      setPanel('complete')
      return
    }

    setQuestionnaireStatus('submitting')
    setErrorMessage('')

    const message = [
      'Owner questionnaire — rental plans',
      inquiryId ? `Related inquiry: ${inquiryId}` : 'Follow-up to a management estimate request',
      '',
      ...filled.map((field) => `${answerLabels[field]}: ${answers[field]}`),
    ].join('\n')

    try {
      const response = await fetch('/api/inquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'contact',
          name: sentEstimate.name,
          email: sentEstimate.email,
          phone: sentEstimate.phone || null,
          subject: 'property-management-questionnaire',
          message,
          status: 'new',
        }),
      })

      if (!response.ok) {
        throw new Error(await readInquiryError(response, 'Failed to submit the questionnaire'))
      }

      trackEvent('generate_lead', 'owner_lead', 'Management Questionnaire')
      setAnswers(emptyAnswers)
      setQuestionnaireStatus('idle')
      setPanel('complete')
    } catch (error) {
      console.error('Management questionnaire submission error:', error)
      setErrorMessage(error instanceof Error ? error.message : 'Unknown error')
      setQuestionnaireStatus('error')
    }
  }

  const restart = () => {
    setAnswers(emptyAnswers)
    setEstimate(emptyEstimate)
    setSentEstimate(emptyEstimate)
    setInquiryId('')
    setStatus('idle')
    setQuestionnaireStatus('idle')
    setErrorMessage('')
    setPanel('estimate')
  }

  const showManagerQuestions = answers.situation === 'I work with a manager'
  const estimateFirstName = sentEstimate.name.trim().split(/\s+/)[0] || 'there'
  const bedroomLabel =
    sentEstimate.bedrooms === 'Studio' ? 'Studio' : `${sentEstimate.bedrooms} bedroom(s)`

  return (
    <>
      <section id="management-top" className="bg-[#fbfaf7] pb-12 pt-10 md:pt-14">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid overflow-hidden rounded-xl bg-[#f7f3ec] lg:min-h-[590px] lg:grid-cols-[0.94fr_1.06fr]">
            <div className="self-center p-7 md:p-12 lg:p-16">
              <Eyebrow className="mb-5">Whistler · Kelowna &amp; area</Eyebrow>
              <h1 className={displayH1}>
                Local expertise for your vacation rental.
              </h1>
              <p className="mt-6 max-w-[39ch] text-base leading-relaxed text-[#554d43] md:text-lg">
                RestNest Hospitality Corp. acts as your short-term accommodation agent. We market your home,
                coordinate bookings on your behalf and support guests throughout their stay.
              </p>
              <a href="#inquiry" className={`${solidButtonClass} mt-8`}>
                Request an estimate
              </a>
              <p className="mt-3 text-sm text-[#554d43]/85">Free and no obligation.</p>
            </div>

            <div className="relative min-h-[260px] overflow-hidden bg-dark">
              <Image
                src={heroImage}
                alt="Illuminated pool and modern hillside home at dusk"
                fill
                sizes="(min-width: 1024px) 54vw, 100vw"
                className="ken-burns object-cover object-[26%_52%] max-[670px]:object-[35%_52%]"
                placeholder="empty"
                priority
              />
            </div>
          </div>

          <div
            className="mt-10 grid grid-cols-1 divide-y divide-[#d2c7b7] border-y border-[#d2c7b7] py-6 text-center sm:grid-cols-3 sm:divide-x sm:divide-y-0"
            aria-label="Management highlights"
          >
            {highlights.map((item) => (
              <span key={item} className="px-4 py-2 text-sm font-medium text-dark md:text-base">
                {item}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#fbfaf7] py-16 md:py-24">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[9px] bg-[#eee9e1]">
              <Image
                src={propertyImage}
                alt="Living and dining room overlooking a pool and lake"
                fill
                sizes="(min-width: 1024px) 50vw, 100vw"
                className="ken-burns ken-burns-reverse object-cover object-center"
                placeholder="empty"
              />
            </div>

            <div>
              <Eyebrow className="mb-4">Properties we review</Eyebrow>
              <h2 className={displayH2}>
                Good stays come in all sizes.
              </h2>
              <p className="mt-5 max-w-[61ch] leading-relaxed text-[#554d43]">
                Whether you’re new to hosting or changing rental partners, tell us about your home and when
                you’d like to welcome guests.
              </p>
              <ul className="mt-7 flex flex-wrap gap-2.5">
                {propertyTypes.map((type) => (
                  <li
                    key={type}
                    className="rounded-full border border-gold px-4 py-1.5 text-sm text-dark/80"
                  >
                    {type}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f7f4ef] py-16 md:py-24">
        <div className="container mx-auto px-4 md:px-8">
          <Eyebrow className="mb-4">Rental services</Eyebrow>
          <h2 className={`${displayH2} max-w-3xl`}>
            From the first booking to the next check-in.
          </h2>

          <div className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
            {servicePillars.map((pillar) => (
              <article key={pillar.title} className="border-t border-gold pt-6">
                <h3 className={cardH3}>{pillar.title}</h3>
                <p className="mt-3 leading-relaxed text-[#554d43]">{pillar.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-[#d2c7b7] bg-[#fbfaf7] py-16 md:py-24">
        <div className="container mx-auto px-4 md:px-8">
          <h2 className={displayH2}>
            See how we look after your home.
          </h2>
          <p className="mt-5 max-w-2xl leading-relaxed text-[#554d43]">
            Explore a sample owner calendar, monthly statement and property care report.
          </p>

          <div className="mt-10 grid items-start gap-6 lg:grid-cols-3 lg:gap-7">
            <article className="rounded-[9px] border border-[#d2c7b7] bg-[#fffdf9] p-5 md:p-6">
              <h3 className={cardH3}>
                Your booking calendar
              </h3>
              <p className="mt-2 max-w-prose leading-relaxed text-[#554d43]">
                See guest bookings and open dates at a glance. Reserve time for yourself so those nights stay
                off the rental calendar.
              </p>

              <div className="mt-5 border-t border-[#d2c7b7] pt-5">
                <table className="w-full table-fixed border-collapse text-center text-sm">
                  <caption className="mb-3 text-left font-semibold text-dark">
                    July 2027 · Sample calendar
                  </caption>
                  <thead>
                    <tr>
                      {calendarWeekdays.map((day) => (
                        <th
                          key={day}
                          scope="col"
                          className="pb-2 text-xs font-medium uppercase tracking-wide text-[#554d43]/70"
                        >
                          {day}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sampleCalendar.map((week, weekIndex) => (
                      <tr key={`week-${weekIndex}`}>
                        {week.map((cellStatus, dayIndex) => {
                          const dayNumber = weekIndex * 7 + dayIndex - 3

                          if (!cellStatus) {
                            return <td key={`empty-${weekIndex}-${dayIndex}`} className="p-0.5" />
                          }

                          return (
                            <td key={`day-${dayNumber}`} className="p-0.5">
                              <time
                                dateTime={`2027-07-${String(dayNumber).padStart(2, '0')}`}
                                aria-label={`July ${dayNumber}, ${calendarStatusLabels[cellStatus]}`}
                                className={`block rounded px-1 py-1.5 tabular-nums ${
                                  cellStatus === 'booked'
                                    ? 'bg-[#eee9e1] text-dark'
                                    : cellStatus === 'owner'
                                      ? 'bg-[#e6d4b6] text-dark'
                                      : 'text-[#554d43]'
                                }`}
                              >
                                {dayNumber}
                              </time>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="mt-4 flex flex-wrap gap-2 text-xs text-[#554d43]">
                  <span className="rounded border border-[#d2c7b7] bg-[#eee9e1] px-2 py-0.5">
                    Guest booking
                  </span>
                  <span className="rounded border border-[#d2c7b7] bg-[#e6d4b6] px-2 py-0.5">Owner stay</span>
                  <span className="rounded border border-[#d2c7b7] px-2 py-0.5">Available</span>
                </div>
              </div>
            </article>

            <article className="rounded-[9px] border border-[#d2c7b7] bg-[#fffdf9] p-5 md:p-6">
              <h3 className={cardH3}>
                Owner payouts &amp; statements
              </h3>
              <p className="mt-2 max-w-prose leading-relaxed text-[#554d43]">
                See booking revenue, deductions and the amount paid to you for the statement period.
              </p>

              <div className="mt-5 border-t border-[#d2c7b7] pt-5">
                <div className="rounded-[5px] bg-[#f7f4ef] p-4">
                  <p className="text-xs font-medium uppercase tracking-[0.2em] text-gold">
                    RestNest Hospitality
                  </p>
                  <h4 className="mt-1.5 font-serif text-[1.26rem] font-normal text-dark">Owner statement</h4>
                  <p className="mt-1 text-sm text-[#554d43]/90">July 1–31, 2027 · Sample in CAD</p>
                </div>

                <div className="mt-4">
                  <SampleTable caption="Statement summary" rows={sampleStatementRows} />
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 rounded-[5px] bg-[#f7f4ef] p-4">
                  <span className="text-sm text-[#554d43]">Net owner payout</span>
                  <strong className="whitespace-nowrap text-lg tabular-nums text-dark">$3,144.60</strong>
                </div>

                <details className="mt-5">
                  <summary className="cursor-pointer font-semibold text-dark">
                    View booking revenue and transactions
                  </summary>
                  <div className="mt-4 space-y-5">
                    <SampleTable caption="Revenue by booking" rows={sampleRevenueByBooking} />
                    <SampleTable caption="Sample account activity" rows={sampleTrustLedger} />
                  </div>
                </details>

                <p className="mt-4 text-xs leading-relaxed text-[#554d43]/85">
                  Illustrative figures. Fees, expenses and tax treatment vary by property and agreement.
                </p>
              </div>
            </article>

            <article className="rounded-[9px] border border-[#d2c7b7] bg-[#fffdf9] p-5 md:p-6">
              <h3 className={cardH3}>
                Property care reports
              </h3>
              <p className="mt-2 max-w-prose leading-relaxed text-[#554d43]">
                Your property care reports show completed visits, upcoming work and photos where available.
                Reporting frequency depends on your service plan.
              </p>

              <div className="mt-5 border-t border-[#d2c7b7] pt-5">
                <p className="text-sm font-semibold text-dark">July 2027 · Sample monthly report</p>
                <ul className="mt-3">
                  {sampleCareLog.map((entry) => (
                    <li key={entry.date} className="border-b border-[#d2c7b7] py-2.5 last:border-b-0">
                      <time dateTime={entry.date} className="block text-xs text-[#554d43]/85">
                        {entry.caption}
                      </time>
                      <strong className="mt-0.5 block font-medium text-dark">{entry.title}</strong>
                      <span className="block text-sm leading-relaxed text-[#554d43]">{entry.note}</span>
                    </li>
                  ))}
                </ul>

                <details className="mt-4">
                  <summary className="cursor-pointer font-semibold text-dark">
                    View a sample weekly report
                  </summary>
                  <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#554d43]">
                    <p className="font-semibold text-dark">July 19–25</p>
                    {sampleWeeklyReport.map((item) => (
                      <p key={item.heading}>
                        <strong className="font-medium text-dark">{item.heading}</strong> {item.body}
                      </p>
                    ))}
                  </div>
                </details>
              </div>
            </article>
          </div>

          <aside className="mt-10 rounded-[9px] bg-[#eee9e1] p-7 md:p-10">
            <h3 className={`${cardH3} max-w-3xl`}>
              A direct line to guests who already know RestNest.
            </h3>
            <p className="mt-3 max-w-3xl leading-relaxed text-[#554d43]">
              We bring your home to a curated network of returning guests and travellers looking for their
              next stay in BC. From families planning a lakefront summer to groups returning to Whistler for
              ski season, we share homes that fit their plans and screen guests before their stay.
            </p>
          </aside>
        </div>
      </section>

      <section className="border-t border-[#d2c7b7] bg-[#fbfaf7] py-16 md:py-24">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
            <div>
              <Eyebrow className="mb-4">Getting started</Eyebrow>
              <h2 className={displayH2}>
                Here’s what happens next.
              </h2>
            </div>

            <ol className="space-y-6 border-l border-gold/40 pl-6 marker:font-serif marker:text-lg marker:text-gold">
              {nextSteps.map((step) => (
                <li key={step.title} className="border-b border-[#d2c7b7] pb-6 last:border-b-0 last:pb-0">
                  <h3 className={cardH3}>{step.title}</h3>
                  <p className="mt-2 leading-relaxed text-[#554d43]">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="border-t border-[#d2c7b7] bg-[#fbfaf7] py-16 md:py-24">
        <div className="container mx-auto px-4 md:px-8">
          <div className="mx-auto max-w-4xl">
            <h2 className={displayH2}>
              Owner questions
            </h2>

            <div className="mt-8 border-t border-[#d2c7b7]">
              {ownerFaqs.map((faq) => (
                <details key={faq.question} className="group border-b border-[#d2c7b7] py-4">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-5 font-medium text-dark [&::-webkit-details-marker]:hidden">
                    <span>{faq.question}</span>
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex-none text-xl leading-none text-gold transition-transform duration-300 group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-3 max-w-3xl leading-relaxed text-[#554d43]">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="review" className="bg-dark py-16 text-[#fffdf9] md:py-24">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid items-start gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
            <div>
              <Eyebrow className="mb-4">Free rental revenue estimate</Eyebrow>
              <h2 className={displayH2Inverse}>What could your home earn?</h2>
              <p className="mt-5 max-w-[61ch] leading-relaxed text-[#eee9e1]">
                Tell us about your home and the dates you plan to offer. We’ll review the details and email an
                estimated gross rental revenue range. Actual earnings vary with demand, availability, fees and
                expenses.
              </p>

              <div className="mt-8 space-y-2 text-[#eee9e1]">
                <p>
                  Prefer to talk directly? Call{' '}
                  <a
                    href="tel:+17788584942"
                    className="text-gold underline-offset-4 hover:underline"
                    onClick={() => trackPhoneCall('778-858-4942')}
                  >
                    778-858-4942
                  </a>
                </p>
                <p>
                  Or email{' '}
                  <a
                    href="mailto:info@restnest.ca"
                    className="text-gold underline-offset-4 hover:underline"
                    onClick={() => trackEmailClick('info@restnest.ca')}
                  >
                    info@restnest.ca
                  </a>
                </p>
              </div>
            </div>

            <div id="inquiry" className="scroll-mt-24 rounded-[9px] bg-[#fffdf9] p-6 text-dark md:p-9">
              {panel === 'estimate' && (
                <form onSubmit={submitEstimate}>
                  <div ref={panelRef} tabIndex={-1} className="focus:outline-none">
                    <h3 className={`${cardH3} md:text-[1.9rem]`}>Tell us about your home</h3>
                    <p className="mt-2 text-sm text-[#554d43]/90">All fields are required except dates.</p>

                    {status === 'error' && (
                      <div
                        role="alert"
                        className="mt-5 border-l-2 border-red-600 bg-red-50 p-3 text-sm text-red-800"
                      >
                        <p className="font-medium">We could not send your request.</p>
                        <p className="mt-1 text-red-700">{errorMessage}</p>
                        <p className="mt-1 text-red-700">
                          Please try again, or call 778-858-4942 and we’ll take the details from there.
                        </p>
                      </div>
                    )}

                    <div className="mt-6 grid gap-5 sm:grid-cols-2">
                      <label className={`${fieldLabelClass} sm:col-span-2`}>
                        Full name
                        <input
                          type="text"
                          name="name"
                          autoComplete="name"
                          required
                          className={fieldClass}
                          value={estimate.name}
                          onChange={(event) => handleEstimateChange('name', event.target.value)}
                        />
                      </label>

                      <label className={fieldLabelClass}>
                        Email
                        <input
                          type="email"
                          name="email"
                          autoComplete="email"
                          required
                          className={fieldClass}
                          value={estimate.email}
                          onChange={(event) => handleEstimateChange('email', event.target.value)}
                        />
                      </label>

                      <label className={fieldLabelClass}>
                        Phone number
                        <input
                          type="tel"
                          name="phone"
                          autoComplete="tel"
                          required
                          className={fieldClass}
                          value={estimate.phone}
                          onChange={(event) => handleEstimateChange('phone', event.target.value)}
                        />
                      </label>

                      <label className={`${fieldLabelClass} sm:col-span-2`}>
                        Full property address
                        <input
                          type="text"
                          name="address"
                          autoComplete="street-address"
                          placeholder="Street, unit, city and postal code"
                          required
                          className={fieldClass}
                          value={estimate.address}
                          onChange={(event) => handleEstimateChange('address', event.target.value)}
                        />
                      </label>

                      <label className={fieldLabelClass}>
                        Bedrooms
                        <select
                          name="bedrooms"
                          required
                          className={fieldClass}
                          value={estimate.bedrooms}
                          onChange={(event) => handleEstimateChange('bedrooms', event.target.value)}
                        >
                          <option value="">Choose one</option>
                          {bedroomOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className={fieldLabelClass}>
                        Bathrooms
                        <input
                          type="number"
                          name="bathrooms"
                          min="0"
                          step="0.5"
                          required
                          className={fieldClass}
                          value={estimate.bathrooms}
                          onChange={(event) => handleEstimateChange('bathrooms', event.target.value)}
                        />
                      </label>

                      <label className={`${fieldLabelClass} sm:col-span-2`}>
                        Dates you plan to offer (optional)
                        <input
                          type="text"
                          name="dates"
                          placeholder="e.g. July and August"
                          maxLength={250}
                          className={fieldClass}
                          value={estimate.dates}
                          onChange={(event) => handleEstimateChange('dates', event.target.value)}
                        />
                      </label>
                    </div>

                    <button
                      type="submit"
                      className={`${solidButtonClass} mt-7 w-full`}
                      disabled={status === 'submitting'}
                    >
                      {status === 'submitting' ? 'Sending…' : 'Request an estimate'}
                    </button>

                    <p className="mt-3 text-xs leading-relaxed text-[#554d43]/85">
                      We use your contact and property details to assess your home, prepare an estimate and
                      follow up about rental services. See our{' '}
                      <a href="/privacy-policy" className="text-gold underline-offset-4 hover:underline">
                        Privacy Policy
                      </a>
                      .
                    </p>
                  </div>
                </form>
              )}

              {panel === 'received' && (
                <div ref={panelRef} tabIndex={-1} className="focus:outline-none">
                  <Eyebrow className="mb-3">Request received</Eyebrow>
                  <h3 className={`${cardH3} md:text-[1.9rem]`}>
                    Your estimate request is with our team
                  </h3>

                  <dl className="mt-6 divide-y divide-[#d2c7b7] border border-[#d2c7b7] text-sm">
                    <div className="flex items-start justify-between gap-4 p-3.5">
                      <dt className="flex-none text-[#554d43]/85">Hi</dt>
                      <dd className="text-right font-medium text-dark">{estimateFirstName}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 p-3.5">
                      <dt className="flex-none text-[#554d43]/85">Property</dt>
                      <dd className="text-right font-medium text-dark">{sentEstimate.address}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 p-3.5">
                      <dt className="flex-none text-[#554d43]/85">Layout</dt>
                      <dd className="whitespace-nowrap text-right font-medium text-dark">
                        {bedroomLabel} · {sentEstimate.bathrooms} bath
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 p-3.5">
                      <dt className="flex-none text-[#554d43]/85">We’ll reply to</dt>
                      <dd className="break-all text-right font-medium text-dark">{sentEstimate.email}</dd>
                    </div>
                    {sentEstimate.dates.trim() !== '' && (
                      <div className="flex items-start justify-between gap-4 p-3.5">
                        <dt className="flex-none text-[#554d43]/85">Dates offered</dt>
                        <dd className="text-right font-medium text-dark">{sentEstimate.dates}</dd>
                      </div>
                    )}
                  </dl>

                  <p className="mt-6 leading-relaxed text-[#554d43]">
                    A member of the RestNest team will review the location and rental eligibility, then send
                    your estimated gross rental revenue range to {sentEstimate.email} and give you a call to
                    talk it through.
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-[#554d43]/85">
                    Estimates are prepared from the address, size and dates you share. Your take-home amount
                    depends on availability, fees and operating costs.
                  </p>

                  <button
                    type="button"
                    onClick={() => setPanel('questionnaire')}
                    className={`${solidButtonClass} mt-7`}
                  >
                    Tell us about your rental plans
                  </button>
                  <p className="mt-3 text-xs text-[#554d43]/85">
                    Optional — it helps us prepare before we call.
                  </p>
                </div>
              )}

              {panel === 'questionnaire' && (
                <form onSubmit={submitQuestionnaire}>
                  <div ref={panelRef} tabIndex={-1} className="focus:outline-none">
                    <h3 className={`${cardH3} md:text-[1.9rem]`}>
                      Tell us about your rental plans
                    </h3>
                    <p className="mt-2 text-sm text-[#554d43]/90">
                      Answer any questions you’re ready to share. We’ll talk through the rest together.
                    </p>

                    {questionnaireStatus === 'error' && (
                      <div
                        role="alert"
                        className="mt-5 border-l-2 border-red-600 bg-red-50 p-3 text-sm text-red-800"
                      >
                        <p className="font-medium">We could not attach your answers to the request.</p>
                        <p className="mt-1 text-red-700">{errorMessage}</p>
                        <p className="mt-1 text-red-700">
                          Your estimate request is already with us — you can finish without these answers.
                        </p>
                      </div>
                    )}

                    <div className="mt-6 grid gap-5 sm:grid-cols-2">
                      <label className={fieldLabelClass}>
                        Why are you considering renting?
                        <select
                          name="goal"
                          className={fieldClass}
                          value={answers.goal}
                          onChange={(event) => handleAnswerChange('goal', event.target.value)}
                        >
                          <option value="">Choose one</option>
                          {goalOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className={fieldLabelClass}>
                        How do you rent today?
                        <select
                          name="situation"
                          className={fieldClass}
                          value={answers.situation}
                          onChange={(event) => handleAnswerChange('situation', event.target.value)}
                        >
                          <option value="">Choose one</option>
                          {situationOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className={fieldLabelClass}>
                        When would you like to start?
                        <input
                          type="text"
                          name="start"
                          placeholder="e.g. next summer or still deciding"
                          className={fieldClass}
                          value={answers.start}
                          onChange={(event) => handleAnswerChange('start', event.target.value)}
                        />
                      </label>

                      <label className={fieldLabelClass}>
                        When could guests stay?
                        <select
                          name="availability"
                          className={fieldClass}
                          value={answers.availability}
                          onChange={(event) => handleAnswerChange('availability', event.target.value)}
                        >
                          <option value="">Choose one</option>
                          {availabilityOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className={fieldLabelClass}>
                        Dates you’d like to keep for yourself
                        <input
                          type="text"
                          name="personal_dates"
                          placeholder="e.g. two weeks in August"
                          className={fieldClass}
                          value={answers.personalDates}
                          onChange={(event) => handleAnswerChange('personalDates', event.target.value)}
                        />
                      </label>

                      <label className={fieldLabelClass}>
                        Short-term rental licence status
                        <select
                          name="licence"
                          className={fieldClass}
                          value={answers.licence}
                          onChange={(event) => handleAnswerChange('licence', event.target.value)}
                        >
                          <option value="">Choose one</option>
                          {licenceOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>

                      {showManagerQuestions && (
                        <fieldset className="rounded border border-[#d2c7b7] p-4 sm:col-span-2">
                          <legend className="px-1 text-sm font-semibold text-dark">
                            Switching managers
                          </legend>
                          <div className="grid gap-5 sm:grid-cols-2">
                            <label className={fieldLabelClass}>
                              When does your agreement end?
                              <input
                                type="text"
                                name="agreement_end"
                                placeholder="e.g. March 2027"
                                className={fieldClass}
                                value={answers.agreementEnd}
                                onChange={(event) => handleAnswerChange('agreementEnd', event.target.value)}
                              />
                            </label>
                            <label className={fieldLabelClass}>
                              Any upcoming guest bookings?
                              <select
                                name="bookings"
                                className={fieldClass}
                                value={answers.bookings}
                                onChange={(event) => handleAnswerChange('bookings', event.target.value)}
                              >
                                <option value="">Choose one</option>
                                {bookingsOptions.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </fieldset>
                      )}

                      <label className={`${fieldLabelClass} sm:col-span-2`}>
                        Current listing link, if you have one
                        <input
                          type="url"
                          name="listing"
                          placeholder="https://"
                          className={fieldClass}
                          value={answers.listing}
                          onChange={(event) => handleAnswerChange('listing', event.target.value)}
                        />
                      </label>
                    </div>

                    <div className="mt-7 flex flex-wrap gap-3">
                      <button
                        type="submit"
                        className={solidButtonClass}
                        disabled={questionnaireStatus === 'submitting'}
                      >
                        {questionnaireStatus === 'submitting' ? 'Sending…' : 'Send my answers'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPanel('complete')}
                        className={outlineButtonClass}
                      >
                        Skip for now
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {panel === 'complete' && (
                <div ref={panelRef} tabIndex={-1} className="focus:outline-none">
                  <Eyebrow className="mb-3">Thank you</Eyebrow>
                  <h3 className={`${cardH3} md:text-[1.9rem]`}>
                    Your request is in good hands
                  </h3>
                  <p className="mt-4 leading-relaxed text-[#554d43]">
                    Your answers help the RestNest team prepare for your call. If anything about your
                    property changes before we speak, just reply to our email and we’ll update the review.
                  </p>
                  <p className="mt-4 text-sm leading-relaxed text-[#554d43]/85">
                    Reference{' '}
                    {inquiryId ? (
                      <span className="break-all font-medium text-[#554d43]/95">{inquiryId}</span>
                    ) : (
                      <span className="font-medium text-[#554d43]/95">management estimate request</span>
                    )}
                  </p>
                  <button type="button" onClick={restart} className={`${outlineButtonClass} mt-7`}>
                    Send another request
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="fixed bottom-8 left-8 z-50 flex">
        <a
          href="https://wa.me/17788584942"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Message RestNest on WhatsApp"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] shadow-lg transition-transform duration-300 hover:scale-110 md:h-16 md:w-16"
          onClick={() => trackEvent('click', 'contact', 'whatsapp_17788584942')}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="text-white"
          >
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
          </svg>
        </a>
      </div>
    </>
  )
}
