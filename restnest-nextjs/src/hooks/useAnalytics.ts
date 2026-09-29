'use client'

import { useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import * as analytics from '@/lib/analytics'

/**
 * Hook to track page views and analytics events
 */
export function useAnalytics(title?: string) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  useEffect(() => {
    if (pathname) {
      const url = pathname + (searchParams.toString() ? `?${searchParams.toString()}` : '')
      analytics.trackPageView(url, title || 'RestNest')
    }
  }, [pathname, searchParams, title])

  return {
    trackPropertyView: analytics.trackPropertyView,
    trackExperienceView: analytics.trackExperienceView,
    trackBlogView: analytics.trackBlogView,
    trackContactSubmit: analytics.trackContactSubmit,
    trackPropertyInquiry: analytics.trackPropertyInquiry,
    trackBookingRedirect: analytics.trackBookingRedirect,
    trackSearch: analytics.trackSearch,
    trackPhoneCall: analytics.trackPhoneCall,
    trackEmailClick: analytics.trackEmailClick,
    trackEvent: analytics.trackEvent,
  }
}
