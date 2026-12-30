// Minimal network-first Service Worker for PWA installability & offline shell (zero telemetry)
const CACHE_NAME = 'nocue-audio-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll([
          './',
          './favicon.png',
          './icon-192.png',
          './icon-512.png',
          './corsair-sails-mask.png',
          './manifest.webmanifest',
        ])
      )
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.headers.has('range')) return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (url.origin !== self.location.origin) return;
  if (self.registration?.scope && !url.href.startsWith(self.registration.scope)) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const cacheControl = res.headers.get('cache-control') || '';
        if (
          res.status === 200 &&
          res.type === 'basic' &&
          !res.redirected &&
          !/no-store/i.test(cacheControl)
        ) {
          const clone = res.clone();
          event.waitUntil(
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(event.request, clone))
              .catch(() => undefined)
          );
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          const shell = await caches.match('./');
          if (shell) return shell;
        }
        return new Response('Offline', {
          status: 503,
          statusText: 'Service Unavailable',
        });
      })
  );
});
