// Lumen service worker: lets the app start instantly and even offline, while always preferring fresh code.
// Spotify, lyrics and translation requests are never touched: they must always go to the network.

const VERSION = 'v2';
const SHELL_CACHE = `lumen-shell-${VERSION}`;
const FONT_CACHE = `lumen-fonts-${VERSION}`;

const SHELL = [
  '/',
  '/css/style.css',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/js/app.js',
  '/js/audio.js',
  '/js/background.js',
  '/js/clock.js',
  '/js/demo.js',
  '/js/emoji.js',
  '/js/library.js',
  '/js/looks.js',
  '/js/lrclib.js',
  '/js/lyrics.js',
  '/js/mediasession.js',
  '/js/palette.js',
  '/js/pwa.js',
  '/js/spotify.js',
  '/js/translate.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      // one missing file must not stop the rest being saved
      Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' }))))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== SHELL_CACHE && key !== FONT_CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })()
  );
});

// Network first (so a new version shows up straight away), the saved copy if the network is slow or gone.
async function networkFirst(request, cacheKey, timeoutMs = 4000) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    if (res && res.ok && res.type === 'basic') cache.put(cacheKey, res.clone());
    return res;
  } catch (err) {
    const saved = await cache.match(cacheKey, { ignoreSearch: false });
    if (saved) return saved;
    throw err;
  }
}

// Fonts barely change: use the saved copy, refresh it quietly in the background.
async function staleWhileRevalidate(request) {
  const cache = await caches.open(FONT_CACHE);
  const saved = await cache.match(request);
  const fresh = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
      return res;
    })
    .catch(() => saved);
  return saved || fresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === location.origin) {
    if (url.pathname.startsWith('/api/')) return; // optional local server endpoints
    if (request.mode === 'navigate') {
      // Every page load is the same app shell. Never store the login redirect (?code=...) under its own address.
      event.respondWith(networkFirst(request, '/'));
      return;
    }
    event.respondWith(networkFirst(request, request.url));
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request));
  }
  // anything else (Spotify, LRCLIB, translation, album art) goes straight to the network
});
