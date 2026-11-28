import type { Metadata } from 'next'
import './globals.css'
import Header from '@/components/Header'
import Footer from '@/components/Footer'
import MobileMenu from '@/components/MobileMenu'
import ScrollToTop from '@/components/ScrollToTop'
import GlobalEnhancements from '@/components/GlobalEnhancements'
import AnalyticsConsentBanner from '@/components/AnalyticsConsentBanner'
import AnalyticsScripts from '@/components/AnalyticsScripts'
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_URL } from '@/lib/seo'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    shortcut: ['/favicon.svg'],
    apple: [{ url: '/favicon.svg', sizes: '180x180', type: 'image/svg+xml' }],
  },
  keywords: 'luxury vacation rentals, British Columbia rentals, Kelowna vacation homes, Whistler luxury properties, Vancouver vacation rentals, BC luxury accommodations, holiday homes Canada',
  authors: [{ name: 'RestNest' }],
  openGraph: {
    title: 'RestNest | Luxury Vacation Rentals in British Columbia',
    description: "Discover British Columbia's premier luxury vacation rentals. RestNest offers exquisite properties in Kelowna, Whistler & Vancouver with exceptional amenities, concierge services, and unforgettable experiences.",
    url: 'https://restnest.ca',
    siteName: 'RestNest',
    images: [
      {
        url: 'https://restnest.ca/hero.avif',
        width: 1200,
        height: 630,
      },
    ],
    locale: 'en_CA',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RestNest | Luxury Vacation Rentals in British Columbia',
    description: "Discover British Columbia's premier luxury vacation rentals.",
    images: ['https://restnest.ca/hero.avif'],
  },
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: 'https://restnest.ca',
  },
  other: {
    'author': 'RestNest',
    'geo.region': 'CA-BC',
    'geo.placename': 'British Columbia',
    'theme-color': '#C9A14A',
    'msapplication-TileColor': '#C9A14A',
  },
}

// Organization structured data (matching original)
const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'RestNest',
  url: 'https://restnest.ca',
  logo: 'https://restnest.ca/assets/Restnest-gold.svg',
  description: "British Columbia's premier luxury vacation rental company offering exquisite properties in Kelowna, Whistler & Vancouver.",
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Kelowna',
    addressRegion: 'BC',
    addressCountry: 'CA'
  },
  contactPoint: {
    '@type': 'ContactPoint',
    telephone: '+1-778-858-4942',
    contactType: 'customer service',
    email: 'info@restnest.ca',
    availableLanguage: ['English']
  },
  sameAs: [
    'https://www.instagram.com/restnest.collection/',
    'https://www.facebook.com/restnest'
  ]
}

// Website structured data (matching original)
const websiteSchema = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'RestNest',
  url: 'https://restnest.ca',
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: 'https://restnest.ca/properties?search={search_term_string}'
    },
    'query-input': 'required name=search_term_string'
  }
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const showDiscountPopup = process.env.NEXT_PUBLIC_ENABLE_DISCOUNT_POPUP === 'true'

  return (
    <html lang="en">
      <head>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="apple-touch-icon" sizes="180x180" href="/favicon.svg" />
        <meta name="theme-color" content="#C9A14A" />
        <meta name="msapplication-TileColor" content="#C9A14A" />

        {/* Preconnects */}
        <link rel="preconnect" href="https://supabase.restnest.ca" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://supabase.restnest.ca" />
        <link rel="preconnect" href="https://images.unsplash.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://images.unsplash.com" />

        {/* Google Fonts */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@300;400;500&family=Cormorant+Garamond:wght@400;500&display=swap" rel="stylesheet" />

        {/* Structured Data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
        />
      </head>
      <body className="bg-white font-sans text-dark overflow-x-hidden">
        <AnalyticsScripts />
        <GlobalEnhancements showDiscountPopup={showDiscountPopup} />
        <MobileMenu />
        <div className="noise-overlay"></div>
        <Header />
        {children}
        <Footer />
        <ScrollToTop />
        <AnalyticsConsentBanner />
      </body>
    </html>
  )
}
