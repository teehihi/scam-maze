// The generated revisions table contains only the build's known static assets.
const gameCacheName = "scammaze-story-assets-v1";
const scope = new URL(self.registration.scope);
const pendingWrites = new Map();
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
    // During the first visit the prefetcher and a real loader can request the same file together.
    // Let one stream seed Cache Storage; followers read it after the write, without sharing an
    // unbounded tee buffer between gameplay consumers or caching a failed/aborted response.
    while (pendingWrites.has(key)) {
      await pendingWrites.get(key);
      if (req.signal.aborted) throw req.signal.reason;
      try {
        const stored = await cache.match(key);
        if (stored) return stored;
      } catch { return fetch(req); }
    }
    let finish;
    const complete = new Promise(resolve => { finish = resolve; });
    pendingWrites.set(key, complete);
    event.waitUntil(complete);
    const release = () => {
      pendingWrites.delete(key);
      finish();
    };
    try {
      // Do not refill a new revision with a stale HTTP-cache response to an unversioned URL.
      const response = await fetch(req, { cache: "reload" });
      if (response.status === 200 && !response.redirected && !/text\/html/i.test(response.headers.get("Content-Type") || "")) {
        void cache.put(key, response.clone()).catch(() => undefined).finally(release);
      } else release();
      return response;
    } catch (error) {
      release();
      throw error;
    }
  })());
});
