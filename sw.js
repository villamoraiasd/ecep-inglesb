/* Funciona sin conexión una vez instalada.
   App: red primero (para recibir actualizaciones) y copia en caché.
   Audios: se guardan completos la primera vez que se escuchan y luego se sirven desde el teléfono. */
const C = 'ecep-ingles-v3';
const A = 'ecep-ingles-audio-v1';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png',
  './data/keys.js', './data/ofi-2017.js', './data/ofi-2018.js', './data/ofi-2019.js', './data/ofi-2020.js',
  './data/ofi-2021.js', './data/ofi-2024.js', './data/nuevas.js', './data/estudio.js'];

self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== A).map(k => caches.delete(k)))));
  self.clients.claim();
});

/* Responde a una petición con Range a partir del archivo completo guardado */
async function fromCache(full, req) {
  const range = req.headers.get('range');
  if (!range) return full;
  const buf = await full.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const size = buf.byteLength;
  let start = m[1] ? parseInt(m[1], 10) : 0;
  let end = m[2] ? parseInt(m[2], 10) : size - 1;
  if (!m[1] && m[2]) { start = Math.max(0, size - parseInt(m[2], 10)); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': full.headers.get('Content-Type') || 'audio/mpeg',
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}

async function audio(e) {
  const url = new URL(e.request.url); url.search = '';
  const cache = await caches.open(A);
  const hit = await cache.match(url.href);
  if (hit) return fromCache(hit, e.request);
  /* Primera vez: se reproduce desde internet y, en paralelo, se guarda el archivo completo */
  e.waitUntil(fetch(url.href).then(r => { if (r.ok && r.status === 200) return cache.put(url.href, r); }).catch(() => {}));
  return fetch(e.request);
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('.mp3')) { e.respondWith(audio(e)); return; }
  /* no-cache: siempre pregunta al servidor si hay una versión nueva */
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
    if (r.ok && r.status === 200) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
