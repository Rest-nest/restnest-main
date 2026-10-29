import 'server-only'
import { hostawayAccessToken } from '@/lib/guest-portal/hostaway'
import { CheckoutError, type MockProperty, type Quote, type QuoteComponent, type QuoteComponentKind, type Selection } from './domain'
import { decodeHostawayCharges, type HostawayCharge } from './financials'

async function read(path: string, calculation?: Record<string, unknown>) {
  const token = await hostawayAccessToken()
  const response = await fetch(`https://api.hostaway.com/v1/${path}`, {
    method: calculation ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(calculation ? { 'Content-Type': 'application/json' } : {}) },
    ...(calculation ? { body: JSON.stringify(calculation) } : {}),
  })
  if (!response.ok) throw new Error('Hostaway read unavailable')
  const data = await response.json()
  if (data.status !== 'success') throw new Error('Hostaway returned an unsuccessful result')
  return data.result
}

/** Calculator only: no reservation, card, SetupIntent, coupon or payment is created. */
export async function readHostawayQuote(listingId: number, startingDate: string, endingDate: string, numberOfGuests: number) {
  if (!Number.isSafeInteger(listingId) || listingId < 1) throw new Error('Invalid listing')
  return read(`listings/${listingId}/calendar/priceDetails`, { startingDate, endingDate, numberOfGuests, version: 2 })
}

type HostawayPriceComponent = {
  type?: unknown
  name?: unknown
  title?: unknown
  value?: unknown
  total?: unknown
  isIncludedInTotalPrice?: unknown
}

type HostawayPriceResult = {
  totalPrice?: unknown
  components?: unknown
  extraComponents?: unknown
  selectedComponents?: unknown
}

const moneyCents = (value: unknown) => {
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? Math.round(amount * 100) : null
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

export function decodeHostawayQuote(input: Selection, property: MockProperty, raw: unknown): Quote {
  if (input.propertyId !== property.id || input.guests > property.maxGuests) {
    throw new CheckoutError('This property cannot accommodate this selection.')
  }
  const result = raw && typeof raw === 'object' ? raw as HostawayPriceResult : null
  const totalCents = moneyCents(result?.totalPrice)
  if (totalCents === null || totalCents < 0) throw new CheckoutError('Hostaway returned an invalid price.', 502)

  // Hostaway's `components` collection is the authoritative breakdown for
  // `totalPrice`. `extraComponents` contains optional extras and must not be
  // charged unless a future checkout flow explicitly selects one.
  const source = Array.isArray(result?.components)
    ? result.components as HostawayPriceComponent[]
    : []
  const components: QuoteComponent[] = source.flatMap((component) => {
    if (!component || typeof component !== 'object' || !isIncludedInTotal(component.isIncludedInTotalPrice)) return []
    const cents = moneyCents(component.total ?? component.value)
    if (cents === null || cents === 0) return []
    return [{
      title: String(component.title ?? component.name ?? 'Hostaway price item'),
      name: typeof component.name === 'string' ? component.name : undefined,
      cents,
      kind: componentKind(component, cents),
    }]
  })
  const representedCents = components.reduce((sum, component) => sum + component.cents, 0)
  if (representedCents !== totalCents) {
    components.push({ title: 'Hostaway price adjustment', cents: totalCents - representedCents, kind: 'other' })
  }
  const nights = (Date.parse(input.checkOut) - Date.parse(input.checkIn)) / 86400000
  return { ...input, title: property.title, nights, currency: 'CAD', totalCents, components }
}

/** Read-only Hostaway pricing. It never creates a reservation or payment. */
export async function hostawayQuote(input: Selection, property: MockProperty): Promise<Quote> {
  if (!property.hostawayListingId) throw new CheckoutError('This property is not connected to Hostaway pricing.', 409)
  try {
    const result = await readHostawayQuote(property.hostawayListingId, input.checkIn, input.checkOut, input.guests)
    return decodeHostawayQuote(input, property, result)
  } catch (error) {
    if (error instanceof CheckoutError) throw error
    throw new CheckoutError('Hostaway pricing is temporarily unavailable.', 503)
  }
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
