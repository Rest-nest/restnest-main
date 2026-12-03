import 'server-only'
import { getAllProperties } from '@/lib/restnest-api'
import { CheckoutError, DEMO_PROPERTY, type MockProperty } from './domain.ts'

/** Bind previews to a fictional fixture or an eligible published public property. */
export async function checkoutProperty(id: string): Promise<MockProperty> {
  if (id === DEMO_PROPERTY.id) return DEMO_PROPERTY
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new CheckoutError('Property unavailable.', 404)
  const properties = await getAllProperties()
  const data = properties.find((property) => property.id === id && property.hostaway_connected)
  if (!data || !data.hostaway_listing_id || data.price_type === 'inquire'
    || !Number.isFinite(data.price_per_night) || (data.price_per_night ?? 0) <= 0) throw new CheckoutError('Property unavailable for this preview.', 404)
  return { id: data.id, title: data.title, nightlyRate: data.price_per_night as number, maxGuests: data.max_guests,
    hostawayListingId: Number(data.hostaway_listing_id), coverImageUrl: data.featured_image_url || null }
}
