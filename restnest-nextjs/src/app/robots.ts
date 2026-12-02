import { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api/', '/lodging-router'],
      },
    ],
    sitemap: 'https://restnest.ca/sitemap.xml',
  }
}
