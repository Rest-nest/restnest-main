import { getAllProperties } from '@/app/actions'
import PropertiesList from '@/components/PropertiesList'
import { getPageMetadata } from '@/lib/seo'
import { Suspense } from 'react'

// Re-render at most once a minute so the order set by drag-and-drop in the
// admin dashboard shows up without a redeploy
export const revalidate = 60

export async function generateMetadata() {
  return getPageMetadata('/properties', {
    title: 'Luxury Properties | RestNest Vacation Rentals',
    description:
      'Browse our exclusive collection of luxury vacation rentals in British Columbia. From waterfront estates to mountain chalets, find your perfect RestNest property.',
    keywords:
      'luxury vacation rentals, British Columbia properties, Kelowna rentals, Whistler accommodations, Vancouver vacation homes',
    image: '/hero.avif',
  })
}

export default async function PropertiesPage() {
  const properties = await getAllProperties()

  return (
    <Suspense fallback={null}>
      <PropertiesList allProperties={properties} />
    </Suspense>
  )
}
