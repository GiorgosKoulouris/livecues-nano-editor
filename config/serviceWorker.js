// The service worker. config/pwa.ts puts VERSION and FILES in front of it, and writes sw.js.
/* global VERSION, FILES */
const PREFIX = 'nanoeditor-';
const CACHE = PREFIX + VERSION;

// Everything, before the version counts as installed. Past the HTTP cache, which may be older.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))),
  );
});

// An update waits here until a page asks for it (spec §2).
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') void self.skipWaiting();
});

// Claiming the first visit's page makes a later version wait for it, rather than replace its cache.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // A page's address without its slash: send the browser on, as GitHub Pages does.
  const scope = new URL('./', self.location.href).pathname;
  if (
    request.mode === 'navigate' &&
    url.pathname.startsWith(scope) &&
    FILES.includes(`${url.pathname.slice(scope.length)}/index.html`)
  ) {
    url.pathname += '/';
    event.respondWith(Response.redirect(url.href, 301));
    return;
  }
  if (url.pathname.endsWith('/')) url.pathname += 'index.html';
  event.respondWith(
    caches
      .open(CACHE)
      // The query only matters to the page itself, as in editor/?demo.
      .then((cache) => cache.match(url.href, { ignoreSearch: true, ignoreVary: true }))
      .then((cached) => cached ?? fetch(request)),
  );
});
