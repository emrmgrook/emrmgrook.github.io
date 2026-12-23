// Phone Watcher - keeps the page and its AI files on the phone after the first visit, so it opens with no internet.
// (Telegram sending still needs internet; messages wait on the phone until it is back.)
let CACHE = 'pw';
self.addEventListener('install', ev => {
  ev.waitUntil((async () => {
    const r = await fetch('files.json', { cache: 'no-store' }); const j = await r.json();
    const c = await caches.open('pw-' + j.version);
    for (const f of j.files) { try { await c.add(new Request(f, { cache: 'reload' })); } catch (e) { /* a missing optional file (plates) is fine */ } }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', ev => {
  ev.waitUntil((async () => {
    const r = await fetch('files.json', { cache: 'no-store' }).catch(() => null); const j = r ? await r.json().catch(() => null) : null;
    if (j) { for (const k of await caches.keys()) if (k !== 'pw-' + j.version) await caches.delete(k); }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', ev => {
  const u = new URL(ev.request.url);
  if (ev.request.method !== 'GET' || u.origin !== location.origin) return;          // Telegram goes straight to the internet
  const fresh = ev.request.mode === 'navigate' || u.pathname.endsWith('/files.json') || u.pathname.endsWith('.js') && !u.pathname.includes('/vendor/');
  ev.respondWith((async () => {
    if (fresh) { try { const n = await fetch(ev.request, { cache: 'no-cache' }); if (n.ok) { const ks = await caches.keys(); if (ks[0]) (await caches.open(ks[0])).put(ev.request, n.clone()); } return n; } catch { } }
    const hit = await caches.match(ev.request, { ignoreSearch: true }); if (hit) return hit;
    return fetch(ev.request);
  })());
});
