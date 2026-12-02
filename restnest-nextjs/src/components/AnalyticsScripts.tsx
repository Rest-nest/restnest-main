'use client'

import Script from 'next/script'
import { useEffect, useState } from 'react'
import { CONSENT_EVENT, hasAnalyticsConsent } from '@/lib/analytics/consent'

/**
 * Third-party analytics are injected only after explicit analytics consent.
 * The pixel id and measurement id are public configuration, not secrets, and
 * are read from env so deployments do not inherit a hardcoded account.
 */
export default function AnalyticsScripts() {
  const [granted, setGranted] = useState(false)

  useEffect(() => {
    const update = () => setGranted(hasAnalyticsConsent())
    update()
    window.addEventListener(CONSENT_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(CONSENT_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])

  if (!granted) return null

  const metaPixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID
  const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID

  return (
    <>
      {metaPixelId && (
        <Script id="facebook-pixel" strategy="afterInteractive">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', ${JSON.stringify(metaPixelId)});
            fbq('track', 'PageView');
          `}
        </Script>
      )}
      {gaMeasurementId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
            strategy="afterInteractive"
          />
          <Script id="google-analytics" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', ${JSON.stringify(gaMeasurementId)});
            `}
          </Script>
        </>
      )}
    </>
  )
}
