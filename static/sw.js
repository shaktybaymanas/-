// Offline support: static files are cached on first use, pages and API calls go to the local server first.
const CACHE = 'ai-car-doctor-v36';
const CORE = [
  '/',
  '/static/app.css?v=19',
  '/static/app.js?v=15',
  '/static/js/layout.js?v=1',
  '/static/js/enhance.js?v=32',
  '/static/js/viewer3d.js?v=10',
  '/static/js/drift-intro.js?v=7',
  '/static/js/drift-tunnel.js?v=2',
  '/static/audio/f10-drift-v9.wav',
  '/static/js/car-body.js?v=2',
  '/static/js/bmw-f10.js?v=2',
  '/static/js/bmw-f90.js',
  '/static/js/camry-older.js',
  '/static/js/camry-modern.js',
  '/static/js/vehicle-fascia.js',
  '/static/vendor/three/addons/utils/BufferGeometryUtils.js',
  '/static/vendor/three/three.module.min.js',
  '/static/vendor/inter/Inter-Regular.woff2',
  '/static/vendor/inter/Inter-SemiBold.woff2',
  '/static/icons/icon.svg',
  '/manifest.webmanifest',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // Diagnoses always come from the server.
  if (url.pathname.startsWith('/static/')) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })),
    );
    return;
  }
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok && request.mode === 'navigate') {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put('/', copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then(cached => cached || caches.match('/'))),
  );
});
