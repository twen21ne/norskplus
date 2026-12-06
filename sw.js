// Offline cache: app shell precached; content, audio and the course are cached as you use them.
const V = 'norskplus-v2-20261206';
const CORE = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'js/app.js', 'js/ui.js', 'js/store.js', 'js/data.js', 'js/speech.js', 'js/ai.js', 'js/tap.js', 'js/session.js', 'js/hash.js', 'js/vault.js',
  'js/views/home.js', 'js/views/learn.js', 'js/views/read.js', 'js/views/talk.js', 'js/views/scan.js', 'js/views/kurs.js', 'js/views/drill.js',
  'data/vocab.json', 'data/grammar.json', 'data/stories.json', 'data/stories-extra.json', 'data/dialogues.json', 'data/phrases.json', 'data/audio.json', 'data/book.bin',
  'icons/icon-192.png', 'icons/icon-180.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(CORE).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  // keep recorded audio from older versions (it never changes), drop old app code
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== 'norskplus-audio').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.headers.has('range')) return;
  // audio files are immutable (named by content hash): cache first, forever
  if (/\/audio\//.test(u.pathname)) {
    e.respondWith(caches.open('norskplus-audio').then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }));
    return;
  }
  // app + data: serve from cache instantly, refresh in background
  e.respondWith(caches.open(V).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
