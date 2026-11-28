// Service Worker for caching Supabase images and other static assets
const CACHE_NAME = `restnest-v${Date.now()}`; // Unique cache name per build
const CACHE_VERSION = '1.0.1';

// Assets to cache immediately (install)
const PRECACHE_URLS = [
  '/hero.avif',
  '/contact-hero.avif',
  '/Whistler.avif',
  '/Kelowna.jpg',
  '/Elevated.avif',
  '/Immersive.avif',
  '/Columbia.avif',
  '/assets/Restnest.svg',
  '/assets/Restnest-gold.svg',
  '/favicon.svg'
];

// Cache strategies
const CACHE_STRATEGIES = {
  // Cache first, fallback to network (for images)
  CACHE_FIRST: 'cache-first',
  // Network first, fallback to cache (for API calls)
  NETWORK_FIRST: 'network-first',
  // Stale while revalidate (for static assets)
  STALE_WHILE_REVALIDATE: 'stale-while-revalidate'
};

// Install event - cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS);
    })
  );
  self.skipWaiting();
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((cacheName) => cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName))
      );
    })
  );
  self.clients.claim();
});

// Fetch event - implement caching strategies
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip chrome extensions and other protocols
  if (!url.protocol.startsWith('http')) return;

  // Strategy for Supabase API calls - NEVER cache these, always fetch fresh
  // This is critical for ensuring new/updated properties appear immediately
  if (url.hostname.includes('supabase.restnest.ca') || url.hostname.includes('supabase.co')) {
    // Check if it's an API call (not just an image)
    if (url.pathname.includes('/rest/v1/') || url.pathname.includes('/storage/v1/')) {
      // For property queries, NEVER use cache
      if (url.pathname.includes('properties')) {
        event.respondWith(fetch(request));
        return;
      }
      // For other Supabase API calls, use network first
      event.respondWith(networkFirstStrategy(request));
      return;
    }
    // For Supabase images, use cache first
    event.respondWith(cacheFirstStrategy(request));
    return;
  }

  // Strategy for local images - Cache First
  if (request.destination === 'image') {
    event.respondWith(cacheFirstStrategy(request));
    return;
  }

  // Strategy for CSS/JS files - Stale While Revalidate
  if (request.destination === 'style' || request.destination === 'script') {
    event.respondWith(staleWhileRevalidateStrategy(request));
    return;
  }

  // Strategy for local API calls - Network First
  if (url.pathname.startsWith('/rest/v1/') || url.pathname.startsWith('/api/')) {
    // Don't cache properties table queries - always fetch fresh
    if (url.pathname.includes('/properties') || url.search.includes('properties')) {
      event.respondWith(fetch(request));
      return;
    }
    // For other API calls, use network first with cache fallback
    event.respondWith(networkFirstStrategy(request));
    return;
  }
});

// Cache First Strategy - serve from cache, fallback to network
async function cacheFirstStrategy(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(request);

  if (cachedResponse) {
    // Return cached response immediately
    return cachedResponse;
  }

  // Fetch from network
  try {
    const networkResponse = await fetch(request);

    // Cache the response for future
    if (networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }

    return networkResponse;
  } catch (error) {
    console.error('Network request failed:', error);
    throw error;
  }
}

// Network First Strategy - try network, fallback to cache
async function networkFirstStrategy(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const networkResponse = await fetch(request);

    // Update cache with fresh response
    if (networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }

    return networkResponse;
  } catch (error) {
    console.log('Network failed, trying cache:', error);
    const cachedResponse = await cache.match(request);

    if (cachedResponse) {
      return cachedResponse;
    }

    throw error;
  }
}

// Stale While Revalidate Strategy - serve cache, update in background
async function staleWhileRevalidateStrategy(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(request);

  // Fetch in background to update cache
  const fetchPromise = fetch(request).then((networkResponse) => {
    if (networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  });

  // Return cached response immediately, or wait for network if no cache
  return cachedResponse || fetchPromise;
}

// Background sync for offline capability (optional)
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-data') {
    event.waitUntil(
      // Sync any pending API requests here
      Promise.resolve()
    );
  }
});

// Handle notification clicks (if you add push notifications later)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow(event.notification.data.url)
  );
});
