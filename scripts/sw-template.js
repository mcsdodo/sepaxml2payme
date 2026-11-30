// Service worker: the app works offline after the first visit.
// vite.config.ts fills in the two constants below at build time.

const SHELL = "__SHELL_CACHE__";
const FILES = __SHELL_FILES__;

const scope = new URL(self.registration.scope);

// Install: the whole app (HTML, bundle, CSS, icons). No automatic skipWaiting:
// an open page keeps the old worker and the files it was built with. The new
// version takes over on the next start, or when the page asks for it (the
// "Aktualizovať" button sends "skip-waiting").
// cache: "reload" skips the browser's HTTP cache: GitHub Pages sends max-age=600,
// and a new worker could otherwise store the previous index.html.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(new URL(f, scope).href, { cache: "reload" })))),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  return fetch(request);
}

// The page itself: the network first, so a new version shows as soon as it is
// deployed; the cached copy when offline or after 4 seconds of a bad signal.
async function page(request) {
  const cache = await caches.open(SHELL);
  const cached = () => cache.match(new URL("index.html", scope).href);
  try {
    const response = await Promise.race([
      fetch(request.url, { cache: "no-cache", credentials: "same-origin" }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
    ]);
    if (response.ok) return response;
    return (await cached()) ?? response;
  } catch (e) {
    const hit = await cached();
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(request.mode === "navigate" ? page(request) : cacheFirst(request));
});
