import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';

interface PageViewData {
  page_path: string;
  page_title?: string;
  entity_type?: string;
  entity_id?: string;
  referrer?: string;
}

// Get or generate visitor ID (persists for 30 days)
function getVisitorId(): string {
  const key = 'restnest_visitor_id';
  const existing = localStorage.getItem(key);

  if (existing) {
    return existing;
  }

  // Generate new visitor ID
  const visitorId = `v_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  localStorage.setItem(key, visitorId);

  // Set expiry to 30 days
  const expiry = Date.now() + (30 * 24 * 60 * 60 * 1000);
  localStorage.setItem(`${key}_expiry`, expiry.toString());

  return visitorId;
}

// Get or generate session ID (persists for current session)
function getSessionId(): string {
  const key = 'restnest_session_id';
  const existing = sessionStorage.getItem(key);

  if (existing) {
    return existing;
  }

  const sessionId = `s_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  sessionStorage.setItem(key, sessionId);

  return sessionId;
}

// Clean expired visitor IDs
function cleanExpiredVisitorIds() {
  const key = 'restnest_visitor_id';
  const expiryKey = `${key}_expiry`;
  const expiry = localStorage.getItem(expiryKey);

  if (expiry && Date.now() > parseInt(expiry)) {
    localStorage.removeItem(key);
    localStorage.removeItem(expiryKey);
  }
}

// Cache location data for 24 hours
async function getLocationData(): Promise<{ country: string | null; city: string | null }> {
  const cacheKey = 'restnest_location';
  const cacheExpiryKey = 'restnest_location_expiry';
  const cached = localStorage.getItem(cacheKey);
  const expiry = localStorage.getItem(cacheExpiryKey);

  // Return cached data if still valid (24 hours)
  if (cached && expiry && Date.now() < parseInt(expiry)) {
    return JSON.parse(cached);
  }

  // Return null immediately to not block page tracking
  // Location will be fetched in background
  setTimeout(async () => {
    try {
      // Use free IP geolocation API with timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000); // 3 second timeout

      const response = await fetch('https://ipapi.co/json/', {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!response.ok) throw new Error('Failed to fetch location');

      const data = await response.json();
      const locationData = {
        country: data.country_name || null,
        city: data.city || null,
      };

      // Cache for 24 hours
      localStorage.setItem(cacheKey, JSON.stringify(locationData));
      localStorage.setItem(cacheExpiryKey, (Date.now() + 24 * 60 * 60 * 1000).toString());
    } catch (error) {
      // Silent fail - location data is optional
    }
  }, 0);

  return { country: null, city: null };
}

/**
 * Hook to track page views in the admin panel
 *
 * Usage:
 * 1. In App.tsx or Layout component, wrap your app with PageTracker
 * 2. Page views are automatically tracked on route changes
 * 3. Data is sent to Supabase page_views table
 */
export function usePageTracker() {
  const location = useLocation();
  const trackedPathRef = useRef<string | null>(null);
  const viewStartTimeRef = useRef<number>(Date.now());
  const lastPathRef = useRef<string>(location.pathname);

  // Track page view
  const trackPageView = async (data: PageViewData) => {
    try {
      const visitorId = getVisitorId();
      const sessionId = getSessionId();

      // Get location data (cached for 24 hours)
      const locationData = await getLocationData();

      const { error } = await supabase.from('page_views').insert({
        page_path: data.page_path,
        page_title: data.page_title || document.title,
        entity_type: data.entity_type,
        entity_id: data.entity_id,
        visitor_id: visitorId,
        session_id: sessionId,
        referrer: data.referrer || document.referrer || null,
        user_agent: navigator.userAgent,
        ip_address: null, // Server-side will capture this
        country: locationData.country,
        city: locationData.city,
      });

      if (error) {
        console.error('Failed to track page view:', error);
      }
    } catch (error) {
      console.error('Error tracking page view:', error);
    }
  };

  // Track time spent on previous page (deferred for performance)
  const trackDuration = async (path: string, durationSeconds: number) => {
    // Skip duration tracking on first page load to improve performance
    // Only track duration when navigating between pages
    const navigationEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    if (navigationEntries.length > 0 && navigationEntries[0].type === 'reload') {
      return; // Skip on page reload
    }

    try {
      // Use requestIdleCallback for non-blocking update
      const updateDuration = async () => {
        await supabase
          .from('page_views')
          .update({ duration_seconds: Math.round(durationSeconds) })
          .eq('page_path', path)
          .order('viewed_at', { ascending: false })
          .limit(1);
      };

      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => updateDuration());
      } else {
        setTimeout(() => updateDuration(), 2000);
      }
    } catch (error) {
      // Silent fail - duration tracking is optional
    }
  };

  useEffect(() => {
    // Clean expired visitor IDs on mount
    cleanExpiredVisitorIds();

    // Track initial page view (deferred for performance)
    const currentPath = location.pathname;
    if (currentPath !== trackedPathRef.current) {
      // Use requestIdleCallback to defer tracking until browser is idle
      const trackView = () => {
        trackPageView({
          page_path: currentPath,
          referrer: lastPathRef.current !== currentPath ? lastPathRef.current : undefined,
        });
        trackedPathRef.current = currentPath;
      };

      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => trackView(), { timeout: 3000 });
      } else {
        setTimeout(() => trackView(), 100);
      }
    }

    // Reset view start time when path changes
    viewStartTimeRef.current = Date.now();
    lastPathRef.current = currentPath;
  }, [location.pathname]);

  // Track duration when user leaves the page
  useEffect(() => {
    const handleBeforeUnload = () => {
      const durationSeconds = (Date.now() - viewStartTimeRef.current) / 1000;
      if (durationSeconds > 1) { // Only track if spent at least 1 second
        // Use sendBeacon for reliable tracking during page unload
        const data = {
          page_path: location.pathname,
          duration: Math.round(durationSeconds),
        };

        // Note: We can't use Supabase client during unload, so we use sendBeacon
        // The actual update will be handled by the next page view or a background job
        navigator.sendBeacon('/api/track-duration', JSON.stringify(data));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const durationSeconds = (Date.now() - viewStartTimeRef.current) / 1000;
        if (durationSeconds > 1) {
          trackDuration(location.pathname, durationSeconds);
        }
      } else if (document.visibilityState === 'visible') {
        viewStartTimeRef.current = Date.now();
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      // Track duration when component unmounts (navigation away)
      const durationSeconds = (Date.now() - viewStartTimeRef.current) / 1000;
      if (durationSeconds > 1) {
        trackDuration(location.pathname, durationSeconds);
      }
    };
  }, [location.pathname]);
}

/**
 * Component to automatically track page views
 * Wrap your app with this component
 */
export function PageTracker({ children }: { children: React.ReactNode }) {
  usePageTracker();
  return children;
}

/**
 * Hook to manually track custom page views
 * Useful for tracking virtual page views (e.g., modal opens, tab switches)
 */
export function useCustomPageView() {
  const trackCustomPageView = async (data: PageViewData) => {
    try {
      const visitorId = getVisitorId();
      const sessionId = getSessionId();

      await supabase.from('page_views').insert({
        page_path: data.page_path,
        page_title: data.page_title || document.title,
        entity_type: data.entity_type,
        entity_id: data.entity_id,
        visitor_id: visitorId,
        session_id: sessionId,
        referrer: data.referrer || document.referrer || null,
        user_agent: navigator.userAgent,
      });
    } catch (error) {
      console.error('Error tracking custom page view:', error);
    }
  };

  return { trackCustomPageView };
}
