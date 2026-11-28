/**
 * Simple in-memory cache for API responses
 * Reduces redundant Supabase queries
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const cache = new Map<string, CacheEntry<any>>();
const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes default TTL

/**
 * Get cached data or fetch new data
 * @param key - Cache key
 * @param fetcher - Function to fetch data if not cached
 * @param ttl - Time to live in milliseconds (default: 5 minutes)
 */
export async function getCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttl: number = DEFAULT_TTL
): Promise<T> {
  const entry = cache.get(key);

  // Check if cache exists and is still valid
  if (entry && Date.now() - entry.timestamp < ttl) {
    return entry.data as T;
  }

  // Fetch fresh data
  const data = await fetcher();

  // Cache the result
  cache.set(key, {
    data,
    timestamp: Date.now()
  });

  return data;
}

/**
 * Invalidate a specific cache entry
 */
export function invalidateCache(key: string): void {
  cache.delete(key);
}

/**
 * Invalidate all property-related cache entries
 */
export function invalidatePropertiesCache(): void {
  cache.delete('properties_home');
  cache.delete('properties_extraordinary');
}

/**
 * Clear all cache entries
 */
export function clearCache(): void {
  cache.clear();
}

/**
 * Invalidate cache entries matching a pattern
 */
export function invalidateCachePattern(pattern: string): void {
  const regex = new RegExp(pattern);
  for (const key of cache.keys()) {
    if (regex.test(key)) {
      cache.delete(key);
    }
  }
}

/**
 * Preload data into cache
 */
export function preloadCache<T>(key: string, data: T): void {
  cache.set(key, {
    data,
    timestamp: Date.now()
  });
}
