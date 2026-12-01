import 'server-only'
import { CheckoutError, type Attempt, type Quote, type QuoteComponentKind } from './domain'
import { dueNowCents } from './payment-schedule'
import { guestGuideStore, guestPortalStore } from '@/lib/guest-portal/store'

const referenceFor = (id: string) => `RN-STG-${id.slice(0, 10).toUpperCase()}`

function splitName(value: string) {
  const parts = value.trim().split(/\s+/)
  return { first: parts.shift() || 'Guest', last: parts.join(' ') || 'Guest' }
}

async function propertyIdFor(attempt: Attempt) {
  const db = guestGuideStore()
  const direct = await db.from('properties').select('id').eq('id', attempt.property.id).maybeSingle()
  if (direct.data?.id) return direct.data.id as string
  if (attempt.property.hostawayListingId) {
    const mapped = await db.from('properties').select('id').eq('hostaway_listing_id', attempt.property.hostawayListingId).maybeSingle()
    if (mapped.data?.id) return mapped.data.id as string
  }
  const named = await db.from('properties').select('id').eq('title', attempt.property.title).maybeSingle()
  if (named.data?.id) return named.data.id as string
  throw new CheckoutError('This property is not synchronized with the staging dashboard.', 409)
}

async function ensureBooking(attempt: Attempt) {
  const db = guestGuideStore()
  const reference = attempt.mockReservationId || referenceFor(attempt.id)
  attempt.mockReservationId = reference
  const { first, last } = splitName(attempt.guest.name)
  const guestResult = await db.from('guests').upsert({
    first_name: first, last_name: last, email: attempt.guest.email, phone: attempt.guest.phone,
    source: 'website', source_details: 'RestNest staging checkout', is_active: true, booked: attempt.state === 'paid',
  }, { onConflict: 'email' }).select('id').single()
  if (guestResult.error || !guestResult.data?.id) throw guestResult.error || new Error('Staging guest could not be saved')

  const mappedPropertyId = await propertyIdFor(attempt)
  const componentTotal = (...kinds: QuoteComponentKind[]) => attempt.quote.components
    .filter((component) => kinds.includes(component.kind))
    .reduce((total, component) => total + component.cents, 0)
  const accommodation = componentTotal('accommodation')
  const cleaning = componentTotal('cleaning')
  const taxes = componentTotal('tax')
  const paid = attempt.state === 'paid'
  const paidCents = paid ? dueNowCents(attempt.quote) : 0
  const failed = attempt.state === 'failed'
  const stripeTest = attempt.paymentProvider === 'stripe_test'
  const details = failed ? `Staging checkout stopped: ${attempt.message || attempt.outcome || 'payment failed'}`
    : paid && stripeTest ? 'Stripe sandbox payment completed. No live Hostaway reservation was created.'
      : paid ? 'Staging checkout completed. No live Hostaway reservation or Stripe charge was created.'
      : 'Staging checkout created. Payment simulation is pending.'
  const booking = {
    guest_id: guestResult.data.id,
    property_id: mappedPropertyId,
    booking_property_title: attempt.property.title,
    check_in_date: attempt.quote.checkIn,
    check_out_date: attempt.quote.checkOut,
    guests_adults: attempt.quote.guests,
    guests_children: 0,
    guests_pets: 0,
    base_price: accommodation / 100,
    nightly_rate: accommodation / 100 / attempt.quote.nights,
    cleaning_fee: cleaning / 100,
    taxes: taxes / 100,
    total_price: attempt.quote.totalCents / 100,
    currency: attempt.quote.currency,
    payment_status: paid ? (paidCents === attempt.quote.totalCents ? 'paid' : 'partial') : 'pending',
    payment_method: paid ? (stripeTest ? 'stripe_test' : 'staging_simulation') : null,
    payment_date: paid ? new Date().toISOString() : null,
    deposit_amount: paidCents / 100,
    deposit_paid: paid,
    status: paid ? 'confirmed' : 'tentative',
    confirmation_code: reference,
    platform: 'restnest_staging',
    special_requests: details,
  }
  const existing = await db.from('bookings').select('id').eq('confirmation_code', reference).maybeSingle()
  if (existing.error) throw existing.error
  if (existing.data?.id && attempt.state === 'quoted') return existing.data.id as string
  const bookingResult = existing.data?.id
    ? await db.from('bookings').update(booking).eq('id', existing.data.id).select('id').single()
    : await db.from('bookings').insert(booking).select('id').single()
  if (bookingResult.error || !bookingResult.data?.id) throw bookingResult.error || new Error('Staging booking could not be saved')
  return bookingResult.data.id as string
}

export class StagingCheckoutProjection {
  async load(id: string, owner: string): Promise<Attempt | null> {
    const { data, error } = await guestGuideStore().from('staging_checkout_attempts')
      .select('attempt').eq('id', id).eq('owner_hash', owner).maybeSingle()
    if (error) throw error
    return (data?.attempt as Attempt | undefined) ?? null
  }

  async loadById(id: string): Promise<Attempt | null> {
    const { data, error } = await guestGuideStore().from('staging_checkout_attempts')
      .select('attempt').eq('id', id).maybeSingle()
    if (error) throw error
    return (data?.attempt as Attempt | undefined) ?? null
  }

  async prepare(attempt: Attempt) {
    const query = guestGuideStore().from('staging_checkout_attempts')
      .update({ state: attempt.state, attempt, updated_at: new Date().toISOString() })
      .eq('id', attempt.id).eq('owner_hash', attempt.owner).eq('state', 'quoted')
      .gt('expires_at', new Date().toISOString())
    const revision = attempt.quote.revision
    const { data, error } = await (revision ? query.eq('attempt->quote->>revision', revision) : query.is('attempt->quote->>revision', null))
      .select('id').maybeSingle()
    if (error) throw error
    if (!data) throw new CheckoutError('This checkout has changed. Refresh its status before continuing.', 409)
  }

  async reprice(attempt: Attempt, quote: Quote) {
    const { data, error } = await guestGuideStore().rpc('reprice_staging_checkout', {
      target_id: attempt.id, checkout_owner: attempt.owner,
      expected_revision: attempt.quote.revision ?? null, next_quote: quote,
    })
    if (error?.code === '22023') throw new CheckoutError(error.message, 409)
    if (error || !data) throw error || new Error('Missing updated checkout')
    return data as Attempt
  }

  async save(attempt: Attempt) {
    const bookingId = await ensureBooking(attempt)
    const reference = attempt.mockReservationId || referenceFor(attempt.id)
    attempt.mockReservationId = reference
    const { error } = await guestGuideStore().from('staging_checkout_attempts').upsert({
      id: attempt.id,
      owner_hash: attempt.owner,
      reservation_number: reference,
      booking_id: bookingId,
      guest_email: attempt.guest.email,
      state: attempt.state,
      stripe_payment_intent_id: attempt.stripePaymentIntentId ?? null,
      stripe_payment_status: attempt.stripePaymentStatus ?? null,
      stripe_last_event_id: attempt.stripeLastEventId ?? null,
      expires_at: new Date(attempt.expiresAt).toISOString(),
      attempt,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id', ignoreDuplicates: attempt.state === 'quoted' })
    if (error) throw error
    if (attempt.state === 'paid') {
      const { error: linkError } = await guestPortalStore().rpc('link_verified_guest_booking', {
        guest_email: attempt.guest.email,
        booking_id: reference,
      })
      if (linkError) throw linkError
    }
  }
}
