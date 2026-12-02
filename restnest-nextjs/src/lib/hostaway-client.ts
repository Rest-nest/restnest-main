'use client'

export interface PriceBreakdown {
  basePrice: number
  cleaningFee: number
  taxAmount: number
  totalPrice: number
  currency: string
  nights: number
  pricePerNight: number
  components: PriceBreakdownComponent[]
}

export type PriceComponentKind = 'accommodation' | 'cleaning' | 'tax' | 'fee' | 'discount' | 'other'

export interface PriceBreakdownComponent {
  title: string
  amount: number
  kind: PriceComponentKind
  name?: string
}

export interface CalendarDay {
  date: string
  isAvailable: boolean
  price: number
  minimumStay: number
  maximumStay?: number
  closedOnArrival?: boolean
  closedOnDeparture?: boolean
}

export interface HostawayBookingRequest {
  listingId: number
  checkIn: string
  checkOut: string
  guests: number
  guestName: string
  guestEmail: string
  guestPhone: string
  totalPrice?: number
  basePrice?: number
  cleaningFee?: number
  taxAmount?: number
  currency?: string
}

export interface HostawayBookingResponse {
  reservationId: string
  checkoutUrl: string
}

interface HostawayApiResponse<T> {
  status: string
  result: T
}

interface CalendarApiDay {
  date: string
  isAvailable: number
  minimumStay: number
  maximumStay?: number
  closedOnArrival?: boolean | number | null
  closedOnDeparture?: boolean | number | null
  price?: number
}

interface PriceComponent {
  type?: string
  name?: string
  title?: string
  value?: number | string
  total?: number | string
  isTax?: boolean
  isIncludedInTotalPrice?: boolean | number | string
}

interface PriceDetailsResult {
  totalPrice?: number | string
  components?: PriceComponent[]
  extraComponents?: PriceComponent[]
  selectedComponents?: PriceComponent[]
}

interface ReservationResult {
  id: string | number
  guestPortalUrl?: string
  guestAccessToken?: string
}

export const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const getPriceCalculation = async (
  listingId: number,
  startDate: string,
  endDate: string,
  numberOfGuests = 1
): Promise<PriceBreakdown> => {
  const start = new Date(startDate)
  const end = new Date(endDate)
  const nights = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  if (!Number.isSafeInteger(listingId) || listingId < 1 || nights < 1) {
    throw new Error('Invalid stay details')
  }

  const response = await fetch(`/api/hostaway/v1/listings/${listingId}/calendar/priceDetails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ startingDate: startDate, endingDate: endDate, numberOfGuests, version: 2 }),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(payload?.error || 'Hostaway pricing is unavailable')
  }

  const data = await response.json() as HostawayApiResponse<PriceDetailsResult>
  const result = data.result || {}
  const totalPrice = Number(result.totalPrice)
  if (!Number.isFinite(totalPrice) || totalPrice <= 0) {
    throw new Error('Hostaway did not return a valid price for this stay')
  }

  const classify = (component: PriceComponent): PriceComponentKind => {
    const label = `${component.type || ''} ${component.name || ''} ${component.title || ''}`.toLowerCase()
    if (component.isTax || /\b(tax|vat|gst|hst|pst)\b/.test(label)) return 'tax'
    if (/clean/.test(label)) return 'cleaning'
    if (/discount|coupon|promotion|credit/.test(label)) return 'discount'
    if (/accommodation|base|night|stay|rent/.test(label)) return 'accommodation'
    if (/fee|charge|service|resort|management|linen|pet/.test(label)) return 'fee'
    return 'other'
  }
  const included = (value: PriceComponent['isIncludedInTotalPrice']) => {
    if (value === false || value === 0) return false
    if (typeof value === 'string' && ['0', 'false'].includes(value.trim().toLowerCase())) return false
    return true
  }
  // `components` is Hostaway's authoritative breakdown of `totalPrice`.
  // The other collections describe optional extras and are not part of this
  // checkout unless the guest explicitly selects them in a future flow.
  const rawComponents = result.components || []
  const components: PriceBreakdownComponent[] = rawComponents.flatMap((component) => {
    if (!included(component.isIncludedInTotalPrice)) return []
    const amount = Number(component.total ?? component.value)
    if (!Number.isFinite(amount) || amount === 0) return []
    return [{
      title: component.title?.trim() || component.name?.trim() || component.type?.trim() || 'Price adjustment',
      name: component.name,
      amount,
      kind: classify(component),
    }]
  })
  const componentSum = components.reduce((sum, component) => sum + component.amount, 0)
  if (Math.abs(componentSum - totalPrice) >= 0.005) {
    components.push({ title: 'Hostaway price adjustment', amount: totalPrice - componentSum, kind: 'other' })
  }

  const sumKind = (kind: PriceComponentKind) => components
    .filter((component) => component.kind === kind)
    .reduce((sum, component) => sum + component.amount, 0)
  const basePrice = sumKind('accommodation')

  return {
    basePrice,
    cleaningFee: sumKind('cleaning'),
    taxAmount: sumKind('tax'),
    totalPrice,
    currency: 'CAD',
    nights,
    pricePerNight: basePrice / nights,
    components,
  }
}

export const getCalendar = async (
  listingId: number,
  startDate: string,
  endDate: string,
  defaultPrice = 0
): Promise<CalendarDay[]> => {
  const response = await fetch(
    `/api/hostaway/v1/listings/${listingId}/calendar?startDate=${startDate}&endDate=${endDate}`,
    {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
    }
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(errorText || 'Failed to fetch calendar data')
  }

  const data: HostawayApiResponse<CalendarApiDay[]> = await response.json()

  return (data.result || []).map((day) => ({
    date: day.date,
    isAvailable: day.isAvailable === 1,
    price: day.price || defaultPrice,
    minimumStay: day.minimumStay || 1,
    maximumStay: day.maximumStay,
    closedOnArrival: day.closedOnArrival === 1 || day.closedOnArrival === true,
    closedOnDeparture: day.closedOnDeparture === 1 || day.closedOnDeparture === true,
  }))
}

export const createHostawayBooking = async (
  booking: HostawayBookingRequest
): Promise<HostawayBookingResponse> => {
  const response = await fetch('/api/hostaway/v1/reservations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      listingMapId: booking.listingId,
      channelId: 2000,
      source: 'direct',
      guestName: booking.guestName,
      guestEmail: booking.guestEmail,
      guestPhone: booking.guestPhone,
      numberOfGuests: booking.guests,
      arrivalDate: booking.checkIn,
      departureDate: booking.checkOut,
      status: 'inquiry',
      ...(booking.basePrice ? { basePrice: booking.basePrice } : {}),
      ...(booking.cleaningFee ? { cleaningFee: booking.cleaningFee } : {}),
      ...(booking.currency ? { currency: booking.currency } : {}),
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(errorText || 'Failed to create Hostaway reservation')
  }

  const data: HostawayApiResponse<ReservationResult> = await response.json()
  const reservationId = String(data.result.id)

  const checkoutUrl = data.result.guestPortalUrl
    ? data.result.guestPortalUrl
    : data.result.guestAccessToken
      ? `https://guest-portal.hostaway.com/${reservationId}/${data.result.guestAccessToken}`
      : `/booking/confirmation?reservation=${reservationId}`

  return {
    reservationId,
    checkoutUrl,
  }
}
