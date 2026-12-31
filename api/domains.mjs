// Domains (Matthew, Nov 21, 2026: "I just registered my permanent brand domain: milesetapp.com").
// Pure, no network: which address serves what, where old addresses go, which origins may call the API.
// Tested by tests/domains.mjs.
//
// Two phases, one switch (the Worker var MILESET_DOMAIN):
//   off (default): milesetapp.com, www.milesetapp.com and app.milesetapp.com serve exactly what the hybrdrunning.com
//                  addresses serve. Nothing moves, so nothing can break while DNS and Resend are still being verified.
//   on:            milesetapp.com is home. The old website 301s there (path and query kept; browsers carry the #part
//                  across a redirect by themselves). The old app address keeps serving the app: a login and the HQ key
//                  are saved per address, so a server redirect would sign everyone out. Instead a browser tab moves
//                  itself and carries the login (index.html, #move=), HQ hops with its key (hqHop below), and a
//                  Home Screen icon stays where it is (its login, reminders and icon live at that address).

export const NEW = {site: "milesetapp.com", www: "www.milesetapp.com", app: "app.milesetapp.com"};
export const OLD = {site: "hybrdrunning.com", www: "www.hybrdrunning.com", app: "app.hybrdrunning.com"};
const OLDEST = {site: "hybridrunnin.com", www: "www.hybridrunnin.com", app: "app.hybridrunnin.com"};

export const SITE_HOSTS = new Set([...Object.values(NEW), ...Object.values(OLD), ...Object.values(OLDEST)]);
export const ORIGINS = ["https://" + NEW.app, "https://" + NEW.site, "https://" + NEW.www, "https://" + OLD.app, "https://" + OLD.site,
  "https://" + OLDEST.app, "https://matthewbaconn.github.io", "http://localhost:8000", "http://127.0.0.1:8000"];
const APP_ORIGINS = new Set(["https://" + NEW.app, "https://" + OLD.app, "https://" + OLDEST.app]);

export const isLive = env => !!env && String(env.MILESET_DOMAIN || "").toLowerCase() === "on";
/** The app's canonical address (links in emails, password resets, sign-in returns). */
export const appHome = env => isLive(env) ? "https://" + NEW.app + "/" : ((env && env.APP_URL) || "https://" + OLD.app + "/");
export const siteHome = env => "https://" + (isLive(env) ? NEW.site : OLD.site) + "/";

/** The two addresses Apple and Stripe send payment messages to. App Store Connect and Stripe were given them on the app's address, which
 * only served pages and answered 405, so no message ever arrived (Dec 31, 2026). A POST to exactly these two is handled by the API,
 * which checks the store's signature as always; everything else on the app's address stays as it was. tests/store_hooks.mjs */
const STORE_HOOKS = new Set(["/api/billing/apple/notifications", "/api/billing/stripe/webhook"]);
export const isStoreHook = (host, method, pathname) => host === NEW.app && method === "POST" && STORE_HOOKS.has(pathname);

/** CORS: the caller's origin if it's one of ours, else the canonical app origin. */
export function allowOrigin(origin, env){ return ORIGINS.includes(origin) ? origin : appHome(env).replace(/\/$/, ""); }
/** Where a Strava/Garmin sign-in sends the person back: the app address they started from. */
export function returnFor(origin){
  if (APP_ORIGINS.has(origin)) return origin + "/";
  return origin === "https://matthewbaconn.github.io" ? origin + "/Hybrid/" : null;
}

/** Search Console proves ownership of the old site with this file; it must keep answering there (never redirected). */
const VERIFY_FILE = /^\/google[0-9a-f]{8,}\.html$/;

/**
 * What a request to one of our website/app hosts should get.
 *   {redirect: url}  301 to url
 *   {hop: true}      HQ on the old app address after the switch: a tiny page that carries the HQ key across
 *   {serve: true}    serve the page from GitHub Pages as before
 */
