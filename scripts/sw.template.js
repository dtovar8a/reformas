// Service worker de Reformas: guarda la aplicación para usarla sin conexión. Lo genera la
// compilación (scripts/serviceWorker.mjs) con la lista de ficheros y una versión que cambia con ellos.
// Los ficheros llevan huella en el nombre: se sirven de la caché. La página se pide a la red y, sin
// conexión, sale la guardada. Una versión nueva espera a que el usuario pulse «Actualizar».

const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `reformas-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('reformas-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match('./index.html', { ignoreVary: true })) ?? Response.error()));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit ?? fetch(req)));
});
