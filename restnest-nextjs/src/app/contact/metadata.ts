import { Metadata } from 'next'
// AGENTS.md §5 requires canonical, sitemap and robots URLs to be centralized and
// environment-aware, and `src/lib/site-url.js` is that single place. This object used to
// carry its own copy of the production origin.
//
// Worth stating what was measured on 2026-12-14 rather than assumed: **this file has no
// importer**, and Next.js has no `metadata.ts` route convention, so nothing here reaches a
// served document. `/contact` gets its head from `generateMetadata` in `page.tsx` through
// `getPageMetadata`, which is why the live `canonical`/`og:url` on `/contact` already read as
// the staging origin after the `canonical_url` fix, literal or not. The edit is therefore not
// a served-value change; it removes a hard-coded origin that any future `export { metadata }
// from './metadata'` would silently put back on the page.
import { SITE_URL } from '@/lib/site-url'

export const metadata: Metadata = {
  title: 'Contact Us | RestNest Luxury Rentals',
  description: 'Get in touch with RestNest. Book your luxury vacation rental in British Columbia or inquire about our properties and services.',
  keywords: 'contact RestNest, book luxury rental, RestNest contact, vacation rental inquiry',
  openGraph: {
    title: 'Contact Us | RestNest Luxury Rentals',
    description: 'Get in touch with RestNest. Book your luxury vacation rental in British Columbia',
    url: `${SITE_URL}/contact`,
    type: 'website',
  },
}
