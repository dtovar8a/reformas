// Service worker de Reformas: guarda la aplicación para usarla sin conexión. Lo genera la
// compilación (scripts/serviceWorker.mjs) con la lista de ficheros y una versión que cambia con ellos.
// Los ficheros llevan huella en el nombre: se sirven de la caché. La página se pide a la red y, sin
// conexión, sale la guardada. Una versión nueva espera a que el usuario pulse «Actualizar».
// Lo que pesa y casi no se usa (pdf.js, para importar planos en PDF) se guarda la primera vez que se pide.

const VERSION = '__VERSION__';
const FILES = __FILES__;
const LAZY = __LAZY__;
const CACHE = `reformas-${VERSION}`;
const lazyPaths = new Set(LAZY.map((f) => new URL(f, self.location.href).pathname));

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES);
      // Lo que ya se había guardado al usarlo en la versión anterior pasa a esta (si no ha cambiado).
      for (const key of await caches.keys()) {
        if (key === CACHE || !key.startsWith('reformas-')) continue;
        const old = await caches.open(key);
        for (const f of LAZY) {
          const hit = await old.match(f);
          if (hit) await cache.put(f, hit);
        }
      }
    })(),
  );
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
  event.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then(async (hit) => {
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && lazyPaths.has(new URL(req.url).pathname)) await (await caches.open(CACHE)).put(req, res.clone());
      return res;
    }),
  );
});
