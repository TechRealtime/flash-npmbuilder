// FlashX npmBuilder Service Worker v1.6.0 - Enables Chrome Native PWA Installation without stale caches
const CACHE_NAME = 'flashx-pwa-v1.6.0';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Bypass API, WebSocket, and user project preview paths completely
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws/') ||
    url.pathname.startsWith('/preview/') ||
    url.pathname.startsWith('/p/') ||
    event.request.method !== 'GET'
  ) {
    return;
  }

  // Always fetch fresh network resources for HTML & root without cache interference
  if (url.pathname === '/' || url.pathname.endsWith('.html') || url.pathname === '/sw.js') {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  // Network-first for static assets; fall back cleanly without storing stale builds
  event.respondWith(fetch(event.request));
});
