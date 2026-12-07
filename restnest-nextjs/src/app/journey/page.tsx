import JourneyPageClient from './JourneyPageClient'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/journey', {
    title: "Journey - RestNest's Official Loyalty Partner",
    description:
      "Experience more with Journey, RestNest's official loyalty partner. Earn and redeem points at our properties and hundreds of unique destinations worldwide.",
    keywords: 'journey loyalty, RestNest journey, travel rewards, hotel points, luxury stays',
    // Bundled with the app (public/assets/journey-hero.jpg) instead of a storage URL:
    // an og:image is read by crawlers, so it should not depend on an origin this
    // migration is retiring. seo.ts resolves the relative path against SITE_URL.
    image: '/assets/journey-hero.jpg',
  })
}

export default function JourneyPage() {
  return <JourneyPageClient />
}
