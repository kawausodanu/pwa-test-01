const START_URL = self.registration.scope;
// Keep the prefix so activation can remove the previous Hello World cache.
const CACHE_PREFIX = `hello-world:${START_URL}:`;
const CACHE_NAME = `${CACHE_PREFIX}v5`;
const ASSET_URLS = [
  './',
  './styles.css',
  './app.js',
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
].map((path) => new URL(path, START_URL).href);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(ASSET_URLS.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const oldCaches = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME);
    await Promise.all(oldCaches.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(START_URL)) return;
  const navigation = request.mode === 'navigate';
  if (!navigation && !ASSET_URLS.includes(request.url)) return;

  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(CACHE_NAME);
    const fallbackUrl = navigation ? START_URL : request.url;
    return (await cache.match(fallbackUrl)) || Response.error();
  }));
});
