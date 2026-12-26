// Service Worker der Finanzen-App.
// Netz zuerst: ist Internet da, kommt immer die neueste Oberfläche.
// Ohne Internet startet die zuletzt geladene Version aus dem Cache.
// Datenanfragen (andere Adresse) werden nicht gecacht.
const CACHE = 'finanzen-v28';
const SHELL = ['./', 'index.html', 'kern.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok && !url.search.includes('chk=')) cache.put(req, res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate' && !url.pathname.includes('/alt/')) {
          const shell = await cache.match('index.html');
          if (shell) return shell;
        }
        throw e;
      }
    })()
  );
});
