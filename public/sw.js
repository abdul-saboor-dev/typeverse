/* Typeverse offline shell.
 * Navigations are network-first so a new deploy is never trapped
 * behind an old cache. Hashed assets, fonts and icons are
 * cache-first because their URLs or contents are stable. The
 * cache name is versioned; the previous version is kept so an
 * already-open tab can still load its lazy world/panel chunks
 * after a deploy. Nothing cross-origin is cached. */
const CACHE = 'typeverse-v129';
const CORE = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/fonts/playfair-500.woff2',
  '/fonts/playfair-500-ext.woff2',
  '/fonts/plex-mono-400.woff2',
  '/fonts/plex-mono-500.woff2',
];

/* Registration happens after load, so the entry bundle was
 * already fetched outside worker control: precaching only the
 * HTML left an offline reopen on the boot fallback. Parse the
 * built HTML for its hashed assets, then the entry script for
 * the lazy chunk names, and cache the lot at install. */
async function precacheBuildAssets(cache) {
  const response = await fetch('/index.html');
  if (!response.ok) return;
  const html = await response.text();
  const assets = [...html.matchAll(/(?:src|href)="(\.?\/assets\/[^"]+)"/g)]
    .map((match) => match[1].replace(/^\./, ''));
  await Promise.all(assets.map((asset) => cache.add(asset).catch(() => {})));
  const entry = assets.find((asset) => asset.endsWith('.js'));
  if (!entry) return;
  // Save-Data, 2G and 3G visitors keep the shell and entry bundle,
  // but lazy world/panel chunks cache on use instead of being
  // precached against the connection they asked to spare.
  const connection = self.navigator && self.navigator.connection;
  if (connection && (connection.saveData
    || connection.effectiveType === '2g'
    || connection.effectiveType === 'slow-2g'
    || connection.effectiveType === '3g')) return;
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
        await Promise.all(CORE.map((asset) => cache.add(asset).catch(() => {})));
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

/* The previous cache is retained for open tabs, but it must
 * never shadow current unhashed assets. Match the current
 * cache first; only hashed build assets may fall back to an
 * older cache, because their names are content-specific. */
async function matchCurrentFirst(request, allowOldCache) {
  const cache = await caches.open(CACHE);
  const current = await cache.match(request, { ignoreSearch: true });
  if (current || !allowOldCache) return current;
  return caches.match(request, { ignoreSearch: true });
}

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
    const network = fetch(request).then((response) => {
      // Never let an error page replace the offline shell.
      const appRoute = /^\/(bloom|cosmic|poster|autumn|ember|neon-rain|neon|ocean)?(\/|$)/.test(url.pathname)
        && (response.headers.get('content-type') || '').includes('text/html');
      if (response.ok && appRoute) {
        const copy = response.clone();
        caches.open(CACHE)
          .then((cache) => cache.put('/index.html', copy))
          .catch(() => {});
      }
      return response;
    });
    event.respondWith(
      Promise.race([
        network,
        new Promise((resolve) => setTimeout(() => resolve(null), 2800)),
      ]).then(async (response) => {
        // A host error page must not beat the cached shell:
        // that deploy-incident moment is what the worker is for.
        if (response && response.ok) return response;
        const cached = await matchCurrentFirst('/index.html', true);
        if (cached) return cached;
        return response || network;
      }).catch(() => matchCurrentFirst('/index.html', true)),
    );
    return;
  }

  if (!isCacheFirst(url)) return;
  event.respondWith(
    matchCurrentFirst(request, url.pathname.includes('/assets/')).then((cached) => {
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
