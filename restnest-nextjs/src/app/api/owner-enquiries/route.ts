import { NextRequest, NextResponse } from 'next/server'
import { apiPost } from '@/lib/restnest-api'
import {
  CITY_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
  SITUATION_OPTIONS,
  GOAL_OPTIONS,
  TIMING_OPTIONS,
} from '@/lib/owner-enquiry-options'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isIn<T extends readonly string[]>(value: string, options: T): value is T[number] {
  return (options as readonly string[]).includes(value)
}

/**
 * Public owner-enquiry endpoint. Mirrors api/inquiries/route.ts: validate on
 * the server, forward to the Worker's /api/owner-enquiries (which does the
 * real validation, rate-limiting, honeypot check and city routing), and map
 * the Worker's status codes back to the browser. The Worker URL is never
 * exposed to the client — only this route handler sees it.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    // Honeypot: a filled company_website is a bot. Answer as if it worked so
    // the bot does not retry; store nothing. Mirrors the Worker's behaviour.
    if (typeof body.company_website === 'string' && body.company_website.trim()) {
      return NextResponse.json({ success: true, clientId: null })
    }

    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const city = typeof body.city === 'string' ? body.city.trim() : ''
    const mainGoal = typeof body.main_goal === 'string' ? body.main_goal.trim() : ''
    const timing = typeof body.timing === 'string' ? body.timing.trim() : ''

    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    }
    if (!email || !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'A valid email is required' }, { status: 400 })
    }
    if (!isIn(city, CITY_OPTIONS)) {
      return NextResponse.json({ error: 'Choose a valid city' }, { status: 400 })
    }
    if (!isIn(mainGoal, GOAL_OPTIONS)) {
      return NextResponse.json({ error: 'Choose a valid main goal' }, { status: 400 })
    }
    if (!isIn(timing, TIMING_OPTIONS)) {
      return NextResponse.json({ error: 'Choose a valid timing' }, { status: 400 })
    }

    const optionalEnum = (value: unknown, options: readonly string[]) => {
      if (value === undefined || value === null || value === '') return null
      if (typeof value !== 'string' || !options.includes(value.trim())) return undefined
      return value.trim()
    }
    const propertyType = optionalEnum(body.property_type, PROPERTY_TYPE_OPTIONS)
    if (propertyType === undefined) {
      return NextResponse.json({ error: 'Invalid property type' }, { status: 400 })
    }
    const situation = optionalEnum(body.current_situation, SITUATION_OPTIONS)
    if (situation === undefined) {
      return NextResponse.json({ error: 'Invalid situation' }, { status: 400 })
    }

    const bedrooms =
      body.bedrooms === undefined || body.bedrooms === null || body.bedrooms === ''
        ? null
        : Number(body.bedrooms)
    if (bedrooms !== null && (!Number.isFinite(bedrooms) || bedrooms < 0 || bedrooms > 100)) {
      return NextResponse.json({ error: 'Invalid bedroom count' }, { status: 400 })
    }
    const bathrooms =
      body.bathrooms === undefined || body.bathrooms === null || body.bathrooms === ''
        ? null
        : Number(body.bathrooms)
    if (bathrooms !== null && (!Number.isFinite(bathrooms) || bathrooms < 0 || bathrooms > 100)) {
      return NextResponse.json({ error: 'Invalid bathroom count' }, { status: 400 })
    }

    const utmKey = (value: unknown) =>
      typeof value === 'string' && value.trim() ? value.trim() : null

    const payload = {
      name,
      email,
      city,
      main_goal: mainGoal,
      timing,
      property_type: propertyType,
      current_situation: situation,
      bedrooms,
      bathrooms,
      phone: typeof body.phone === 'string' ? body.phone.trim() : null,
      address: typeof body.address === 'string' ? body.address.trim() : null,
      personal_use: typeof body.personal_use === 'string' ? body.personal_use.trim() : null,
      licensing_notes: typeof body.licensing_notes === 'string' ? body.licensing_notes.trim() : null,
      comments: typeof body.comments === 'string' ? body.comments.trim() : null,
      utm_source: utmKey(body.utm_source),
      utm_medium: utmKey(body.utm_medium),
      utm_campaign: utmKey(body.utm_campaign),
      utm_term: utmKey(body.utm_term),
      utm_content: utmKey(body.utm_content),
    }

    const data = await apiPost<{ ok?: boolean; clientId?: string | null }>('/api/owner-enquiries', payload)
    return NextResponse.json({ success: true, clientId: data.clientId ?? null })
  } catch (error) {
    const status = (error as Error & { status?: number }).status
    if (status === 429) {
      return NextResponse.json(
        { error: 'Too many enquiries. Please try again later.' },
        { status: 429 },
      )
    }
    if (status === 400) {
      const data = (error as Error & { data?: { error?: string; field?: string } }).data
      return NextResponse.json(
        { error: data?.error ?? 'Invalid enquiry' },
        { status: 400 },
      )
    }
    console.error('Error submitting owner enquiry:', error)
    return NextResponse.json(
      {
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    )
  }
}