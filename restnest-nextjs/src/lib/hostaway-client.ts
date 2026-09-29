'use client'

export interface PriceBreakdown {
  basePrice: number
  cleaningFee: number
  taxAmount: number
  totalPrice: number
  currency: string
  nights: number
  pricePerNight: number
}

export interface CalendarDay {
  date: string
  isAvailable: boolean
  price: number
  minimumStay: number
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

interface TokenResponse {
  access_token: string
  expires_in: number
}

interface HostawayApiResponse<T> {
  status: string
  result: T
}

interface CalendarApiDay {
  date: string
  isAvailable: number
  minimumStay: number
  price?: number
}

interface PriceComponent {
  name?: string
  title?: string
  value?: number
  total?: number
  isTax?: boolean
}

interface ReservationResult {
  id: string | number
  guestPortalUrl?: string
  guestAccessToken?: string
}

let cachedToken: string | null = null
let tokenExpiry = 0

export const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const getAccessToken = async (): Promise<string> => {
  if (cachedToken && Date.now() < tokenExpiry - 300000) {
    return cachedToken
  }

  const response = await fetch('/api/hostaway/auth', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
    },
  })

  if (!response.ok) {
    throw new Error('Failed to get Hostaway access token')
  }

  const data: TokenResponse = await response.json()
  cachedToken = data.access_token
  tokenExpiry = Date.now() + data.expires_in * 1000
  return cachedToken
}

export const getPriceCalculation = async (
  listingId: number,
  startDate: string,
  endDate: string,
  numberOfGuests = 1,
  fallbackPricePerNight = 0
): Promise<PriceBreakdown> => {
  const start = new Date(startDate)
  const end = new Date(endDate)
  const nights = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  const fallbackBasePrice = nights * fallbackPricePerNight

  // Match the React app behavior:
  // Hostaway's reservationPrice endpoint is not reliable for this setup,
  // so we use the property's nightly rate as the pricing source.
  void listingId
  void numberOfGuests

  return {
    basePrice: fallbackBasePrice,
    cleaningFee: 0,
    taxAmount: 0,
    totalPrice: fallbackBasePrice,
    currency: 'CAD',
    nights,
    pricePerNight: fallbackPricePerNight,
  }
}

export const getCalendar = async (
  listingId: number,
  startDate: string,
  endDate: string,
  defaultPrice = 0
): Promise<CalendarDay[]> => {
  const token = await getAccessToken()

  const response = await fetch(
    `/api/hostaway/v1/listings/${listingId}/calendar?startDate=${startDate}&endDate=${endDate}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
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
  }))
}

export const createHostawayBooking = async (
  booking: HostawayBookingRequest
): Promise<HostawayBookingResponse> => {
  const token = await getAccessToken()

  const response = await fetch('/api/hostaway/v1/reservations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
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
