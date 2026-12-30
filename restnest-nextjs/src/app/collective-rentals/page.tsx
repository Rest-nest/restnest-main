import { getPageMetadata } from '@/lib/seo'
import CollectiveRentalsPageClient from './CollectiveRentalsPageClient'

export async function generateMetadata() {
  return getPageMetadata('/collective-rentals', {
    title: 'Collective Rentals | RestNest Luxury Properties',
    description:
      'Corporate retreats and group bookings at RestNest properties. Exclusive access to multiple luxury homes for team events, family reunions, and special occasions.',
    keywords:
      'collective rentals, group bookings, luxury group stays, corporate retreats, RestNest partnerships',
    image: '/hero.avif',
  })
}

export default function CollectiveRentalsPage() {
  return <CollectiveRentalsPageClient />
}
