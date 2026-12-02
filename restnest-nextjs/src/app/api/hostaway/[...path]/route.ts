import { NextRequest, NextResponse } from 'next/server'
import { hostawayAccessToken } from '@/lib/guest-portal/hostaway'
import { allowAttempt, clientIp, noStoreHeaders, sameOrigin } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ path: string[] }> }

type HostawayPriceComponent = {
  type?: string
  name?: string
  title?: string
  value?: number | string
  total?: number | string
  isTax?: boolean
  isIncludedInTotalPrice?: boolean | number | string
}

async function forward(path: string, init: RequestInit): Promise<Response> {
  const token = await hostawayAccessToken()
  return fetch(`https://api.hostaway.com/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...init.headers },
    cache: 'no-store',
  })
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params
  if (path.length !== 4 || path[0] !== 'v1' || path[1] !== 'listings'
    || !/^\d{1,12}$/.test(path[2]) || path[3] !== 'calendar') {
    return NextResponse.json({ error: 'Not found' }, { status: 404, headers: noStoreHeaders() })
  }
  const startDate = request.nextUrl.searchParams.get('startDate') ?? ''
  const endDate = request.nextUrl.searchParams.get('endDate') ?? ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
    || endDate < startDate || Date.parse(endDate) - Date.parse(startDate) > 366 * 86400000) {
    return NextResponse.json({ error: 'Invalid date range' }, { status: 400, headers: noStoreHeaders() })
  }
  try {
    const response = await forward(`v1/listings/${path[2]}/calendar?${new URLSearchParams({ startDate, endDate })}`, {})
    if (!response.ok) return NextResponse.json({ error: 'Calendar unavailable' }, { status: 502, headers: noStoreHeaders() })
    const data = await response.json() as { result?: Array<{
      date: string
      isAvailable: number
      minimumStay: number
      maximumStay?: number
      closedOnArrival?: boolean | number | null
      closedOnDeparture?: boolean | number | null
      price?: number
    }> }
    return NextResponse.json({ status: 'success', result: (data.result ?? []).map((day) => ({
      date: day.date, isAvailable: day.isAvailable, minimumStay: day.minimumStay, price: day.price,
      maximumStay: day.maximumStay,
      closedOnArrival: day.closedOnArrival,
      closedOnDeparture: day.closedOnDeparture,
    })) }, { headers: noStoreHeaders() })
  } catch {
    return NextResponse.json({ error: 'Calendar unavailable' }, { status: 503, headers: noStoreHeaders() })
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { path } = await context.params
  const isPriceDetails = path.length === 5 && path[0] === 'v1' && path[1] === 'listings'
    && /^\d{1,12}$/.test(path[2]) && path[3] === 'calendar' && path[4] === 'priceDetails'
  if (isPriceDetails) {
    if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403, headers: noStoreHeaders() })
    try {
      if (!await allowAttempt(`pricing-ip:${clientIp(request)}`, 60, '1 hour')) {
        return NextResponse.json({ error: 'Too many pricing requests' }, { status: 429, headers: noStoreHeaders() })
      }
      const body = await request.json()
      const startingDate = String(body.startingDate ?? '')
      const endingDate = String(body.endingDate ?? '')
      const numberOfGuests = Number(body.numberOfGuests)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startingDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endingDate)
        || endingDate <= startingDate || Date.parse(endingDate) - Date.parse(startingDate) > 366 * 86400000
        || !Number.isInteger(numberOfGuests) || numberOfGuests < 1 || numberOfGuests > 40) {
        return NextResponse.json({ error: 'Invalid pricing details' }, { status: 400, headers: noStoreHeaders() })
      }
      const response = await forward(`v1/listings/${path[2]}/calendar/priceDetails`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startingDate, endingDate, numberOfGuests, version: 2 }),
      })
      if (!response.ok) return NextResponse.json({ error: 'Hostaway pricing is unavailable' }, { status: 502, headers: noStoreHeaders() })
      const data = await response.json() as {
        result?: {
          totalPrice?: number | string
          components?: HostawayPriceComponent[]
          extraComponents?: HostawayPriceComponent[]
          selectedComponents?: HostawayPriceComponent[]
        }
      }
      const sanitizeComponent = (component: HostawayPriceComponent) => ({
        type: component.type,
        name: component.name,
        title: component.title,
        value: component.value,
        total: component.total,
        isTax: component.isTax,
        isIncludedInTotalPrice: component.isIncludedInTotalPrice,
      })
      return NextResponse.json({ status: 'success', result: {
        totalPrice: data.result?.totalPrice,
        components: (data.result?.components ?? []).map(sanitizeComponent),
        extraComponents: (data.result?.extraComponents ?? []).map(sanitizeComponent),
        selectedComponents: (data.result?.selectedComponents ?? []).map(sanitizeComponent),
      } }, { headers: noStoreHeaders() })
    } catch {
      return NextResponse.json({ error: 'Hostaway pricing is unavailable' }, { status: 503, headers: noStoreHeaders() })
    }
  }
  if (path.join('/') !== 'v1/reservations') return NextResponse.json({ error: 'Not found' }, { status: 404, headers: noStoreHeaders() })
  if (process.env.HOSTAWAY_RESERVATION_WRITES_ENABLED !== 'true' || process.env.CHECKOUT_MODE === 'hostaway') {
    return NextResponse.json({ error: 'Hostaway reservation writes are disabled' }, { status: 403, headers: noStoreHeaders() })
  }
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403, headers: noStoreHeaders() })
  try {
    if (!await allowAttempt(`booking-ip:${clientIp(request)}`, 10, '1 hour')) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: noStoreHeaders() })
    }
    const body = await request.json()
    const listingMapId = Number(body.listingMapId)
    const guestName = String(body.guestName ?? '').trim()
    const guestEmail = String(body.guestEmail ?? '').trim()
    const guestPhone = String(body.guestPhone ?? '').trim()
    const arrivalDate = String(body.arrivalDate ?? '')
    const departureDate = String(body.departureDate ?? '')
    const numberOfGuests = Number(body.numberOfGuests)
    const basePrice = body.basePrice == null ? undefined : Number(body.basePrice)
    const cleaningFee = body.cleaningFee == null ? undefined : Number(body.cleaningFee)
    const currency = body.currency == null ? undefined : String(body.currency)
    if (!Number.isSafeInteger(listingMapId) || listingMapId < 1 || guestName.length < 2 || guestName.length > 150
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail) || guestEmail.length > 254
      || guestPhone.length > 40 || !/^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)
      || !/^\d{4}-\d{2}-\d{2}$/.test(departureDate) || departureDate <= arrivalDate
      || !Number.isInteger(numberOfGuests) || numberOfGuests < 1 || numberOfGuests > 40
      || (basePrice !== undefined && (!Number.isFinite(basePrice) || basePrice < 0 || basePrice > 1_000_000))
      || (cleaningFee !== undefined && (!Number.isFinite(cleaningFee) || cleaningFee < 0 || cleaningFee > 100_000))
      || (currency !== undefined && currency !== 'CAD')) {
      return NextResponse.json({ error: 'Invalid reservation details' }, { status: 400, headers: noStoreHeaders() })
    }
    // Public booking requests can only create an inquiry. Staff must confirm
    // client-supplied quote fields before converting it to a payable booking.
    const response = await forward('v1/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingMapId, channelId: 2000, source: 'direct', guestName, guestEmail,
        guestPhone, numberOfGuests, arrivalDate, departureDate, status: 'inquiry',
        ...(basePrice !== undefined ? { basePrice } : {}),
        ...(cleaningFee !== undefined ? { cleaningFee } : {}),
        ...(currency !== undefined ? { currency } : {}),
      }),
    })
    if (!response.ok) return NextResponse.json({ error: 'Could not submit reservation' }, { status: 502, headers: noStoreHeaders() })
    const data = await response.json() as { result?: { id?: number; guestPortalUrl?: string; guestAccessToken?: string } }
    const id = data.result?.id
    if (!id) return NextResponse.json({ error: 'Could not submit reservation' }, { status: 502, headers: noStoreHeaders() })
    const guestPortalUrl = data.result?.guestPortalUrl
      ?? (data.result?.guestAccessToken ? `https://guest-portal.hostaway.com/${id}/${data.result.guestAccessToken}` : undefined)
    return NextResponse.json({ status: 'success', result: { id, guestPortalUrl } }, { headers: noStoreHeaders() })
  } catch {
    return NextResponse.json({ error: 'Could not submit reservation' }, { status: 503, headers: noStoreHeaders() })
  }
}
