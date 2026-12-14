import { supabase } from '@/lib/supabase'

export interface HostawayListing {
  id: number
  name: string
  address: string | null
  city: string | null
  state: string | null
  countryCode: string | null
  zipcode: string | null
  bedrooms: number | null
  bathrooms: number | null
  maxGuests: number | null
  propertyTypeId: number | null
  status: string | null
}

interface ListingsResponse {
  listings?: HostawayListing[]
  error?: string
}

function guestApiOrigin() {
  if (
    typeof window !== 'undefined'
    && window.location.hostname === 'admin-staging.95.217.57.161.sslip.io'
  ) {
    return '/guest-api'
  }

  const configured = import.meta.env.VITE_GUEST_PORTAL_API_ORIGIN?.trim().replace(/\/$/, '')
  if (configured) return configured

  if (typeof window !== 'undefined') {
    if (['localhost', '127.0.0.1'].includes(window.location.hostname)) {
      return 'http://localhost:3000'
    }
  }

  return 'https://restnest.ca'
}

/**
 * Loads Hostaway listings through the authenticated Guest server endpoint.
 * Hostaway credentials never enter the Admin browser bundle.
 */
export async function getListings(): Promise<HostawayListing[]> {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError || !session?.access_token) {
    throw new Error('Please sign in as an administrator to load Hostaway listings.')
  }

  let response: Response
  try {
    response = await fetch(`${guestApiOrigin()}/api/admin/hostaway/listings`, {
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
      cache: 'no-store',
    })
  } catch {
    throw new Error('Unable to reach the secure Hostaway service. Please refresh and try again.')
  }
  const payload = await response.json().catch(() => ({})) as ListingsResponse
  if (!response.ok) {
    throw new Error(payload.error || 'Failed to load Hostaway listings.')
  }

  return Array.isArray(payload.listings) ? payload.listings : []
}

export async function getListingDetails(listingId: number): Promise<HostawayListing | null> {
  const listings = await getListings()
  return listings.find(listing => listing.id === listingId) ?? null
}

export async function hostawayTransferRequest<T>(reservationId: string, resolution?: { action: 'received' | 'cancelled'; dueCents: number }, signal?: AbortSignal): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Please sign in as an administrator.')
  const response = await fetch(`${guestApiOrigin()}/api/admin/hostaway/etransfer?reservation=${encodeURIComponent(reservationId)}`, {
    method: resolution ? 'POST' : 'GET', signal, cache: 'no-store',
    headers: { Authorization: `Bearer ${session.access_token}`, ...(resolution ? { 'Content-Type': 'application/json' } : {}) },
    ...(resolution ? { body: JSON.stringify(resolution) } : {}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.error || 'The Hostaway transfer service is unavailable.')
  return result
}

// Kept for compatibility with existing callers. Tokens are no longer cached in the browser.
export function clearTokenCache() {}

export interface InquiryInvite {
  email: string
  number: string
  url: string
  active: boolean
  lastSentAt: string | null
  emailEnabled: boolean
  kind: 'inquiry' | 'stay'
  recentlySent?: boolean
}

export async function inquiryInviteRequest(reservationId: number, action?: { action: 'send' | 'copy'; email: string; kind: InquiryInvite['kind'] }, signal?: AbortSignal): Promise<InquiryInvite> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Please sign in as an administrator.')
  const response = await fetch(`${guestApiOrigin()}/api/admin/hostaway/inquiry-invite?reservation=${reservationId}`, {
    method: action ? 'POST' : 'GET', signal, cache: 'no-store',
    headers: { Authorization: `Bearer ${session.access_token}`, ...(action ? { 'Content-Type': 'application/json' } : {}) },
    ...(action ? { body: JSON.stringify(action) } : {}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.error || 'The guest invitation service is unavailable.')
  return result
}
