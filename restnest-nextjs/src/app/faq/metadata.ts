import { Metadata } from 'next'
// See `src/app/contact/metadata.ts` for the same edit and the same measured caveat: this
// module has **no importer** and Next has no `metadata.ts` route convention, so the live
// `/faq` head comes from `generateMetadata` in `page.tsx` via `getPageMetadata` and already
// served the staging origin before this line changed. What the literal was still worth
// removing is recorded in `KNOWN_ISSUES.md` under #112.
import { SITE_URL } from '@/lib/site-url'

export const metadata: Metadata = {
  title: 'FAQ | RestNest Luxury Rentals',
  description: 'Frequently asked questions about RestNest luxury vacation rentals. Find answers about booking, properties, amenities, and policies.',
  keywords: 'FAQ, RestNest FAQ, vacation rental questions, booking questions',
  openGraph: {
    title: 'FAQ | RestNest Luxury Rentals',
    description: 'Frequently asked questions about RestNest luxury vacation rentals',
    url: `${SITE_URL}/faq`,
    type: 'website',
  },
}
