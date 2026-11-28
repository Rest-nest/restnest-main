import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { SEOSetting } from '../lib/queries';

/**
 * SEO Context - Provides centralized SEO data management with localStorage caching
 *
 * Key features:
 * 1. Caches SEO data in localStorage for instant access on page load
 * 2. Pre-fetches all page SEO settings on app initialization
 * 3. Only updates document.title when we have REAL Supabase data
 */

const STORAGE_KEY = 'restnest_seo_cache';
const CACHE_VERSION = 1;

interface SEOCache {
  version: number;
  timestamp: number;
  pages: Record<string, SEOSetting>;
  entities: Record<string, SEOSetting>;
}

interface SEOContextValue {
  // Get cached SEO for static pages (by path)
  getPageSEO: (path: string) => SEOSetting | null;
  // Get cached SEO for dynamic entities
  getEntitySEO: (entityType: string, entityId: string) => SEOSetting | null;
  // Fetch and cache entity SEO (for dynamic pages)
  fetchEntitySEO: (entityType: string, entityId: string) => Promise<SEOSetting | null>;
  // Check if SEO context is ready
  isReady: boolean;
}

const SEOContext = createContext<SEOContextValue | null>(null);

// Static page paths to pre-fetch
const STATIC_PAGE_PATHS = [
  '/',
  '/about',
  '/contact',
  '/blog',
  '/properties',
  '/experiences',
  '/journey',
  '/faq',
  '/booking-policy',
  '/privacy-policy',
  '/terms',
  '/travel-insurance',
  '/collective-rentals',
  '/management'
];

// Load cache from localStorage
function loadCache(): SEOCache {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      // Check version and expiry (24 hours)
      if (parsed.version === CACHE_VERSION && Date.now() - parsed.timestamp < 24 * 60 * 60 * 1000) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('[SEO] Failed to load cache:', e);
  }
  return { version: CACHE_VERSION, timestamp: Date.now(), pages: {}, entities: {} };
}

// Save cache to localStorage
function saveCache(cache: SEOCache) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch (e) {
    console.warn('[SEO] Failed to save cache:', e);
  }
}

interface SEOProviderProps {
  children: ReactNode;
}

export function SEOProvider({ children }: SEOProviderProps) {
  const [cache, setCache] = useState<SEOCache>(() => loadCache());
  const [isReady, setIsReady] = useState(false);

  // Pre-fetch all static page SEO settings on mount
  useEffect(() => {
    const fetchAllPageSEO = async () => {
      try {
        const { data, error } = await supabase
          .from('seo_settings')
          .select('*')
          .eq('entity_type', 'page')
          .in('page_path', STATIC_PAGE_PATHS);

        if (error) {
          console.error('[SEO] Error fetching page SEO:', error);
          setIsReady(true);
          return;
        }

        if (data && data.length > 0) {
          const newPages: Record<string, SEOSetting> = {};
          data.forEach((seo) => {
            if (seo.page_path) {
              newPages[seo.page_path] = seo;
            }
          });

          setCache(prev => {
            const updated = {
              ...prev,
              timestamp: Date.now(),
              pages: { ...prev.pages, ...newPages }
            };
            saveCache(updated);
            return updated;
          });
        }
      } catch (error) {
        console.error('[SEO] Failed to fetch page SEO:', error);
      } finally {
        setIsReady(true);
      }
    };

    fetchAllPageSEO();
  }, []);

  // Get SEO for static pages from cache
  const getPageSEO = useCallback((path: string): SEOSetting | null => {
    return cache.pages[path] || null;
  }, [cache.pages]);

  // Get entity SEO from cache
  const getEntitySEO = useCallback((entityType: string, entityId: string): SEOSetting | null => {
    const key = `${entityType}:${entityId}`;
    return cache.entities[key] || null;
  }, [cache.entities]);

  // Fetch and cache entity SEO
  const fetchEntitySEO = useCallback(async (entityType: string, entityId: string): Promise<SEOSetting | null> => {
    const key = `${entityType}:${entityId}`;

    // Check cache first
    if (cache.entities[key]) {
      return cache.entities[key];
    }

    try {
      const { data, error } = await supabase
        .from('seo_settings')
        .select('*')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .maybeSingle();

      if (error) {
        console.error(`[SEO] Error fetching ${entityType} SEO:`, error);
        return null;
      }

      if (data) {
        setCache(prev => {
          const updated = {
            ...prev,
            timestamp: Date.now(),
            entities: { ...prev.entities, [key]: data }
          };
          saveCache(updated);
          return updated;
        });
        return data;
      }

      return null;
    } catch (error) {
      console.error(`[SEO] Failed to fetch ${entityType} SEO:`, error);
      return null;
    }
  }, [cache.entities]);

  const value: SEOContextValue = {
    getPageSEO,
    getEntitySEO,
    fetchEntitySEO,
    isReady
  };

  return (
    <SEOContext.Provider value={value}>
      {children}
    </SEOContext.Provider>
  );
}

export function useSEOContext() {
  const context = useContext(SEOContext);
  if (!context) {
    throw new Error('useSEOContext must be used within an SEOProvider');
  }
  return context;
}
