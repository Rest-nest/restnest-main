// Fictional records shared by the local guest and admin previews.
export const demoBookings = [
  { number: 'DEMO-2604', guestName: 'Alexandra Chen', listingName: 'Château Okanagan', area: 'Kelowna', checkIn: '2026-11-12', checkOut: '2026-11-17', guests: 6, total: 16800, balance: 8400, status: 'upcoming' },
  { number: 'DEMO-2711', guestName: 'Alexandra Chen', listingName: 'Whistler Lodge & Spa', area: 'Whistler', checkIn: '2026-12-22', checkOut: '2026-12-29', guests: 12, total: 43848, balance: 21924, status: 'upcoming' },
  { number: 'DEMO-2398', guestName: 'Alexandra Chen', listingName: 'Caban Penthouse', area: 'Kelowna', checkIn: '2026-07-11', checkOut: '2026-07-18', guests: 4, total: 8120, balance: 0, status: 'past' },
] as const

export interface PortalOffer {
  id: string
  title: string
  description: string
  category: string
  priceCents: number | null
  currency: string
}

export const demoOffers: PortalOffer[] = [
  { id: 'chef', title: 'Private chef evening', description: 'An evening together, with a menu tailored to your group. Menu and guest count confirmed separately.', category: 'Dining', priceCents: 50000, currency: 'CAD' },
  { id: 'massage', title: 'In-home massage', description: 'A quiet moment at home. A 60-minute treatment for one guest, subject to therapist availability.', category: 'Wellness', priceCents: 18000, currency: 'CAD' },
  { id: 'wine', title: 'Wine-country outing', description: 'Private transport for a relaxed afternoon. Tastings are quoted separately.', category: 'Outdoors', priceCents: 35000, currency: 'CAD' },
  { id: 'cleaning', title: 'Mid-stay cleaning', description: 'Refresh your home during your visit. The team confirms scope, availability and pricing.', category: 'Stay extras', priceCents: null, currency: 'CAD' },
]

export interface PortalRequest {
  id: string
  topic: string
  message: string
  status: 'open' | 'in_progress' | 'resolved'
  reply: string | null
  created_at: string
}

export { supportTopics } from './request-validation'
