const CACHE_NAME = 'karulog-pwa-v4';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './messages.json',
  './images/manifest.json',
  './css/style.css',
  './js/storage.js',
  './js/stats.js',
  './js/character.js',
  './js/messages.js',
  './js/chart.js',
  './js/app.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Network-first for HTML navigation so app updates arrive promptly
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Network-first (bypassing HTTP cache) for messages.json, images/manifest.json, and character images
  if (
    url.origin === self.location.origin &&
    (url.pathname.endsWith('/messages.json') ||
      url.pathname.endsWith('/images/manifest.json') ||
      url.pathname.includes('/images/'))
  ) {
    event.respondWith(
      fetch(new Request(request.url, { cache: 'no-cache' }))
        .then((response) => {
          if (response && response.ok) {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => {
            if (cached) return cached;
            if (url.pathname.endsWith('/images/manifest.json')) {
              return caches.match('./images/manifest.json').then(
                (fallbackManifest) =>
                  fallbackManifest ||
                  new Response(
                    '{"normal":[],"happy":[],"cheer":[],"worry":[],"surprised":[]}',
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                  )
              );
            }
            return new Response('', { status: 404 });
          })
        )
    );
    return;
  }

  // Stale-while-revalidate for CDN resources (Chart.js, Google Fonts)
  if (url.origin !== self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetched = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const cloned = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetched;
      })
    );
    return;
  }

  // Cache-first for local app assets
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const cloned = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
        }
        return response;
      });
    })
  );
});
