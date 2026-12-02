import { NextRequest, NextResponse } from 'next/server'
import { hostawayCardSetupOrigin, hostawayReviewOrigin } from '@/lib/checkout/config'
import { balanceDueDate, CheckoutError, guestContact, selection } from '@/lib/checkout/domain'
import { requestedAddOns } from '@/lib/checkout/add-ons'
import { hostawayPricedStay, requireCadHostawayListing } from '@/lib/checkout/hostaway'
import { prepareHostawayCard, readHostawayCheckoutStatus, submitHostawayCheckout } from '@/lib/checkout/hostaway-onsite'
import { dueNowCents } from '@/lib/checkout/payment-schedule'
import { allowAttempt, clientIp, noStoreHeaders } from '@/lib/guest-portal/security'
import { hasPropertyAccess, propertyAccessCookieName } from '@/lib/property-access'
import { createServerClient } from '@/lib/supabase-server'

export const runtime = 'nodejs'

// Keep this under the property URL so the existing path-scoped access cookie is sent.
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const headers = noStoreHeaders()
  const origin = hostawayReviewOrigin()
  if (!origin || request.headers.get('host') !== new URL(origin).host) {
    return NextResponse.json({ error: 'Checkout is not available.' }, { status: 404, headers })
  }
  if (request.headers.get('origin') !== origin) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403, headers })
  }

  try {
    const raw = await request.text()
    if (raw.length > 8192) throw new CheckoutError('Request too large.', 413)
    let body: Record<string, unknown>
    try { body = JSON.parse(raw) } catch { throw new CheckoutError('Invalid request.') }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CheckoutError('Invalid request.')
    const { slug } = await params
    const action = body.action ?? 'review'
    if (typeof action !== 'string' || !['review', 'setup', 'submit', 'status'].includes(action)) {
      throw new CheckoutError('Invalid checkout action.')
    }
    if (action !== 'review' && hostawayCardSetupOrigin() !== origin) throw new CheckoutError('Card checkout is unavailable.', 404)
    const addOns = body.addOns === undefined ? [] : requestedAddOns(body.addOns)

    if (!await allowAttempt(`hostaway-review:${clientIp(request)}`, 30, '15 minutes')) {
      throw new CheckoutError('Too many checkout requests. Please try again later.', 429)
    }

    const { data: property, error } = await createServerClient().from('properties')
      .select('id,title,is_password_protected,hostaway_listing_id,max_guests,price_type,price_per_night,featured_image_url')
      .eq('slug', slug).eq('status', 'Published').eq('hidden', false).eq('hostaway_connected', true).maybeSingle()
    if (error) throw error
    if (!property || property.price_type === 'inquire' || !property.hostaway_listing_id) {
      throw new CheckoutError('Property unavailable.', 404)
    }
    if (property.is_password_protected) {
      const token = request.cookies.get(propertyAccessCookieName(property.id))?.value
      if (!await hasPropertyAccess(property.id, token)) throw new CheckoutError('Property unavailable.', 404)
    }
    if (action === 'status' || action === 'submit') {
      const status = await readHostawayCheckoutStatus(body, Number(property.hostaway_listing_id))
      if (action === 'status' || status.state !== 'not_submitted') return NextResponse.json(status, { headers })
    }

    const now = Date.now()
    const input = selection({ ...body, propertyId: property.id }, now)
    if (!Number.isSafeInteger(property.max_guests) || input.guests > property.max_guests) {
      throw new CheckoutError('This property cannot accommodate this selection.')
    }
    const listingId = Number(property.hostaway_listing_id)
    await requireCadHostawayListing(listingId)
    const { quote, financeField } = await hostawayPricedStay(input, {
      id: property.id, title: property.title, maxGuests: property.max_guests,
      nightlyRate: property.price_per_night, hostawayListingId: listingId, coverImageUrl: property.featured_image_url,
    }, addOns)
    if (quote.totalCents <= 0) throw new CheckoutError('Hostaway did not return a payable amount.', 409)

    const scheduledBalanceDate = balanceDueDate(input.checkIn, now)
    const expectedDueNowCents = dueNowCents({ totalCents: quote.totalCents, balanceDueDate: scheduledBalanceDate })
    if (action === 'setup' || action === 'submit') {
      if (body.acceptedTotal !== quote.totalCents || body.acceptedDue !== expectedDueNowCents
        || body.acceptedBalanceDate !== (scheduledBalanceDate ?? null)) {
        throw new CheckoutError('The booking price changed. Review the latest total before continuing.', 409)
      }
      const review = { quote, listingId, dueCents: expectedDueNowCents, balanceDate: scheduledBalanceDate ?? null }
      const guest = guestContact(body)
      const result = action === 'setup' ? await prepareHostawayCard(review, guest)
        : await submitHostawayCheckout(body, review, guest, financeField)
      return NextResponse.json(result, { headers })
    }
    return NextResponse.json({ quote, paymentSchedule: {
      expectedDueNowCents,
      expectedBalanceCents: quote.totalCents - expectedDueNowCents,
      balanceDueDate: scheduledBalanceDate ?? null,
    } }, { headers })
  } catch (error) {
    return NextResponse.json({ error: error instanceof CheckoutError ? error.message : 'Checkout quote temporarily unavailable.' },
      { status: error instanceof CheckoutError ? error.status : 503, headers })
  }
}
