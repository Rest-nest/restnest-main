import { useState, useEffect, useRef } from 'react';
import { useSEOContext } from '../contexts/SEOContext';
import type { SEOSetting } from '../lib/queries';

/**
 * Sanitize SEO field - converts empty strings to null
 */
function sanitize(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Hook for static page SEO (uses pre-cached data from localStorage/context)
 *
 * Key behavior:
 * - Returns null values until real Supabase data is available
 * - Only updates document.title when we have REAL data (not fallbacks)
 * - Uses localStorage cache for instant load on subsequent visits
 *
 * @param path - The page path (e.g., '/', '/about', '/contact')
 * @returns SEO settings from Supabase or null
 */
export function usePageSEO(path: string): SEOSetting | null {
  const { getPageSEO, isReady } = useSEOContext();
  const [seoSettings, setSeoSettings] = useState<SEOSetting | null>(() => getPageSEO(path));
  const hasSetTitle = useRef(false);

  // Update when cache changes
  useEffect(() => {
    const cached = getPageSEO(path);
    if (cached) {
      setSeoSettings(cached);
    }
  }, [path, getPageSEO, isReady]);

  // Only update document.title when we have REAL data from Supabase
  useEffect(() => {
    if (seoSettings?.meta_title && !hasSetTitle.current) {
      const title = sanitize(seoSettings.meta_title);
      if (title) {
        document.title = title;
        hasSetTitle.current = true;
      }
    }
  }, [seoSettings]);

  // Reset title flag on path change
  useEffect(() => {
    hasSetTitle.current = false;
  }, [path]);

  return seoSettings;
}

/**
 * Hook for dynamic entity SEO (property, blog, experience)
 *
 * Key behavior:
 * - Fetches SEO data when entityId is available
 * - Caches in localStorage for future visits
 * - Only updates document.title when we have REAL data
 *
 * @param entityType - The entity type ('property', 'blog', 'experience')
 * @param entityId - The entity ID (can be null/undefined during loading)
 * @returns SEO settings from Supabase or null
 */
export function useEntitySEO(entityType: string, entityId: string | null | undefined): SEOSetting | null {
  const { getEntitySEO, fetchEntitySEO } = useSEOContext();
  const [seoSettings, setSeoSettings] = useState<SEOSetting | null>(null);
  const hasSetTitle = useRef(false);

  // Fetch entity SEO when entityId is available
  useEffect(() => {
    if (!entityId) {
      setSeoSettings(null);
      hasSetTitle.current = false;
      return;
    }

    // Check cache first
    const cached = getEntitySEO(entityType, entityId);
    if (cached) {
      setSeoSettings(cached);
      return;
    }

    // Fetch from Supabase
    let isMounted = true;
    fetchEntitySEO(entityType, entityId).then(data => {
      if (isMounted && data) {
        setSeoSettings(data);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [entityType, entityId, getEntitySEO, fetchEntitySEO]);

  // Only update document.title when we have REAL data
  useEffect(() => {
    if (seoSettings?.meta_title && !hasSetTitle.current) {
      const title = sanitize(seoSettings.meta_title);
      if (title) {
        document.title = title;
        hasSetTitle.current = true;
      }
    }
  }, [seoSettings]);

  return seoSettings;
}
