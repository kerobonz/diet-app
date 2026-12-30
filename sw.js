const CACHE_NAME = 'karulog-pwa-v5';
const IMAGE_CACHE_NAME = 'karulog-images-v1';
const CHARACTER_IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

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
  const keepCaches = new Set([CACHE_NAME, IMAGE_CACHE_NAME]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !keepCaches.has(key))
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

  // 1. Network-first for HTML navigation so app updates arrive promptly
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

  // 2. Network-first for messages.json and images/manifest.json so additions/deletions reflect immediately
  if (
    url.origin === self.location.origin &&
    (url.pathname.endsWith('/messages.json') || url.pathname.endsWith('/images/manifest.json'))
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

  // 3. Cache-first for character image files under images/ for instant repeat rendering
  if (
    url.origin === self.location.origin &&
    url.pathname.includes('/images/') &&
    CHARACTER_IMAGE_EXT.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(IMAGE_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              if (response && response.ok) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => new Response('', { status: 404 }));
        })
      )
    );
    return;
  }

  // 4. Stale-while-revalidate for CDN resources (Chart.js, Google Fonts)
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

  // 5. Cache-first for local app shell assets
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
