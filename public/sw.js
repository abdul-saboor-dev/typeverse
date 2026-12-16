/* Typeverse offline shell.
 * Navigations are network-first so a new deploy is never trapped
 * behind an old cache. Hashed assets, fonts and icons are
 * cache-first because their URLs or contents are stable. The
 * cache name is versioned; the previous version is kept so an
 * already-open tab can still load its lazy world/panel chunks
 * after a deploy. Nothing cross-origin is cached. */
const CACHE = 'typeverse-v62';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './fonts/playfair-500.woff2',
  './fonts/playfair-500-ext.woff2',
  './fonts/plex-mono-400.woff2',
  './fonts/plex-mono-500.woff2',
];

/* Registration happens after load, so the entry bundle was
 * already fetched outside worker control: precaching only the
 * HTML left an offline reopen on the boot fallback. Parse the
 * built HTML for its hashed assets, then the entry script for
 * the lazy chunk names, and cache the lot at install. */
async function precacheBuildAssets(cache) {
  const response = await fetch('./index.html');
  if (!response.ok) return;
  const html = await response.text();
  const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)]
    .map((match) => match[1]);
  await Promise.all(assets.map((asset) => cache.add(asset).catch(() => {})));
  const entry = assets.find((asset) => asset.endsWith('.js'));
  if (!entry) return;
  const script = await fetch(entry).then((res) => (res.ok ? res.text() : ''));
  const chunks = [...script.matchAll(/["'`](?:\.\/)?(?:assets\/)?([A-Za-z][\w-]*-[\w-]{6,}\.js)["'`]/g)]
    .map((match) => `./assets/${match[1]}`);
  await Promise.all(
    [...new Set(chunks)].map((chunk) => cache.add(chunk).catch(() => {})),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async (cache) => {
        await cache.addAll(CORE);
        await precacheBuildAssets(cache).catch(() => {});
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const version = Number(CACHE.replace('typeverse-v', ''));
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => {
            if (!key.startsWith('typeverse-') || key === CACHE) return false;
            // Keep the previous version: open tabs from before
            // the deploy still request its hashed lazy chunks.
            const other = Number(key.replace('typeverse-v', ''));
            return !Number.isFinite(other) || other < version - 1;
          })
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

function isCacheFirst(url) {
  return url.pathname.includes('/assets/')
    || url.pathname.includes('/fonts/')
    || url.pathname.includes('/icons/')
    || /\.(?:css|js|woff2|png|svg|ico|webmanifest)$/.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Never let an error page replace the offline shell.
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE)
              .then((cache) => cache.put('./index.html', copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true })),
    );
    return;
  }

  if (!isCacheFirst(url)) return;
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
        }
        return response;
      });
    }),
  );
});
