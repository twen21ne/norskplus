// Offline cache: serve from cache instantly, refresh in background.
const V = 'norskplus-v1';
const CORE = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'js/app.js', 'js/ui.js', 'js/store.js', 'js/data.js', 'js/speech.js', 'js/ai.js', 'js/tap.js', 'js/session.js',
  'js/views/home.js', 'js/views/learn.js', 'js/views/read.js', 'js/views/talk.js', 'js/views/scan.js',
  'data/vocab.json', 'data/grammar.json', 'data/stories.json', 'data/dialogues.json', 'data/phrases.json', 'icons/icon-192.png', 'icons/icon-180.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(CORE).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
