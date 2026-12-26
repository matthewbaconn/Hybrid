// Offline support (keeps the app shell so it opens instantly) and push notifications.
const CACHE = "hybrid-v438";
const FILES = ["./", "./index.html", "./units.js", "./plan.js", "./vendor/leaflet.js", "./vendor/leaflet.css", "./manifest.webmanifest", "./splash/launch-1179x2556.png", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./brand/mileset-mark-192.png", "./brand/strava-connect.svg", "./brand/compatible-strava-white.svg", "./brand/compatible-strava-orange.svg", "./brand/garmin-tag-on-black.png", "./brand/garmin-connect-tile.png", "./brand/whoop-wordmark-white.svg", "./brand/whoop-puck-white.svg", "./brand/oura-logomark-white.png", "./brand/oura-white.svg", "./brand/wahoo-black.png", "./brand/wahoo-white-on-black.jpg", "./brand/whoop-puck-black.svg", "./brand/works-with-apple-health.svg", "./share.js", "./share_looks.js", "./vendor/share/look-thin.woff2", "./vendor/share/look-bold.woff2", "./vendor/share/look-side.woff2", "./vendor/share/look-body.woff2", "./vendor/share/archivo-num.woff2", "./vendor/share/archivo-mid.woff2", "./vendor/share/archivo-text.woff2", "./brand/apple-health-icon.png", "./brand/garmin-connect-tile-480.png", "./brand/compatible-strava-stack-white.svg"];
// Every file listed must exist: one missing file fails cache.addAll and the whole install.
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  // always ask the server for the newest copy (cheap: unchanged files come back as "not modified"); offline falls back to the saved copy
  const fresh = (e.request.mode === "navigate" ? fetch(e.request.url, {cache: "no-cache", credentials: "same-origin"}) : fetch(e.request, {cache: "no-cache"}))
    .then(r => { if (r && r.ok){ const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); } return r; });
  const saved = () => caches.match(e.request).then(r => r || (e.request.mode === "navigate" ? caches.match("./index.html") : undefined));
  // Opening the app (Nov 18: a white screen before it opens on a slow connection): the newest copy if the server
  // answers within 1.5 s, otherwise the saved copy right away. The download keeps going and is saved for next time.
  if (e.request.mode === "navigate" || /\/(plan\.js)?(\?.*)?$/.test(new URL(e.request.url).pathname)){
    e.respondWith(new Promise(resolve => {
      let done = false; const use = r => { if (!done && r){ done = true; resolve(r); } };
      const t = setTimeout(() => saved().then(use), 1500);
      fresh.then(r => { clearTimeout(t); use(r); }).catch(() => { clearTimeout(t); saved().then(r => use(r || Response.error())); });
    }));
    return;
  }
  e.respondWith(fresh.catch(() => saved().then(r => r || Response.error())));
});
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch(err){ d = {title: "Mileset", body: e.data ? e.data.text() : ""}; }
  // A finished workout's notification (tag "run-<activity id>") opens that workout's recap (Nov 29). A link the server
  // sets itself still wins; older app versions without the recap screen just land on Today, as before.
  const tag = String(d.tag || ""), url = /^run-./.test(tag) && (!d.url || d.url === "./#today") ? "./#recap=" + encodeURIComponent(tag.slice(4)) : d.url || "./#today";
  e.waitUntil(self.registration.showNotification(d.title || "Mileset", {body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: d.collapse || d.tag || undefined, data: {url}}));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./#today", self.location.href).href;
  // a page outside the app (Matthew's weekly email preview, Dec 11) opens on its own and leaves the app as it is: the open
  // app can't show it, and on iOS it would only be told a link with no screen in it and do nothing. HQ is such a page too
  // (Dec 25: Matthew's alert for a new email leads there), though it lives on the app's own address
  if (new URL(url).origin !== self.location.origin || new URL(url).pathname.startsWith("/hq/")){ e.waitUntil(self.clients.openWindow(url)); return; }
  e.waitUntil(self.clients.matchAll({type: "window", includeUncontrolled: true}).then(list => {
    // the open app moves to the link; where the phone can't do that (iOS), the app is told the link and opens it itself
    for (const c of list){ if ("focus" in c){ const tell = () => c.postMessage({hy: "open", url}); if (c.navigate) c.navigate(url).then(w => { if (!w) tell(); }, tell); else tell(); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
