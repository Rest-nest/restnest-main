import AboutPageClient from './AboutPageClient'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/about', {
    title: 'About Us | RestNest Luxury Rentals',
    description:
      "Learn about RestNest - British Columbia's premier luxury vacation rental company. Our story, mission, and commitment to exceptional guest experiences.",
    keywords:
      'about RestNest, luxury rental company, British Columbia vacation rentals, RestNest story',
    image: 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d',
  })
}

export default function AboutPage() {
  return <AboutPageClient />
}
