import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageView } from '../utils/metaPixel';

export default function MetaPixelTracker() {
  const location = useLocation();

  // Initialize pixel once on mount
  useEffect(() => {
    // Log for debugging
    console.log('[Meta Pixel] Initializing Meta Pixel...');
    console.log('[Meta Pixel] Pixel ID: 999732128597768');
    console.log('[Meta Pixel] Environment:', import.meta.env.NODE_ENV);

    // Track initial page view
    trackPageView();
    console.log('[Meta Pixel] Initial page view tracked');
  }, []);

  // Track page views on route changes
  useEffect(() => {
    console.log('[Meta Pixel] Route changed to:', location.pathname);
    trackPageView();
    console.log('[Meta Pixel] Page view tracked for:', location.pathname);
  }, [location.pathname]);

  return null; // This component doesn't render anything
}
