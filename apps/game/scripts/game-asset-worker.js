// The generated revisions table contains only the build's known static assets.
const gameCacheName = "scammaze-story-assets-v1";
const scope = new URL(self.registration.scope);
const cacheKey = (url, revision) => {
  const key = new URL(url);
  key.searchParams.set("__scm_revision", revision);
  return key.href;
};

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(gameCacheName);
      const current = new Set(Object.entries(revisions).map(([file, revision]) => cacheKey(new URL(file, scope), revision)));
      const stored = await cache.keys();
      await Promise.all(stored.filter((key) => !current.has(key.url)).map((key) => cache.delete(key)));
    } catch { /* Storage unavailable: gameplay still uses normal network requests. */ }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("Range") || req.cache === "no-store") return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || url.search || !url.pathname.startsWith(scope.pathname)) return;
  const asset = url.pathname.slice(scope.pathname.length);
  if (!Object.hasOwn(revisions, asset)) return;
  event.respondWith((async () => {
    let cache;
    const key = cacheKey(url, revisions[asset]);
    try {
      cache = await caches.open(gameCacheName);
      const stored = await cache.match(key);
      if (stored) return stored;
    } catch { return fetch(req); }
    // Do not refill a new revision with a stale HTTP-cache response to the unversioned URL.
    const response = await fetch(req, { cache: "reload" });
    if (response.status === 200 && !response.redirected && !/text\/html/i.test(response.headers.get("Content-Type") || "")) {
      const write = cache.put(key, response.clone()).catch(() => undefined);
      event.waitUntil(write);
    }
    return response;
  })());
});
