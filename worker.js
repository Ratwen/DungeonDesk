self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) =>
        c.addAll(files.map((f) => new Request(f, { cache: "reload" }))),
      ),
  );
self.onmessage = (e) => {
  if (e.data === "activate") e.waitUntil(self.skipWaiting());
};
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("dd-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
self.onfetch = (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  const path = e.request.mode === "navigate" ? "/index.html" : u.pathname;
  if (files.includes(path))
    e.respondWith(
      caches
        .open(version)
        .then((c) => c.match(path))
        .then((r) => r || fetch(e.request)),
    );
};
