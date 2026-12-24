// Lets the browser version open without internet. Map packs are kept by the game itself (src/packs.js), never here.
const C = 'pahadi-app-1', HEAVY = /\/maps\/[^/]+\/(map\.json|names\.json|sat\.jpg|.*\.bin)$/;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('pahadi-app-') && k !== C) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin || HEAVY.test(u.pathname) || r.headers.has('range')) return;
  const keep = async (q) => { if (q.ok && q.type === 'basic') { const c = await caches.open(C); await c.put(r, q.clone()).catch(() => {}); } return q; };
  // files with a hash in the name never change; everything else is asked for first, so an update shows at once
  e.respondWith(/\/assets\//.test(u.pathname) ? caches.match(r).then((h) => h || fetch(r).then(keep)) : fetch(r).then(keep).catch(async () => await caches.match(r, { ignoreSearch: true }) || Response.error()));
});
