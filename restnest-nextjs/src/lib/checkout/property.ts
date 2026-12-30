import 'server-only'
import { createServerClient } from '@/lib/supabase-server'
import { getAllProperties, workerOrigin } from '@/lib/restnest-api'
import { CheckoutError, DEMO_PROPERTY, type MockProperty } from './domain.ts'

/** Bind previews to a fictional fixture or an eligible published public property. */
export async function checkoutProperty(id: string): Promise<MockProperty> {
  if (id === DEMO_PROPERTY.id) return DEMO_PROPERTY
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new CheckoutError('Property unavailable.', 404)
  if (!workerOrigin) {
    const { data, error } = await createServerClient().from('properties')
      .select('id,title,price_per_night,max_guests,status,hidden,hostaway_connected,hostaway_listing_id,price_type,featured_image_url')
      .eq('id', id).eq('status', 'Published').eq('hidden', false).eq('hostaway_connected', true).maybeSingle()
    if (error || !data || !data.hostaway_listing_id || data.price_type === 'inquire'
      || !Number.isFinite(data.price_per_night) || data.price_per_night <= 0) throw new CheckoutError('Property unavailable for this preview.', 404)
    return { id: data.id, title: data.title, nightlyRate: data.price_per_night, maxGuests: data.max_guests,
      hostawayListingId: Number(data.hostaway_listing_id), coverImageUrl: data.featured_image_url || null }
  }
  const properties = await getAllProperties()
  const data = properties.find((property) => property.id === id && property.hostaway_connected)
  if (!data || !data.hostaway_listing_id || data.price_type === 'inquire'
    || !Number.isFinite(data.price_per_night) || (data.price_per_night ?? 0) <= 0) throw new CheckoutError('Property unavailable for this preview.', 404)
  return { id: data.id, title: data.title, nightlyRate: data.price_per_night as number, maxGuests: data.max_guests,
    hostawayListingId: Number(data.hostaway_listing_id), coverImageUrl: data.featured_image_url || null }
}
