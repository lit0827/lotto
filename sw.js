/* 로또 번호 도우미: 오프라인 실행 */
const FILES = ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
const BASE = self.registration.scope;
let job = null, jobAt = 0;
function db(mode, fn) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('LOTTO_SHELL', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('f');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const d = r.result, t = d.transaction('f', mode), q = fn(t.objectStore('f'));
      t.oncomplete = () => { d.close(); ok(q.result); };
      t.onerror = t.onabort = () => { d.close(); no(t.error); };
    };
  });
}
const load = f => db('readonly', o => o.get(f)).catch(() => null);
function same(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
async function pull(f) {
  const r = await fetch(new Request(BASE + f, { cache: 'no-cache' }));
  if (!r.ok) throw Error(f + ' ' + r.status);
  const b = await r.arrayBuffer(), old = await load(f);
  if (old && same(old.b, b)) return false;
  await db('readwrite', o => o.put({ b: b, t: r.headers.get('content-type') || '' }, f));
  return !!old;
}
function refresh() {
  if (!job || Date.now() - jobAt > 60000) {
    jobAt = Date.now();
    job = Promise.all(FILES.map(f => pull(f).catch(() => false))).then(a => a[0]);
  }
  return job;
}
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(Promise.all(FILES.map(pull)));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => {
  if (e.data === 'check') e.waitUntil(refresh().then(n => { if (n && e.source) e.source.postMessage('new'); }));
});
self.addEventListener('fetch', e => {
  const q = e.request;
  if (q.method !== 'GET' || !q.url.startsWith(BASE)) return;
  let f = q.url.slice(BASE.length).split(/[?#]/)[0];
  if (f === '') f = 'index.html';
  if (FILES.indexOf(f) < 0) return;
  const got = load(f);
  if (q.mode === 'navigate') e.waitUntil(got.then(() => { jobAt = 0; return refresh(); }));
  e.respondWith(got.then(c => c ? new Response(c.b, { headers: { 'content-type': c.t } }) : fetch(q)));
});
