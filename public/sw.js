// Only serve known public app assets from this origin's versioned offline cache.
const cacheName = "wrong-turn-shell-BUILD_ID";
const staticUrls = new Set(PRECACHE_FILES);
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(["/", ...staticUrls]))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("wrong-turn-shell-") && key !== cacheName,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (
    request.mode === "navigate" &&
    ["/", "/index.html", "/capture", "/capture/", "/capture/index.html"].includes(url.pathname)
  ) {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(cacheName);
        return (
          (await cache.match("/", { ignoreVary: true })) || Response.error()
        );
      }),
    );
  } else if (staticUrls.has(url.pathname) && url.pathname.endsWith(".mp4") && request.headers.has("range")) {
    event.respondWith((async () => {
      const file = await (await caches.open(cacheName)).match(url.pathname, {ignoreVary:true});
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
      if (!file || !range) return fetch(request);
      const blob = await file.blob(), start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), blob.size-1) : blob.size-1;
      if (start > end || start >= blob.size) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+blob.size}});
      return new Response(blob.slice(start,end+1),{status:206,headers:{"Content-Type":"video/mp4","Accept-Ranges":"bytes","Content-Length":String(end-start+1),"Content-Range":"bytes "+start+"-"+end+"/"+blob.size}});
    })());
  } else if (staticUrls.has(url.pathname) && !url.search) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(cacheName);
        // Bundlers/CDNs may vary on Origin. Precaching and ES-module requests
        // use different fetch modes for the same immutable, public resource.
        return (
          (await cache.match(url.pathname, { ignoreVary: true })) ||
          fetch(request)
        );
      })(),
    );
  }
});
