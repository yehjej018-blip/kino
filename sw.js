/**
 * Service Worker: приложение открывается без интернета.
 * Оболочка кладётся в кэш при установке, постеры кэшируются при первом показе.
 * При изменении файлов достаточно поднять версию CACHE.
 */
const CACHE = 'kino-v3'; // v3: кнопка «Где смотреть»
const IMG = 'kino-img-v2'; // v2: постеры в высоком разрешении, старый кэш с маленькими удаляется
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/data.js',
  './js/link.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== IMG).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  // Постеры не меняются: сначала кэш, потом сеть
  if (url.pathname.includes('/img/')) {
    event.respondWith(
      caches.open(IMG).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok) cache.put(request, res.clone());
        return res;
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached || cache.match('./index.html'));
      return cached || network;
    })
  );
});
