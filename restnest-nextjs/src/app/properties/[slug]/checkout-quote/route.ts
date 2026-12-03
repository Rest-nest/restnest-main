import { NextRequest, NextResponse } from 'next/server'
import { directCardCheckoutOrigin, hostawayCardSetupOrigin, hostawayEtransferSettings, hostawayReviewOrigin } from '@/lib/checkout/config'
import { captureDirectCard, directCardStatus, ownedDirectPayment, prepareDirectBooking } from '@/lib/checkout/direct-card'
import { balanceDueDate, CheckoutError, guestContact, selection } from '@/lib/checkout/domain'
import { requestedAddOns } from '@/lib/checkout/add-ons'
import { hostawayPricedStay, requireCadHostawayListing } from '@/lib/checkout/hostaway'
import { prepareHostawayCard, prepareHostawayTransfer, readHostawayCheckoutStatus, submitHostawayCheckout, submitHostawayTransfer } from '@/lib/checkout/hostaway-onsite'
import { dueNowCents } from '@/lib/checkout/payment-schedule'
import { hostawayCreditComponent, validLiveCredit } from '@/lib/checkout/hostaway-credit'
import { availableTransferRewards } from '@/lib/checkout/hostaway-transfer-rewards'
import { allowAttempt, clientIp, guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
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
    if (typeof action !== 'string' || !['review', 'setup', 'submit', 'status', 'rewards', 'transfer_setup', 'transfer_submit'].includes(action)) {
      throw new CheckoutError('Invalid checkout action.')
    }
    const directCard = directCardCheckoutOrigin() === origin
    const card = process.env.RESTNEST_DIRECT_CARD_ENABLED === 'true' ? directCard : hostawayCardSetupOrigin() === origin
    const transfer = hostawayEtransferSettings()
    if ((action === 'setup' || action === 'submit') && !card) throw new CheckoutError('Card checkout is unavailable.', 404)
    const isTransfer = action === 'transfer_setup' || action === 'transfer_submit'
    if ((isTransfer || action === 'rewards') && !transfer) throw new CheckoutError('E-transfer is unavailable.', 404)
    if (action === 'status' && !card && !transfer && body.direct !== true) throw new CheckoutError('Checkout is unavailable.', 404)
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
    const directPayment = body.direct === true && ['status', 'submit'].includes(action) ? await ownedDirectPayment(body) : null
    if (directPayment) {
      if (!directPayment.details || directPayment.listing_id !== Number(property.hostaway_listing_id)
        || directPayment.details.review.quote.propertyId !== property.id) throw new CheckoutError('Payment not found.', 404)
      if (action === 'status') return NextResponse.json(await directCardStatus(directPayment), { headers })
      if (!directCard) throw new CheckoutError('Card checkout is unavailable.', 404)
    } else if (action === 'submit' && directCard) {
      throw new CheckoutError('The checkout changed. Start a new card payment.', 409)
    } else if (action === 'status' || action === 'submit' || action === 'transfer_submit') {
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
    const points = isTransfer ? body.points ?? 0 : 0
    if (action === 'rewards' || (isTransfer && points !== 0)) {
      const guest = guestContact(body)
      const rewards = await availableTransferRewards(quote, (await guestSession(request))?.email ?? null, guest.email)
      if (action === 'rewards') return NextResponse.json(rewards, { headers })
      if (rewards.status !== 'available') throw new CheckoutError('Sign in with the email used for this booking to use points.', 401)
      if (!validLiveCredit(points, rewards.maxPoints)) throw new CheckoutError('Select an available credit in multiples of 100 points.', 409)
    }
    if (typeof points !== 'number') throw new CheckoutError('Invalid rewards credit.')
    const totalCents = quote.totalCents - points
    const expectedDueNowCents = dueNowCents({ totalCents, balanceDueDate: scheduledBalanceDate })
    if (action !== 'review') {
      if (body.acceptedTotal !== totalCents || body.acceptedDue !== expectedDueNowCents
        || body.acceptedBalanceDate !== (scheduledBalanceDate ?? null)) {
        throw new CheckoutError('The booking price changed. Review the latest total before continuing.', 409)
      }
      const review = { quote: { ...quote, totalCents }, listingId, dueCents: expectedDueNowCents, balanceDate: scheduledBalanceDate ?? null }
      const guest = guestContact(body)
      if (points > 0 && (!Array.isArray(financeField) || financeField.length === 0)) {
        throw new CheckoutError('The provider did not return enough price details to apply a credit.', 409)
      }
      const result = action === 'setup' ? directCard
        ? await prepareDirectBooking(review, guest, financeField, (await guestSession(request))?.email ?? null, origin)
        : await prepareHostawayCard(review, guest, (await guestSession(request))?.email ?? null, origin)
        : action === 'submit' ? directPayment
          ? await captureDirectCard(directPayment, { review, guest })
          : await submitHostawayCheckout(body, review, guest, financeField)
        : action === 'transfer_setup' ? prepareHostawayTransfer()
        : await submitHostawayTransfer(body, review, guest,
          points > 0 ? [...financeField, hostawayCreditComponent(points)] : financeField, transfer!.email, points)
      return NextResponse.json(result, { headers })
    }
    return NextResponse.json({ quote, methods: { card, etransfer: Boolean(transfer) }, paymentSchedule: {
      expectedDueNowCents,
      expectedBalanceCents: quote.totalCents - expectedDueNowCents,
      balanceDueDate: scheduledBalanceDate ?? null,
    } }, { headers })
  } catch (error) {
    return NextResponse.json({ error: error instanceof CheckoutError ? error.message : 'Checkout quote temporarily unavailable.' },
      { status: error instanceof CheckoutError ? error.status : 503, headers })
  }
}
