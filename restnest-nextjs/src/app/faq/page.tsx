import FAQPage from './faq-page'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/faq', {
    title: 'Frequently Asked Questions | RestNest Luxury Rentals',
    description:
      'Find answers to common questions about RestNest luxury vacation rentals, booking policies, concierge services, and your stay in British Columbia.',
    keywords:
      'RestNest FAQ, luxury rental questions, booking help, vacation rental FAQ',
    image: '/hero.avif',
  })
}

export default FAQPage
