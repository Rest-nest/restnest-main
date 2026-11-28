// Analytics utilities. GA4 remains a third-party signal; the first-party
// collector is the internal source of truth (ADR-003) and is opt-in by env flag.

import { sendFirstPartyEvent } from './analytics/client'

export const GA_TRACKING_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || ''

const firstParty = (eventName: string, properties: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
  sendFirstPartyEvent(eventName, properties, extra)
}

/**
 * Track page view
 */
export const trackPageView = (url: string, title: string) => {
  if (typeof window !== 'undefined' && (window as any).gtag) {
    ;(window as any).gtag('event', 'page_view', {
      page_title: title,
      page_location: url,
    })
  }
  firstParty('page_view', { title })
}

/**
 * Track custom event
 */
export const trackEvent = (
  action: string,
  category: string,
  label?: string,
  value?: number
) => {
  if (typeof window !== 'undefined' && (window as any).gtag) {
    ;(window as any).gtag('event', action, {
      event_category: category,
      event_label: label,
      value: value,
    })
  }
  firstParty(action, { category, label, value })
}

/**
 * Track property view
 */
export const trackPropertyView = (propertyTitle: string, propertyId: string) => {
  trackEvent('view_item', 'property', propertyTitle)
  trackEvent('view_content', 'property', propertyId)
  firstParty('property_view', { title: propertyTitle }, { propertyId })
}

/**
 * Track experience view
 */
export const trackExperienceView = (experienceTitle: string, experienceId: string) => {
  trackEvent('view_item', 'experience', experienceTitle)
  trackEvent('view_content', 'experience', experienceId)
  firstParty('experience_view', { title: experienceTitle }, { propertyId: experienceId })
}

/**
 * Track blog post view
 */
export const trackBlogView = (blogTitle: string, blogId: string) => {
  trackEvent('view_item', 'blog', blogTitle)
  trackEvent('read_article', 'blog', blogId)
  firstParty('content_view', { title: blogTitle }, { articleId: blogId })
}

/**
 * Track contact form submission
 */
export const trackContactSubmit = () => {
  trackEvent('generate_lead', 'contact', 'inquiry_form')
  firstParty('inquiry_submit', { form: 'contact' })
}

/**
 * Track property inquiry
 */
export const trackPropertyInquiry = (propertyTitle: string, propertyId: string) => {
  trackEvent('generate_lead', 'property', propertyTitle)
  trackEvent('contact', 'property_inquiry', propertyId)
  firstParty('inquiry_submit', { title: propertyTitle }, { propertyId })
}

/**
 * Track booking redirect to Hostaway
 */
export const trackBookingRedirect = (propertyTitle: string, propertyId: string) => {
  trackEvent('begin_checkout', 'booking', propertyTitle)
  trackEvent('booking_redirect', 'hostaway', propertyId)
  firstParty('booking_click', { title: propertyTitle }, { propertyId })
}

/**
 * Track search/filter
 */
export const trackSearch = (searchType: string, filters?: Record<string, any>) => {
  trackEvent('search', 'property', searchType)
  firstParty('search', { searchType, filterCount: filters ? Object.keys(filters).length : 0 })
}

/**
 * Track phone call click
 */
export const trackPhoneCall = (phone: string) => {
  trackEvent('click', 'contact', `phone_call_${phone}`)
  firstParty('phone_click')
}

/**
 * Track email click
 */
export const trackEmailClick = (email: string) => {
  trackEvent('click', 'contact', `email_${email}`)
  firstParty('email_click')
}

/**
 * Track gallery viewed
 */
export const trackGalleryViewed = (propertyTitle: string, propertyId: string) => {
  trackEvent('view_gallery', 'property', propertyTitle)
  trackEvent('engage', 'image_gallery', propertyId)
  firstParty('gallery_viewed', { title: propertyTitle }, { propertyId })
}
