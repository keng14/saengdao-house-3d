// Offline support: pages are fetched fresh when online (so updates arrive), everything else is kept after first use.
const CACHE = 'saengdao-v3';
const SHELL = ['./models/house.glb', './models/structure.glb', './', './boq.html', './boq.json', './manifest.webmanifest', './icon-192.png'];

addEventListener('install', (event) => {
  skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});
addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => clients.claim()));
});
addEventListener('message', (event) => {
  if (event.data?.cache) event.waitUntil(caches.open(CACHE).then((cache) => Promise.allSettled(event.data.cache.map((u) => cache.add(u)))));
});
addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return; // fonts and other sites go straight to the network
  const fresh = request.mode === 'navigate' || /\.(json|webmanifest|glb)$/.test(request.url);
  event.respondWith(fresh
    ? fetch(request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); return r; }).catch(() => caches.match(request, { ignoreSearch: true, ignoreVary: true }))
    : caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); } return r; })));
});
