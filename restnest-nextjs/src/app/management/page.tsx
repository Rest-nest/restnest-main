import ManagementPageClient from './ManagementPageClient'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/management', {
    title: 'Vacation Rental Management | RestNest',
    description:
      'Full-service vacation rental management in Whistler and the Kelowna area. RestNest handles pricing, bookings, guest support and day-to-day property care, with monthly owner reporting.',
    keywords:
      'property management, vacation rental management, short term rental management, Whistler, Kelowna, British Columbia, owner services',
    // Relative, not absolute. `toAbsoluteUrl` in src/lib/seo.ts resolves it against SITE_URL,
    // so this fallback and the D1 `seo_settings` row for /management (which stores
    // `/restnest-pool-twilight.webp`) now agree in shape and both follow the build's origin.
    // It was the absolute production apex URL for the same file, which 404s there until #101
    // ships the asset and which pointed a staging preview at production regardless. The file is
    // in this app's own `public/` (546,542 B), so it answers 200 image/webp on this build.
    image: '/restnest-pool-twilight.webp',
  })
}

export default function ManagementPage() {
  return <ManagementPageClient />
}