export function siteRoute(host, pathname, search, env, scheme){
  const live = isLive(env), path = pathname || "/", q = search || "";
  const home = "https://" + (live ? NEW.site : OLD.site);
  // Dec 18 (Search Console listed http://milesetapp.com/ next to https://): the website answers plain http with a 301
  // to https, so Google keeps one address per page. The app and the API are left as they are.
  if (scheme === "http:" && host === NEW.site) return {redirect: "https://" + NEW.site + path + q};
  if (host === NEW.www) return {redirect: "https://" + NEW.site + path + q};
  if (host === OLD.www || host === OLDEST.site || host === OLDEST.www) return {redirect: home + path + q};
  if (host === OLD.site && live && !VERIFY_FILE.test(path)) return {redirect: home + path + q};
  // milesetapp.com/join (Dec 20, inbox task 124): the short link for the Instagram bio. It goes to /get-the-app, keeps every
  // query part the link came with (?src= included) and tags a link with no src as ig-bio. A 302, so it can be changed later.
  if (host === NEW.site && /^\/join\/?$/i.test(path)){
    const sp = new URLSearchParams(q);
    if (!(sp.get("src") || "").trim()) sp.set("src", "ig-bio");
    return {redirect: "https://" + NEW.site + "/get-the-app?" + sp.toString(), temporary: true};
  }
  // milesetapp.com/links (Dec 31): the old link page (old offer, no App Store) hands over to /get-the-app the same way.
  if (host === NEW.site && /^\/links\/?$/i.test(path)){
    const sp = new URLSearchParams(q);
    if (!(sp.get("src") || "").trim()) sp.set("src", "links");
    return {redirect: "https://" + NEW.site + "/get-the-app?" + sp.toString(), temporary: true};
  }
  // Dec 22 (Matthew: fix "broken addresses"): Google lists milesetapp.com/10 and milesetapp.com/mi), which were never pages. It
  // guessed them from bits of page scripts ("/10", "/mi)"). They go to the page a person most likely wanted, not to a 404.
  if (host === NEW.site && /^\/10\/?$/.test(path)) return {redirect: "https://" + NEW.site + "/"};
  if (host === NEW.site && /^\/(mi|km)(\)|%29)\/?$/i.test(path)) return {redirect: "https://" + NEW.site + "/race-pace-calculator"};
  if (host === OLD.app && live){
    if (/^\/hq(\/|$)/.test(path)) return {hop: true};
    if (/^\/vesper-hud(\/|$)/.test(path)) return {redirect: "https://" + NEW.app + path + q};   // its data rides in the #part, which the browser keeps
  }
  return {serve: true};
}

/** The page that moves HQ (and the Stark kiosk) from the old app address, carrying this device's key in the #part. */
export function hqHop(){
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Mileset HQ</title></head>' +
    '<body style="background:#07080B;color:#9aa3ad;font:15px -apple-system,Segoe UI,Roboto,sans-serif;padding:24px">' +
    '<script>(function(){var h=location.hash.replace(/^#/,""),k=null;try{k=localStorage.getItem("hq-k")}catch(e){}' +
    'if(k&&/^[A-Za-z0-9_-]{40,}$/.test(k)&&!/(^|&)k=/.test(h))h="k="+k+(h?"&"+h:"");' +
    'location.replace("https://' + NEW.app + '"+location.pathname+location.search+(h?"#"+h:""));})();</script>' +
    '<noscript>HQ moved to <a style="color:#5eead4" href="https://' + NEW.app + '/hq/">' + NEW.app + '/hq/</a>.</noscript>' +
    '</body></html>';
}

/**
 * Search engines (Matthew, Dec 1, 2026: Google still listed app.hybrdrunning.com as the app's address, over app.milesetapp.com).
 * After the switch the old app address keeps serving members (Home Screen icons and their saved logins live there), so it
 * can't redirect. Instead every response from it carries "X-Robots-Tag: noindex": Google drops it from results and lists
 * app.milesetapp.com, which the app's own <link rel="canonical"> already names. A response header only: sign-in, cookies,
 * sessions and the page itself are unchanged. robots.txt must keep letting crawlers fetch it, or they never see the header.
 * Returns the header value, or null for every other host (and for the old address before the switch, when it is still home).
 */
export function robotsTag(host, env){ return host === OLD.app && isLive(env) ? "noindex" : null; }

// Files every host serves from the repo root, not from home/: brand images, icons and the privacy policy.
// Dec 6, 2026 audit: milesetapp.com/privacy.html 404'd. Pages answers /privacy.html with a 308 to /privacy, and /privacy
// wasn't on this list, so the website looked for /home/privacy, which doesn't exist. Both spellings now come from the root.
/** Repo files that are not part of the app or website (notes, reports, build tools, store art, the iPhone project, the
 * outbox). Dec 14 security review: these were being published; the live domains answer 404 and the deploy leaves them out. */
export const INTERNAL_PATHS = /^\/(\.claude|\.github|\.wrangler|CLAUDE(\.local)?\.md|HQ_CONTEXT\.md|(IOS-)?README\.md|package(-lock)?\.json|capacitor\.config\.json|api\/|tests\/|mail\/|docs\/|previews\/|tools\/|ios\/|store-assets\/)/i;
export function repoInternal(pathname){ return INTERNAL_PATHS.test(String(pathname || "")); }

export function sharedRoot(pathname){ return /^\/(brand\/|privacy(\.html)?$|icon-|apple-touch-icon)/.test(String(pathname || "")); }

/** Visit counter path for a host ("app:/" for the app's front door, the page path for the website), or null. */
export function siteKind(host){
  if (host === NEW.site || host === OLD.site) return "site";
  if (host === NEW.app || host === OLD.app) return "app";
  return null;
}
