/* Service worker: застосунок і збережені фрагменти карти працюють без інтернету. */
const SHELL = 'shell-v8.2.3';
const FILES = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'vendor/leaflet.js', 'vendor/leaflet-rotate.js', 'vendor/leaflet.css',
  'keys.json',
  'data/areas.json.x', 'data/places.json.x', 'data/roads.json.x', 'data/dnister/meta.json.x', 'data/dnister/dno.png.x', 'data/dnister/relief.jpg.x', 'data/dnister/izobaty.json.x', 'data/bug/relief.jpg.x', 'data/bug/zony.json.x', 'data/bug/waters.json.x', 'data/dnister/rel.json.x', 'data/bug/rel.json.x', 'data/sat_tiles.json.x', 'data/spots.json.x', 'data/hab.json.x', 'data/reg.json.x', 'data/dnister/detail.json.x', 'data/dnister/izobaty_det.json.x', 'data/dnister/det0.png.x', 'data/dnister/det1.png.x', 'data/dnister/det2.png.x', 'data/dnister/det3.png.x'];
const TILE_HOSTS = ['server.arcgisonline.com'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (TILE_HOSTS.includes(u.hostname)) {
    // фрагменти карти: спершу з телефона, інакше з мережі (і запам'ятати)
    e.respondWith(caches.open('tiles').then(async c => {
      const hit = await c.match(e.request.url);
      if (hit) return hit;
      try { const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request.url, r.clone()); return r; }
      catch { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (u.hostname.includes('fonts.g')) {
    e.respondWith(caches.open('fonts').then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; }).catch(() => new Response('', { status: 504 }))));
    return;
  }
  if (u.origin === location.origin) {
    // файли застосунку беремо лише з кешу поточної версії (усі разом, без змішування версій); оновлення — новою версією sw.js
    e.respondWith(caches.open(SHELL).then(async c => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request).catch(() => new Response('', { status: 504 }))));
  }
});
