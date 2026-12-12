import ManagementPageClient from './ManagementPageClient'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/management', {
    title: 'Vacation Rental Management | RestNest',
    description:
      'Full-service vacation rental management in Whistler and the Kelowna area. RestNest handles pricing, bookings, guest support and day-to-day property care, with monthly owner reporting.',
    keywords:
      'property management, vacation rental management, short term rental management, Whistler, Kelowna, British Columbia, owner services',
    image: 'https://restnest.ca/restnest-pool-twilight.webp',
  })
}

export default function ManagementPage() {
  return <ManagementPageClient />
}
