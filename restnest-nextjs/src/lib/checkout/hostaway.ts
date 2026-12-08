import 'server-only'
import { getListingFeeSettings, hostawayAccessToken } from '@/lib/guest-portal/hostaway'
import { hostawayFlag, hostawayMoneyCents as moneyCents, readCheckoutAddOns, selectCheckoutAddOns } from './add-ons'
import { CheckoutError, type CheckoutAddOnSelection, type MockProperty, type Quote, type QuoteComponent, type QuoteComponentKind, type Selection } from './domain'
import { decodeHostawayCharges, type HostawayCharge } from './financials'

async function read(path: string, body?: Record<string, unknown>, method = body ? 'POST' : 'GET') {
  const token = await hostawayAccessToken()
  const response = await fetch(`https://api.hostaway.com/v1/${path}`, {
    method, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) throw new Error('Hostaway read unavailable')
  const data = await response.json()
  if (data.status !== 'success') throw new Error('Hostaway returned an unsuccessful result')
  return data.result
}

/** Calculator only: no reservation, card, SetupIntent, coupon or payment is created. */
export async function readHostawayQuote(listingId: number, startingDate: string, endingDate: string, numberOfGuests: number, components?: { listingFeeSettingId: number; name: string; quantity?: number }[]) {
  if (!Number.isSafeInteger(listingId) || listingId < 1) throw new Error('Invalid listing')
  return read(`listings/${listingId}/calendar/priceDetails`, { startingDate, endingDate, numberOfGuests, version: 2, ...(components?.length ? { components } : {}) })
}

export async function verifyHostawayAvailability(listingId: number, quote: Pick<Quote, 'checkIn' | 'checkOut' | 'nights'>, options: { honorStayRules?: boolean } = {}) {
  const query = new URLSearchParams({ startDate: quote.checkIn, endDate: quote.checkOut })
  const calendar = await read(`listings/${listingId}/calendar?${query}`)
  if (!Array.isArray(calendar)) throw new Error('Hostaway calendar unavailable')
  const days = new Map(calendar.map(day => [day?.date, day]))
  const first = days.get(quote.checkIn)
  const last = days.get(quote.checkOut)
  const start = Date.parse(quote.checkIn)
  const nights = Array.from({ length: quote.nights }, (_, index) => new Date(start + index * 86_400_000).toISOString().slice(0, 10))
  const violatesStayRules = first && last && (hostawayFlag(first.closedOnArrival) || hostawayFlag(last.closedOnDeparture)
    || quote.nights < (first.minimumStay || 1) || (first.maximumStay > 0 && quote.nights > first.maximumStay))
  if (!first || !last || (options.honorStayRules !== false && violatesStayRules)
    || !nights.every(day => hostawayFlag(days.get(day)?.isAvailable))) {
    throw new CheckoutError('Those dates are no longer available. Start a new checkout.', 409)
  }
}

export async function requireCadHostawayListing(listingId: number) {
  if (!Number.isSafeInteger(listingId) || listingId < 1) throw new CheckoutError('Property unavailable.', 404)
  const listing = await read(`listings/${listingId}`)
  if (Number(listing?.id) !== listingId || listing?.currencyCode !== 'CAD') {
    throw new CheckoutError('This property does not have verified CAD pricing.', 409)
  }
}

export async function requireHostawayLiveStripe(listingId: number) {
  const result = await read(`stripe/publishableKey/${listingId}`)
  if (typeof result?.stripePublishableApiKey !== 'string' || !result.stripePublishableApiKey.startsWith('pk_live_')) {
    throw new CheckoutError('The payment account for this property is unavailable.', 503)
  }
}

type HostawayPriceComponent = {
  listingFeeSettingId?: unknown
  isDeleted?: unknown
  type?: unknown
  name?: unknown
  title?: unknown
  value?: unknown
  total?: unknown
  isIncludedInTotalPrice?: unknown
  quantity?: unknown
}

type HostawayPriceResult = {
  totalPrice?: unknown
  components?: unknown
}

function componentKind(component: HostawayPriceComponent, cents: number): QuoteComponentKind {
  const type = String(component.type ?? '').toLowerCase()
  const name = String(component.name ?? '').toLowerCase()
  const title = String(component.title ?? '').toLowerCase()
  const combined = `${type} ${name} ${title}`
  if (cents < 0 || combined.includes('discount') || combined.includes('coupon')) return 'discount'
  if (/accommodation|base\s*rate|night|stay|rent/.test(combined)) return 'accommodation'
  if (combined.includes('clean')) return 'cleaning'
  if (type === 'tax' || combined.includes(' tax') || combined.includes('vat') || combined.includes('gst')) return 'tax'
  if (type === 'fee' || combined.includes('fee')) return 'fee'
  return 'other'
}

function isIncludedInTotal(value: unknown) {
  if (value === false || value === 0) return false
  if (typeof value === 'string' && ['0', 'false'].includes(value.trim().toLowerCase())) return false
  return true
}

export function decodeHostawayQuote(input: Selection, property: MockProperty, raw: unknown, selectedAddOns: CheckoutAddOnSelection[] = []): Quote {
  if (input.propertyId !== property.id || input.guests > property.maxGuests) {
    throw new CheckoutError('This property cannot accommodate this selection.')
  }
  const result = raw && typeof raw === 'object' ? raw as HostawayPriceResult : null
  const totalCents = moneyCents(result?.totalPrice)
  if (totalCents === null || totalCents < 0) throw new CheckoutError('Hostaway returned an invalid price.', 502)

  const source = Array.isArray(result?.components) ? result.components as HostawayPriceComponent[] : []
  const confirmedIds = new Set<number>()
  const components: QuoteComponent[] = source.flatMap((component) => {
    if (!component || typeof component !== 'object' || hostawayFlag(component.isDeleted)
      || !isIncludedInTotal(component.isIncludedInTotalPrice)) return []
    const cents = moneyCents(component.total ?? component.value)
    if (cents === null) return []
    const id = Number(component.listingFeeSettingId)
    const selected = selectedAddOns.find(item => item.id === id)
    if (selected && cents >= 0 && hostawayFlag(component.isIncludedInTotalPrice)
      && Number(component.quantity ?? 1) === selected.quantity) confirmedIds.add(id)
    if (cents === 0 && !selected) return []
    const title = String(component.title ?? component.name ?? 'Hostaway price item')
    return [{
      title: selected && selected.quantity > 1 ? `${title} × ${selected.quantity}` : title,
      name: typeof component.name === 'string' ? component.name : undefined,
      cents,
      kind: selected ? 'fee' : componentKind(component, cents),
    }]
  })
  const representedCents = components.reduce((sum, component) => sum + component.cents, 0)
  if (selectedAddOns.some(({ id }) => !confirmedIds.has(id)) || (selectedAddOns.length > 0 && representedCents !== totalCents)) {
    throw new CheckoutError('Hostaway could not confirm the price of these add-ons. Review your selection and try again.', 409)
  }
  if (representedCents !== totalCents) {
    components.push({ title: 'Hostaway price adjustment', cents: totalCents - representedCents, kind: 'other' })
  }
  const nights = (Date.parse(input.checkOut) - Date.parse(input.checkIn)) / 86400000
  return { ...input, title: property.title, nights, currency: 'CAD', totalCents, components, selectedAddOns }
}

/** Read-only Hostaway pricing. It never creates a reservation or payment. */
export async function hostawayQuote(input: Selection, property: MockProperty, selectedAddOns: CheckoutAddOnSelection[] = []): Promise<Quote> {
  return (await hostawayPricedStay(input, property, selectedAddOns)).quote
}

export async function hostawayPricedStay(input: Selection, property: MockProperty, selectedAddOns: CheckoutAddOnSelection[] = []) {
  if (!property.hostawayListingId) throw new CheckoutError('This property is not connected to Hostaway pricing.', 409)
  try {
    const { hostawayListingId } = property
    const { checkIn, checkOut, guests } = input
    const [baseResult, feeSettings] = await Promise.all([
      readHostawayQuote(hostawayListingId, checkIn, checkOut, guests),
      getListingFeeSettings(hostawayListingId).catch(() => null),
    ])
    const baseline = decodeHostawayQuote(input, property, baseResult)
    if (!Array.isArray(feeSettings) && selectedAddOns.length) {
      throw new CheckoutError('Add-on availability is temporarily unavailable. Please try again.', 503)
    }
    const source = Array.isArray(baseResult?.components) ? baseResult.components as HostawayPriceComponent[] : []
    const includedIds = new Set(source.filter(component => component && !hostawayFlag(component.isDeleted)
      && isIncludedInTotal(component.isIncludedInTotalPrice)).map(component => Number(component.listingFeeSettingId)))
    const addOns = readCheckoutAddOns(Array.isArray(feeSettings) ? feeSettings : [], includedIds)
    if (!selectedAddOns.length) return { quote: { ...baseline, addOns }, financeField: baseResult?.components }
    const components = selectCheckoutAddOns(addOns, selectedAddOns)
    const result = await readHostawayQuote(hostawayListingId, checkIn, checkOut, guests, components)
    return { quote: { ...decodeHostawayQuote(input, property, result, selectedAddOns), addOns }, financeField: result?.components }
  } catch (error) {
    if (error instanceof CheckoutError) throw error
    throw new CheckoutError('Hostaway pricing is temporarily unavailable.', 503)
  }
}

export async function createHostawayCheckoutInquiry(listingId: number, quote: Quote, guest: import('./domain').GuestContact, financeField: unknown, reference: string) {
  if (!Array.isArray(financeField) || !financeField.length) throw new CheckoutError('Hostaway did not return booking price details.', 409)
  const reservation = await read('reservations?provider=' + encodeURIComponent(reference), {
    listingMapId: listingId, channelId: 2000, status: 'inquiry',
    arrivalDate: quote.checkIn, departureDate: quote.checkOut, numberOfGuests: quote.guests,
    guestName: guest.name, guestEmail: guest.email, guestPhone: guest.phone,
    totalPrice: quote.totalCents / 100, currency: quote.currency, financeField,
  })
  return reservation && { ...reservation, id: normalizeCheckoutId(reservation.id), listingMapId: normalizeCheckoutId(reservation.listingMapId) }
}

export async function attachHostawayCheckoutCard(reservationId: number, paymentMethodId: string) {
  const card = await read(`paymentCards/${reservationId}/addPaymentMethodId`, { paymentMethodId })
  return card && { ...card, reservationId: normalizeCheckoutId(card.reservationId) }
}

const normalizeCheckoutId = (value: unknown) => typeof value === 'string' && /^[1-9]\d{0,11}$/.test(value) ? Number(value) : value

export async function readHostawayCheckoutReservation(reservationId: number) {
  const reservation = await read(`reservations/${reservationId}?includePayments=1`)
  return reservation && { ...reservation, id: normalizeCheckoutId(reservation.id), listingMapId: normalizeCheckoutId(reservation.listingMapId) }
}

export async function findDirectHostawayBooking(listingId: number, arrivalDate: string, source: string) {
  const query = new URLSearchParams({
    listingId: String(listingId), channelId: '2000', arrivalStartDate: arrivalDate, arrivalEndDate: arrivalDate, limit: '100',
  })
  const reservations = await read(`reservations?${query}`)
  if (!Array.isArray(reservations)) throw new Error('Hostaway reservation search is unavailable')
  const matches = reservations.filter(booking => booking?.source === source && Number(booking.listingMapId) === listingId
    && booking.arrivalDate === arrivalDate && Number(booking.channelId) === 2000)
  if (matches.length !== 1) return null
  const id = normalizeCheckoutId(matches[0].id)
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null
}

export async function readHostawayCheckoutCharges(reservationId: number) {
  const charges = await read(`guestPayments/charges?reservationIds=${reservationId}&limit=500`)
  return Array.isArray(charges) ? charges.map(charge => charge && {
    ...charge, id: normalizeCheckoutId(charge.id), reservationId: normalizeCheckoutId(charge.reservationId),
  }) : charges
}

export async function confirmHostawayTransferInquiry(reservationId: number) {
  return confirmHostawayInquiry(reservationId)
}

export async function confirmHostawayInquiry(reservationId: number) {
  return read(`reservations/${reservationId}`, { status: 'new' }, 'PUT')
}

export async function cancelHostawayTransferInquiry(reservationId: number) {
  return read(`reservations/${reservationId}/statuses/cancelled`, { cancelledBy: 'host' }, 'PUT')
}

export async function recordHostawayTransferReceipt(reservationId: number, dueCents: number) {
  return read(`guestPayments/charges/${reservationId}`, {
    title: `RestNest e-transfer HA-${reservationId}`,
    amount: dueCents / 100,
    paymentMethod: 'bank_transfer',
    status: 'paid',
    scheduledDate: new Date().toISOString().slice(0, 19).replace('T', ' '),
  })
}

export async function recordHostawayDirectCardReceipt(reservationId: number, amountCents: number, reference: string) {
  return read(`guestPayments/charges/${reservationId}`, {
    title: reference,
    amount: amountCents / 100,
    paymentMethod: 'credit_card',
    status: 'paid',
    scheduledDate: new Date().toISOString().slice(0, 19).replace('T', ' '),
  })
}

export async function recordHostawayDirectCardRefund(reservationId: number, chargeId: number, amountCents: number, reference: string) {
  return read(`guestPayments/charges/${reservationId}/${chargeId}/refund`, {
    title: reference,
    amount: amountCents / 100,
  })
}

/** Call only after verifying the guest owns this reservation. Fake simulation IDs are rejected. */
export async function readHostawayCharges(reservationId: number): Promise<HostawayCharge[]> {
  if (!Number.isSafeInteger(reservationId) || reservationId < 1) throw new Error('Invalid reservation')
  const result = await read(`guestPayments/charges?reservationId=${reservationId}&limit=100`)
  const charges = decodeHostawayCharges(result)
  if (!charges) throw new Error('Invalid charge response')
  return charges.filter(charge => charge.reservationId === reservationId)
}

export function collectHostawayPayment(): never {
  throw new Error('External checkout is disabled until the test account and collection/authentication contract are verified.')
}
