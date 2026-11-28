import 'server-only'
import { guestPortalStore } from './store'

export async function eligibleOffers(listingId: number | null | undefined) {
  if (!listingId) return []
  const db = guestPortalStore()
  const { data: property, error } = await db.from('properties').select('id').eq('hostaway_listing_id', listingId).maybeSingle()
  if (error) throw error
  if (!property) return []
  const { data: guide, error: guideError } = await db.from('guest_property_guides').select('area_id').eq('property_id', property.id).maybeSingle()
  if (guideError) throw guideError
  let query = db.from('guest_service_offers').select('id,title,description,category,price_cents,currency,area_id').eq('active', true).order('title')
  query = guide?.area_id ? query.or(`area_id.is.null,area_id.eq.${guide.area_id}`) : query.is('area_id', null)
  const { data, error: offersError } = await query
  if (offersError) throw offersError
  return (data ?? []).map(item => ({ id: item.id, title: item.title, description: item.description, category: item.category, priceCents: item.price_cents, currency: item.currency }))
}
