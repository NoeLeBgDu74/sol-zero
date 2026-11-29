// Service worker : le jeu reste jouable hors ligne (entraînement) une fois chargé.
// Réseau d'abord pour les fichiers du jeu (mises à jour immédiates), cache en secours.
const CACHE = 'solzero-v1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const cdn = url.hostname === 'cdn.jsdelivr.net' || url.hostname.endsWith('googleapis.com') || url.hostname.endsWith('gstatic.com');
  if (url.origin !== location.origin && !cdn) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (cdn) { // fichiers versionnés : cache d'abord
      const hit = await cache.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res;
    }
    try { const res = await fetch(req); if (res.ok) cache.put(req, res.clone()); return res; }
    catch (err) { const hit = await cache.match(req); if (hit) return hit; throw err; }
  })());
});
