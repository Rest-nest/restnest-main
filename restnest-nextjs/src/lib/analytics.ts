// Google Analytics 4 tracking utilities

export const GA_TRACKING_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || ''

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
}

/**
 * Track property view
 */
export const trackPropertyView = (propertyTitle: string, propertyId: string) => {
  trackEvent('view_item', 'property', propertyTitle)
  trackEvent('view_content', 'property', propertyId)
}

/**
 * Track experience view
 */
export const trackExperienceView = (experienceTitle: string, experienceId: string) => {
  trackEvent('view_item', 'experience', experienceTitle)
  trackEvent('view_content', 'experience', experienceId)
}

/**
 * Track blog post view
 */
export const trackBlogView = (blogTitle: string, blogId: string) => {
  trackEvent('view_item', 'blog', blogTitle)
  trackEvent('read_article', 'blog', blogId)
}

/**
 * Track contact form submission
 */
export const trackContactSubmit = () => {
  trackEvent('generate_lead', 'contact', 'inquiry_form')
}

/**
 * Track property inquiry
 */
export const trackPropertyInquiry = (propertyTitle: string, propertyId: string) => {
  trackEvent('generate_lead', 'property', propertyTitle)
  trackEvent('contact', 'property_inquiry', propertyId)
}

/**
 * Track booking redirect to Hostaway
 */
export const trackBookingRedirect = (propertyTitle: string, propertyId: string) => {
  trackEvent('begin_checkout', 'booking', propertyTitle)
  trackEvent('booking_redirect', 'hostaway', propertyId)
}

/**
 * Track search/filter
 */
export const trackSearch = (searchType: string, filters?: Record<string, any>) => {
  trackEvent('search', 'property', searchType)
}

/**
 * Track phone call click
 */
export const trackPhoneCall = (phone: string) => {
  trackEvent('click', 'contact', `phone_call_${phone}`)
}

/**
 * Track email click
 */
export const trackEmailClick = (email: string) => {
  trackEvent('click', 'contact', `email_${email}`)
}

/**
 * Track gallery viewed
 */
export const trackGalleryViewed = (propertyTitle: string, propertyId: string) => {
  trackEvent('view_gallery', 'property', propertyTitle)
  trackEvent('engage', 'image_gallery', propertyId)
}
