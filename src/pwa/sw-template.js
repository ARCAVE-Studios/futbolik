/* FutbolIQ service worker. vite.config.ts (pwaPlugin) generates dist/sw.js from this file,
   filling in the build id and the precache file list below. */
const BUILD_ID = __BUILD_ID__;
const PRECACHE = __PRECACHE__;
const SHELL_CACHE = 'futboliq-shell-' + BUILD_ID;
// Build assets have hashed names, so one shared cache is safe: unchanged files (like the big
// player pool) survive an app update and are not downloaded again.
const ASSET_CACHE = 'futboliq-assets';
const FONT_CACHE = 'futboliq-fonts-v1';
const KEEP = [SHELL_CACHE, ASSET_CACHE, FONT_CACHE];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.add(new Request('/', { cache: 'reload' }));
    const assets = await caches.open(ASSET_CACHE);
    const missing = [];
    // Hashed /assets/ files never change, so only fetch the new ones; refresh the rest (manifest, icons).
    for (const url of PRECACHE) if (!url.startsWith('/assets/') || !(await assets.match(url, { ignoreVary: true }))) missing.push(url);
    await assets.addAll(missing);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (!KEEP.includes(key)) await caches.delete(key);
    // Drop build files that the current build no longer uses.
    const assets = await caches.open(ASSET_CACHE);
    for (const req of await assets.keys()) {
      const path = new URL(req.url).pathname;
      if (path.startsWith('/assets/') && !PRECACHE.includes(path)) await assets.delete(req);
    }
    await self.clients.claim();
  })());
});

// Network first for pages: updates arrive as soon as the user is online.
async function networkFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put('/', res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match('/', { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}

// Cache first for static files (hashed build assets, icons, fonts).
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  // ignoreVary: module/CSS requests carry an Origin header the precache requests did not.
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  } else if (url.origin === self.location.origin) {
    if (url.pathname === '/sw.js') return;
    event.respondWith(cacheFirst(request, ASSET_CACHE));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, FONT_CACHE));
  }
});
