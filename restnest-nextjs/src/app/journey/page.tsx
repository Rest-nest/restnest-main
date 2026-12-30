import { LEGACY_MEDIA_HOSTS } from '@/lib/media-hosts.js'
import JourneyPageClient from './JourneyPageClient'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/journey', {
    title: "Journey - RestNest's Official Loyalty Partner",
    description:
      "Experience more with Journey, RestNest's official loyalty partner. Earn and redeem points at our properties and hundreds of unique destinations worldwide.",
    keywords: 'journey loyalty, RestNest journey, travel rewards, hotel points, luxury stays',
    image:
      `https://${LEGACY_MEDIA_HOSTS[0]}/storage/v1/object/public/stoarge/pages/journey-hero.jpg`,
  })
}

export default function JourneyPage() {
  return <JourneyPageClient />
}
