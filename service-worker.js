/* Luna service worker — offline-first caching. No network calls beyond same-origin asset fetches. */
'use strict';

const CACHE_VERSION = 'luna-v1';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/database.js',
  './js/cycle.js',
  './js/insights.js',
  './js/reminders.js',
  './js/calendar.js',
  './js/journal.js',
  './js/wellness.js',
  './js/settings.js',
  './manifest.json',
  './assets/favicon.svg',
  './assets/logo.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/empty-calendar.svg',
  './assets/empty-journal.svg',
  './assets/empty-insights.svg',
  './assets/empty-wellness.svg',
  './assets/empty-storage.svg',
  './assets/fonts/playfair-display.woff2',
  './assets/fonts/playfair-display-italic.woff2',
  './assets/fonts/caveat.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      // `no-cache` forces a revalidation with the server so a new deployment is
      // never masked by the browser's own HTTP cache (Pages sends max-age=600).
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  // The cached copy is served instantly (so the app opens offline and instantly),
  // and the same request is also refreshed in the background, which means a new
  // deployment replaces old files on the next launch without any manual version bump.
  const networkUpdate = fetch(new Request(request, { cache: 'no-cache' })).then((response) => {
    if (response && response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
    }
    return response;
  });

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return networkUpdate.catch(() => {
        if (request.destination === 'image' || request.destination === 'font') {
          return new Response('', { status: 504, statusText: 'Offline' });
        }
        return caches.match('./index.html');
      });
    })
  );
  event.waitUntil(networkUpdate.catch(() => {}));
});
