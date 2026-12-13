// revision and files are generated from the production build.
const prefix = 'yomustory:' + self.registration.scope + ':';
const version = prefix + revision;
const urls = new Set(files.map((file) => new URL(file, self.registration.scope).href));
const index = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) =>
    cache.addAll([...urls].map((url) => new Request(url, { cache: 'reload' })))));
});

// Wait for old tabs to close before replacing their matching JS and JSON.
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== version).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.hash = '';
  url.search = '';
  const key = url.href === self.registration.scope ? index : url.href;
  if (!urls.has(key)) return;
  event.respondWith(caches.open(version).then(async (cache) => (await cache.match(key)) ?? fetch(event.request)));
});
