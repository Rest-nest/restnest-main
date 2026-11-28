import JourneyPageClient from './JourneyPageClient'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/journey', {
    title: "Journey - RestNest's Official Loyalty Partner",
    description:
      "Experience more with Journey, RestNest's official loyalty partner. Earn and redeem points at our properties and hundreds of unique destinations worldwide.",
    keywords: 'journey loyalty, RestNest journey, travel rewards, hotel points, luxury stays',
    image:
      'https://supabase.restnest.ca/storage/v1/object/public/stoarge/pages/journey-hero.jpg',
  })
}

export default function JourneyPage() {
  return <JourneyPageClient />
}
