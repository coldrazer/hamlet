// Offline play: cache the game files so demo mode runs with no connection.
// Live calls (api/...) always go to the network and are never cached.
const CACHE = 'hamlet-v26';
const FILES = [
  './',
  'core/config.js',
  'core/daily.js',
  'core/errands.js',
  'core/flagline.js',
  'core/guard.js',
  'core/i18n.js',
  'core/metrics.js',
  'core/mind.js',
  'core/prefs.js',
  'core/prices.js',
  'core/providers.js',
  'core/recover.js',
  'core/rng.js',
  'core/router.js',
  'core/sim.js',
  'core/village.js',
  'core/villagers.js',
  'core/weekly.js',
  'core/world.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon.svg',
  'index.html',
  'main.js',
  'manifest.webmanifest',
  'style.css',
  'ui/access.js',
  'ui/audio.js',
  'ui/bubbles.js',
  'ui/nexus.js',
  'ui/ops.js',
  'ui/portraits.js',
  'ui/prodextras.js',
  'ui/recap.js',
  'ui/spectator.js',
  'ui/sprites.js',
  'ui/timeline.js',
  'ui/touch.js',
  'ui/town3d.js',
  'ui/townmap.js',
  'ui/tutorial.js',
  'ui/village.js',
  'ui/village3d/craft.js',
  'ui/village3d/landscape.js',
  'ui/village3d/people.js',
  'ui/village3d/town.js',
  'ui/village3d/view.js',
  'ui/whatif.js',
  'vendor/README.md',
  'vendor/three.LICENSE',
  'vendor/three.module.min.js',
  'village.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // network first so updates land, cache when offline
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match('./'))));
});
