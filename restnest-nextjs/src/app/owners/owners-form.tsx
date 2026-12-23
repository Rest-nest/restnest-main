'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  trackContactSubmit,
  trackEvent,
  trackPageView,
} from '@/lib/analytics'
import {
  CITY_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
  SITUATION_OPTIONS,
  GOAL_OPTIONS,
  TIMING_OPTIONS,
  BEDROOM_OPTIONS,
} from '@/lib/owner-enquiry-options'

const fieldClass =
  'mt-2 w-full rounded border border-[#958875] bg-white px-3 py-2.5 text-dark transition-colors duration-200 placeholder:text-dark/40 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold'

const fieldLabelClass = 'block min-w-0 text-sm font-medium text-dark/80'

const solidButtonClass =
  'inline-flex items-center justify-center bg-gold px-8 py-3.5 text-sm font-medium uppercase tracking-[0.18em] text-white transition-colors duration-300 hover:bg-[#947b5c] disabled:cursor-not-allowed disabled:opacity-60'

const cardH3 = 'font-serif text-[1.75rem] font-light leading-[1.16] text-dark'

const displayH2Inverse =
  'font-serif font-light leading-[1.08] tracking-[-0.025em] text-[2.15rem] text-white md:text-[2.7rem] lg:text-[3.4rem]'

