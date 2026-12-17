/* Kitwise service worker
   FOR: opening Kitwise with no connection.
   Network-first for the app's own files: online you always get the newest version,
   offline it loads the saved copy. Only Kitwise's own files and its fonts are cached.
   Weather alerts, place search, Amazon and analytics always go straight to the network;
   the app saves the last alerts itself and labels them with the time they were checked. */

const CACHE = "kitwise-v9"; // bump this (kitwise-v10, ...) every deploy, along with ?v= in index.html

const CORE = [
  "./",
  "./index.html",
  "./style.css?v=9",
  "./app.js?v=9",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
];

const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const mine = url.origin === self.location.origin;
  if (!mine && !FONT_HOSTS.includes(url.hostname)) return; // let the browser handle it

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && (res.ok || res.type === "opaque")) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((hit) => {
          if (hit) return hit;
          if (req.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        })
      )
  );
});
