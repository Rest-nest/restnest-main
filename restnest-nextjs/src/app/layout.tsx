import AnalyticsBeacon from '@/components/AnalyticsBeacon'
import AnalyticsConsentBanner from '@/components/AnalyticsConsentBanner'
import type { Metadata } from 'next'
import { Fragment } from 'react'
import './globals.css'
import Script from 'next/script'
import Header from '@/components/Header'
import { checkoutMode, hostawayReviewOrigin } from '@/lib/checkout/config'
import { MEDIA_PRECONNECT_HOSTS } from '@/lib/media-hosts'
import Footer from '@/components/Footer'
import ScrollToTop from '@/components/ScrollToTop'
import GlobalEnhancements from '@/components/GlobalEnhancements'
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_URL } from '@/lib/seo'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: '48x48', type: 'image/x-icon' },
    ],
    shortcut: ['/favicon.ico'],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  keywords: 'luxury vacation rentals, British Columbia rentals, Kelowna vacation homes, Whistler luxury properties, Vancouver vacation rentals, BC luxury accommodations, holiday homes Canada',
  authors: [{ name: 'RestNest' }],
  openGraph: {
    title: 'RestNest | Luxury Vacation Rentals in British Columbia',
    description: "Discover British Columbia's premier luxury vacation rentals. RestNest offers exquisite properties in Kelowna, Whistler & Vancouver with exceptional amenities, concierge services, and unforgettable experiences.",
    url: SITE_URL,
    siteName: 'RestNest',
    images: [
      {
        url: `${SITE_URL}/hero.avif`,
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
    images: [`${SITE_URL}/hero.avif`],
  },
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: SITE_URL,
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
// Both schema blocks and the metadata above resolve every absolute URL from SITE_URL
// (src/lib/site-url.js, set by scripts/deploy-preview.sh for the staging preview). They held
// eight hard-coded production-origin literals while this file already imported SITE_URL for
// `metadataBase`, so a staging build published a head whose metadataBase was one origin and its
// canonical, og:url and structured data another. src/lib/site-url.test.mjs is the gate that
// keeps the literals out; a comment naming the origin here would trip it, so none is named.
const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'RestNest',
  url: SITE_URL,
  logo: `${SITE_URL}/assets/Restnest-gold.svg`,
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
  url: SITE_URL,
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: `${SITE_URL}/properties?search={search_term_string}`
    },
    'query-input': 'required name=search_term_string'
  }
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const apiOrigin = process.env.RESTNEST_API_ORIGIN?.trim()
  const showDiscountPopup = process.env.NEXT_PUBLIC_ENABLE_DISCOUNT_POPUP === 'true'

  return (
    <html lang="en">
      <head>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <meta name="theme-color" content="#C9A14A" />
        <meta name="msapplication-TileColor" content="#C9A14A" />

        {/* Preconnects */}
        {apiOrigin && <>
          <link rel="preconnect" href={apiOrigin} crossOrigin="anonymous" />
          <link rel="dns-prefetch" href={apiOrigin} />
        </>}
        <link rel="preconnect" href="https://images.unsplash.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://images.unsplash.com" />
        {/*
          Media host warm-up. Empty while NEXT_PUBLIC_MEDIA_HOST is unset — media is
          then served from the API origin above — and self-registering the moment the
          cookieless origin is configured. src/lib/media-hosts.js.
        */}
        {MEDIA_PRECONNECT_HOSTS.map((host) => (
          <Fragment key={host}>
            <link rel="preconnect" href={`https://${host}`} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={`https://${host}`} />
          </Fragment>
        ))}

        {/* Google Fonts */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@300;400;500&family=Cormorant+Garamond:wght@400;500&display=swap" rel="stylesheet" />

        {/* Facebook Pixel */}
        <Script id="facebook-pixel" strategy="lazyOnload">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '999732128597768');
            fbq('track', 'PageView');
          `}
        </Script>

        {/* Google Analytics */}
        {process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID && (
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}`}
            strategy="lazyOnload"
          />
        )}
        {process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID && (
          <Script id="google-analytics" strategy="lazyOnload">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}');
            `}
          </Script>
        )}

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
        {process.env.NEXT_PUBLIC_FIRST_PARTY_ANALYTICS_ENABLED === 'true' && (
          <>
            <AnalyticsConsentBanner />
            <AnalyticsBeacon />
          </>
        )}
        <GlobalEnhancements showDiscountPopup={showDiscountPopup} />
        <div className="noise-overlay"></div>
        <Header enableGuestSignIn={checkoutMode() === 'staging' || hostawayReviewOrigin() !== null} />
        {children}
        <Footer />
        <ScrollToTop />
      </body>
    </html>
  )
}