function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-xs font-semibold uppercase tracking-[0.2em] text-gold md:text-sm ${className}`}>
      {children}
    </p>
  )
}

type Panel = 'form' | 'success'
type SubmitStatus = 'idle' | 'submitting' | 'error'

const emptyForm = {
  name: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  property_type: '',
  bedrooms: '',
  bathrooms: '',
  current_situation: '',
  main_goal: '',
  timing: '',
  personal_use: '',
  licensing_notes: '',
  comments: '',
}

type FormState = typeof emptyForm

async function readError(response: Response, fallback: string): Promise<string> {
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

export default function OwnersForm({ initialCity }: { initialCity?: string }) {
  const [panel, setPanel] = useState<Panel>('form')
  const [form, setForm] = useState<FormState>({ ...emptyForm, city: initialCity ?? '' })
  const [clientId, setClientId] = useState('')
  const [status, setStatus] = useState<SubmitStatus>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const panelRef = useRef<HTMLDivElement | null>(null)
  const honeypotRef = useRef<HTMLInputElement | null>(null)
  const utmRef = useRef<Record<string, string>>({})

  useEffect(() => {
    trackPageView(window.location.href, 'Owner Enquiry | RestNest')
    trackEvent('view_content', 'owner', 'Owner Enquiry Form')

    const params = new URLSearchParams(window.location.search)
    const utm: Record<string, string> = {}
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
      const value = params.get(key)
      if (value) utm[key] = value
    }
    utmRef.current = utm

    if (initialCity && CITY_OPTIONS.includes(initialCity as (typeof CITY_OPTIONS)[number])) {
      setForm((prev) => ({ ...prev, city: initialCity }))
    }
  }, [initialCity])

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [panel])

  const handleChange = (field: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    if (status === 'error') {
      setStatus('idle')
      setErrorMessage('')
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('submitting')
    setErrorMessage('')

    try {
      const response = await fetch('/api/owner-enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          company_website: honeypotRef.current?.value ?? '',
          ...utmRef.current,
        }),
      })

      if (!response.ok) {
        throw new Error(await readError(response, 'Failed to submit your enquiry'))
      }

      const data = (await response.json()) as { clientId?: string | null }
      setClientId(data.clientId ?? '')
      setStatus('idle')
      setPanel('success')
      trackContactSubmit()
      trackEvent('generate_lead', 'owner_lead', 'Owner Enquiry')
    } catch (error) {
      console.error('Owner enquiry submission error:', error)
      setErrorMessage(error instanceof Error ? error.message : 'Unknown error')
      setStatus('error')
    }
  }

  const restart = () => {
    setForm({ ...emptyForm, city: initialCity ?? '' })
    setClientId('')
    setStatus('idle')
    setErrorMessage('')
    setPanel('form')
  }

  return (
    <section id="owner-enquiry" className="bg-dark py-16 text-[#fffdf9] md:py-24">
      <div className="container mx-auto px-4 md:px-8">
        <div className="mx-auto grid max-w-5xl items-start gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
          <div>
            <Eyebrow className="mb-4">Talk to RestNest</Eyebrow>
            <h2 className={displayH2Inverse}>Ready to discuss your property?</h2>
            <p className="mt-5 max-w-[61ch] leading-relaxed text-[#eee9e1]">
              Share a few details about your home and your plans. A RestNest team member will review
              the location and rental eligibility, then reach out to talk through your options —
              no obligation, no pressure.
            </p>

            <div className="mt-8 space-y-2 text-[#eee9e1]">
              <p>
                Prefer to talk directly? Call{' '}
                <a href="tel:+17788584942" className="text-gold underline-offset-4 hover:underline">
                  778-858-4942
                </a>
              </p>
              <p>
                Or email{' '}
                <a href="mailto:info@restnest.ca" className="text-gold underline-offset-4 hover:underline">
                  info@restnest.ca
                </a>
              </p>
            </div>
          </div>

          <div className="rounded-[9px] bg-[#fffdf9] p-6 text-dark md:p-9">
            {panel === 'form' && (
              <form onSubmit={submit}>
                <div ref={panelRef} tabIndex={-1} className="focus:outline-none">
                  <h3 className={`${cardH3} md:text-[1.9rem]`}>Tell us about your property</h3>
                  <p className="mt-2 text-sm text-[#554d43]/90">
                    Fields marked with * are required.
                  </p>

                  {status === 'error' && (
                    <div
                      role="alert"
                      className="mt-5 border-l-2 border-red-600 bg-red-50 p-3 text-sm text-red-800"
                    >
                      <p className="font-medium">We could not send your enquiry.</p>
                      <p className="mt-1 text-red-700">{errorMessage}</p>
                      <p className="mt-1 text-red-700">
                        Please try again, or call 778-858-4942 and we&apos;ll take the details from there.
                      </p>
                    </div>
                  )}

                  {/* Honeypot: invisible to humans, traps bots. */}
                  <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                    <label htmlFor="company_website">Company website</label>
                    <input
                      id="company_website"
                      name="company_website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      ref={honeypotRef}
                    />
                  </div>

                  <div className="mt-6 grid gap-5 sm:grid-cols-2">
                    <label className={`${fieldLabelClass} sm:col-span-2`}>
                      Full name *
                      <input
                        type="text"
                        name="name"
                        autoComplete="name"
                        required
                        className={fieldClass}
                        value={form.name}
                        onChange={(event) => handleChange('name', event.target.value)}
                      />
                    </label>

                    <label className={fieldLabelClass}>
                      Email *
                      <input
                        type="email"
                        name="email"
                        autoComplete="email"
                        required
                        className={fieldClass}
                        value={form.email}
                        onChange={(event) => handleChange('email', event.target.value)}
                      />
                    </label>

                    <label className={fieldLabelClass}>
                      Phone number
                      <input
                        type="tel"
                        name="phone"
                        autoComplete="tel"
                        className={fieldClass}
                        value={form.phone}
                        onChange={(event) => handleChange('phone', event.target.value)}
                      />
                    </label>

                    <label className={`${fieldLabelClass} sm:col-span-2`}>
                      Property address
                      <input
                        type="text"
                        name="address"
                        autoComplete="street-address"
                        placeholder="Street, unit, city and postal code"
                        className={fieldClass}
                        value={form.address}
                        onChange={(event) => handleChange('address', event.target.value)}
                      />
                    </label>

                    <label className={fieldLabelClass}>
                      City *
                      <select
                        name="city"
                        required
                        className={fieldClass}
                        value={form.city}
                        onChange={(event) => handleChange('city', event.target.value)}
                      >
                        <option value="">Choose one</option>
                        {CITY_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={fieldLabelClass}>
                      Property type
                      <select
                        name="property_type"
                        className={fieldClass}
                        value={form.property_type}
                        onChange={(event) => handleChange('property_type', event.target.value)}
                      >
                        <option value="">Choose one</option>
                        {PROPERTY_TYPE_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={fieldLabelClass}>
                      Bedrooms
                      <select
                        name="bedrooms"
                        className={fieldClass}
                        value={form.bedrooms}
                        onChange={(event) => handleChange('bedrooms', event.target.value)}
                      >
                        <option value="">Choose one</option>
                        {BEDROOM_OPTIONS.map((option) => (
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
                        className={fieldClass}
                        value={form.bathrooms}
                        onChange={(event) => handleChange('bathrooms', event.target.value)}
                      />
                    </label>

                    <label className={`${fieldLabelClass} sm:col-span-2`}>
                      How is the property rented today?
                      <select
                        name="current_situation"
                        className={fieldClass}
                        value={form.current_situation}
                        onChange={(event) => handleChange('current_situation', event.target.value)}
                      >
                        <option value="">Choose one</option>
                        {SITUATION_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={fieldLabelClass}>
                      Main goal *
                      <select
                        name="main_goal"
                        required
                        className={fieldClass}
                        value={form.main_goal}
                        onChange={(event) => handleChange('main_goal', event.target.value)}
                      >
                        <option value="">Choose one</option>
                        {GOAL_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={fieldLabelClass}>
                      Timing *
                      <select
                        name="timing"
                        required
                        className={fieldClass}
                        value={form.timing}
                        onChange={(event) => handleChange('timing', event.target.value)}
                      >
                        <option value="">Choose one</option>
                        {TIMING_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={`${fieldLabelClass} sm:col-span-2`}>
                      Personal use or dates you&apos;d like to keep
                      <input
                        type="text"
                        name="personal_use"
                        placeholder="e.g. two weeks in August"
                        className={fieldClass}
                        value={form.personal_use}
                        onChange={(event) => handleChange('personal_use', event.target.value)}
                      />
                    </label>

                    <label className={`${fieldLabelClass} sm:col-span-2`}>
                      Licensing notes
                      <input
                        type="text"
                        name="licensing_notes"
                        placeholder="e.g. application in progress"
                        className={fieldClass}
                        value={form.licensing_notes}
                        onChange={(event) => handleChange('licensing_notes', event.target.value)}
                      />
                    </label>

                    <label className={`${fieldLabelClass} sm:col-span-2`}>
                      Anything else we should know?
                      <textarea
                        name="comments"
                        rows={4}
                        className={fieldClass}
                        value={form.comments}
                        onChange={(event) => handleChange('comments', event.target.value)}
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    className={`${solidButtonClass} mt-7 w-full`}
                    disabled={status === 'submitting'}
                  >
                    {status === 'submitting' ? 'Sending…' : 'Send my enquiry'}
                  </button>

                  <p className="mt-3 text-xs leading-relaxed text-[#554d43]/85">
                    We use your details to assess your home and follow up about rental services. See
                    our{' '}
                    <a href="/privacy-policy" className="text-gold underline-offset-4 hover:underline">
                      Privacy Policy
                    </a>
                    .
                  </p>
                </div>
              </form>
            )}

            {panel === 'success' && (
              <div ref={panelRef} tabIndex={-1} className="focus:outline-none">
                <Eyebrow className="mb-3">Thank you</Eyebrow>
                <h3 className={`${cardH3} md:text-[1.9rem]`}>
                  Your enquiry is with our team
                </h3>
                <p className="mt-4 leading-relaxed text-[#554d43]">
                  A RestNest team member will review your property and reach out to talk through
                  your rental plans. If anything changes before we speak, just reply to our email
                  and we&apos;ll update the review.
                </p>
                {clientId && (
                  <p className="mt-4 text-sm leading-relaxed text-[#554d43]/85">
                    Reference{' '}
                    <span className="break-all font-medium text-[#554d43]/95">{clientId}</span>
                  </p>
                )}
                <button type="button" onClick={restart} className={`${solidButtonClass} mt-7`}>
                  Send another enquiry
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}