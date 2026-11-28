import ReactPixel from 'react-facebook-pixel';

const PIXEL_ID = '999732128597768';

export const pixelOptions = {
  autoConfig: true,
  debug: import.meta.env.NODE_ENV === 'development',
};

// Initialize Meta Pixel
export const initPixel = (): void => {
  if (typeof window !== 'undefined') {
    ReactPixel.init(PIXEL_ID, undefined, pixelOptions);
  }
};

// Track page view
export const trackPageView = (): void => {
  ReactPixel.pageView();
};

// Track ViewContent event
export const trackViewContent = (params: {
  content_name?: string;
  content_ids?: string[];
  content_type?: string;
  content_category?: string;
  value?: number;
  currency?: string;
}): void => {
  ReactPixel.track('ViewContent', params);
};

// Track Search event
export const trackSearch = (params: {
  search_string?: string;
  content_category?: string;
}): void => {
  ReactPixel.track('Search', params);
};

// Track Lead event
export const trackLead = (params: {
  content_name?: string;
  content_category?: string;
  value?: number;
  currency?: string;
  eventID?: string;
}): void => {
  ReactPixel.track('Lead', params);
};

// Track Contact event
export const trackContact = (params: {
  content_category?: string;
  content_name?: string;
}): void => {
  ReactPixel.track('Contact', params);
};

// Track Schedule event
export const trackSchedule = (params: {
  content_name?: string;
  content_category?: string;
  content_ids?: string[];
}): void => {
  ReactPixel.track('Schedule', params);
};

// Track BookingRedirect custom event
export const trackBookingRedirect = (params: {
  content_name?: string;
  content_ids?: string[];
  content_category?: string;
  value?: number;
  currency?: string;
  destination_url?: string;
}): void => {
  ReactPixel.trackCustom('BookingRedirect', params);
};

// Track GalleryViewed custom event
export const trackGalleryViewed = (params: {
  content_name?: string;
  content_category?: string;
}): void => {
  ReactPixel.trackCustom('GalleryViewed', params);
};

// Track DateSelected custom event
export const trackDateSelected = (params: {
  content_name?: string;
  content_category?: string;
}): void => {
  ReactPixel.trackCustom('DateSelected', params);
};

// Generate unique event ID for deduplication
export const generateEventId = (): string => {
  return `${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
};
