import { MetadataRoute } from 'next'
// AGENTS.md §5 requires canonical, sitemap and robots URLs to be centralized and environment-aware.
// This line held its own hard-coded copy of the production origin while `sitemap.ts` had already
// moved to `src/lib/site-url.js`, so the staging preview published a correct staging sitemap and a
// robots.txt that pointed every crawler at the production one. The default in that module is the
// production origin, so a build with no override emits exactly what it emitted before.
import { SITE_URL } from '@/lib/site-url'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api/', '/lodging-router'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
