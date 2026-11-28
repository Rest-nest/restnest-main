// Service Worker for caching Supabase images and other static assets
const CACHE_NAME = `restnest-v${Date.now()}`;
const CACHE_VERSION = '1.0.1';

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
  '/favicon.svg',
];

const CACHE_STRATEGIES = {
  CACHE_FIRST: 'cache-first',
  NETWORK_FIRST: 'network-first',
  STALE_WHILE_REVALIDATE: 'stale-while-revalidate',
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS);
    })
  );
  self.skipWaiting();
});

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

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;

  if (url.hostname.includes('supabase.restnest.ca') || url.hostname.includes('supabase.co')) {
    if (url.pathname.includes('/rest/v1/') || url.pathname.includes('/storage/v1/')) {
      if (url.pathname.includes('properties')) {
        event.respondWith(fetch(request));
        return;
      }
      event.respondWith(networkFirstStrategy(request));
      return;
    }
    event.respondWith(cacheFirstStrategy(request));
    return;
  }

  if (request.destination === 'image') {
    event.respondWith(cacheFirstStrategy(request));
    return;
  }

  if ((request.destination === 'style' || request.destination === 'script') && isSameOrigin) {
    event.respondWith(staleWhileRevalidateStrategy(request));
    return;
  }

  if (url.pathname.startsWith('/rest/v1/') || url.pathname.startsWith('/api/')) {
    if (url.pathname.includes('/properties') || url.search.includes('properties')) {
      event.respondWith(fetch(request));
      return;
    }
    event.respondWith(networkFirstStrategy(request));
  }
});

async function cacheFirstStrategy(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(request);

  if (cachedResponse) {
    return cachedResponse;
  }

  const networkResponse = await fetch(request);

  if (networkResponse.ok) {
    await cache.put(request, networkResponse.clone());
  }

  return networkResponse;
}

async function networkFirstStrategy(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const networkResponse = await fetch(request);

    if (networkResponse.ok) {
      await cache.put(request, networkResponse.clone());
    }

    return networkResponse;
  } catch (error) {
    const cachedResponse = await cache.match(request);

    if (cachedResponse) {
      return cachedResponse;
    }

    throw error;
  }
}

async function staleWhileRevalidateStrategy(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(request);

  const fetchPromise = fetch(request)
    .then(async (networkResponse) => {
      if (networkResponse.ok) {
        await cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })
    .catch(() => cachedResponse || fetch(request));

  return cachedResponse || fetchPromise;
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-data') {
    event.waitUntil(Promise.resolve());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data.url));
});
