const CACHE = 'missoes-a-dois-v2';
const CORE = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './manifest.json',
  './assets/icon.svg',
  './assets/bg-missao-1.webp',
  './assets/bg-missao-2.webp',
  './js/sound-fx.js',
  './js/illustrations.js',
  './js/relay-sync.js',
  './js/heart-fx.js',
  './js/store.js',
  './js/app.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.status === 200) {
          const cp = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, cp));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
