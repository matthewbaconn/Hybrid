// milesetapp.com move (Matthew, Nov 21, 2026): which address serves what, before and after the MILESET_DOMAIN switch.
// Pure, no network:  node tests/domains.mjs
import {siteRoute, hqHop, allowOrigin, returnFor, appHome, siteHome, isLive, SITE_HOSTS, ORIGINS, siteKind, robotsTag, sharedRoot, repoInternal} from "../api/domains.mjs";
import {readFileSync} from "node:fs";

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const OFF = {MILESET_DOMAIN: "off", APP_URL: "https://app.hybrdrunning.com/"}, ON = {MILESET_DOMAIN: "on", APP_URL: "https://app.hybrdrunning.com/"};
const r = (host, path, q, env, scheme) => siteRoute(host, path, q, env, scheme);

// plain http on the website (Dec 18: Google had http://milesetapp.com/ and https:// as two pages)
ok(r("milesetapp.com", "/hyrox-training-plan", "?src=x", OFF, "http:").redirect === "https://milesetapp.com/hyrox-training-plan?src=x", "http: the website moves plain http to https, path and query kept");
ok(r("milesetapp.com", "/", "", ON, "https:").serve === true && r("milesetapp.com", "/", "", ON).serve === true, "https: the website still serves itself");
ok(!r("app.milesetapp.com", "/", "", ON, "http:").redirect, "http: the app is left as it is");
ok(/siteRoute\(host, u\.pathname, u\.search, env, u\.protocol\)/.test(readFileSync(new URL("../api/worker.js", import.meta.url), "utf8")), "http: the site proxy passes the scheme");

// milesetapp.com/join (inbox task 124): the Instagram bio link goes to /get-the-app and keeps its src
for (const env of [OFF, ON]) {
  ok(r("milesetapp.com", "/join", "", env, "https:").redirect === "https://milesetapp.com/get-the-app?src=ig-bio", "join: no src gets ig-bio");
  ok(r("milesetapp.com", "/join/", "?src=", env, "https:").redirect === "https://milesetapp.com/get-the-app?src=ig-bio", "join: a blank src gets ig-bio, a trailing slash works");
  ok(r("milesetapp.com", "/join", "?src=ambassador-jane&utm_medium=bio", env, "https:").redirect === "https://milesetapp.com/get-the-app?src=ambassador-jane&utm_medium=bio", "join: src and every other query part are kept");
  ok(r("milesetapp.com", "/join", "", env, "https:").temporary === true, "join: a 302, not a cached 301");
}
ok(r("milesetapp.com", "/join", "?src=x", OFF, "http:").redirect === "https://milesetapp.com/join?src=x", "join: plain http still goes to https first, then /join");
ok(r("www.milesetapp.com", "/join", "", ON).redirect === "https://milesetapp.com/join" && r("app.milesetapp.com", "/join", "", ON).serve === true, "join: www hops to the site; the app address is untouched");
ok(r("milesetapp.com", "/joint", "", ON).serve === true && r("milesetapp.com", "/join-us", "", ON).serve === true && r("milesetapp.com", "/", "", ON).serve === true, "join: only /join itself");
// milesetapp.com/links (Dec 31): the old link page hands over to /get-the-app, keeping its tag
ok(r("milesetapp.com", "/links", "", ON, "https:").redirect === "https://milesetapp.com/get-the-app?src=links" && r("milesetapp.com", "/links/", "?src=tiktok&x=1", OFF, "https:").redirect === "https://milesetapp.com/get-the-app?src=tiktok&x=1", "links: goes to /get-the-app, src and the rest kept, no src gets links");
ok(r("milesetapp.com", "/links", "", ON).temporary === true && r("app.milesetapp.com", "/links", "", ON).serve === true && r("milesetapp.com", "/links-x", "", ON).serve === true, "links: a 302, only that page, only on the website");
ok(/go\.redirect\) return Response\.redirect\(go\.redirect, go\.temporary \? 302 : 301\)/.test(readFileSync(new URL("../api/worker.js", import.meta.url), "utf8")), "join: the site proxy sends it as a 302");

// addresses Google guessed from page scripts (Dec 22, Search Console: /10 and /mi) )
for (const env of [OFF, ON]) {
  ok(r("milesetapp.com", "/10", "", env, "https:").redirect === "https://milesetapp.com/" && !r("milesetapp.com", "/10", "", env, "https:").temporary, "guessed: /10 goes to the homepage for good");
  ok(["/mi)", "/mi%29", "/km)"].every(p => r("milesetapp.com", p, "", env, "https:").redirect === "https://milesetapp.com/race-pace-calculator"), "guessed: /mi) goes to the race pace calculator");
  ok(["/100", "/1", "/10k", "/mi", "/miles", "/5k-plan-for-beginners"].every(p => r("milesetapp.com", p, "", env, "https:").serve === true) && r("app.milesetapp.com", "/10", "", env).serve === true, "guessed: nothing else moves, and the app is left as it is");
}

// the switch
ok(!isLive(OFF) && !isLive({}) && isLive(ON) && isLive({MILESET_DOMAIN: "ON"}), "switch: off by default, on only when set");
ok(appHome(OFF) === "https://app.hybrdrunning.com/" && appHome(ON) === "https://app.milesetapp.com/", "app home follows the switch");
ok(siteHome(OFF) === "https://hybrdrunning.com/" && siteHome(ON) === "https://milesetapp.com/", "site home follows the switch");

// the privacy policy (Dec 6 audit: milesetapp.com/privacy.html 308'd to /privacy, which the website looked for in home/: 404)
ok(sharedRoot("/privacy.html") && sharedRoot("/privacy"), "privacy: /privacy.html and /privacy both come from the repo root, on every host");
ok(sharedRoot("/brand/ig/a.png") && sharedRoot("/icon-192.png") && sharedRoot("/apple-touch-icon.png"), "shared: brand images and icons still come from the root");
ok(!sharedRoot("/privacy-extra") && !sharedRoot("/home/privacy") && !sharedRoot("/terms") && !sharedRoot("/") && !sharedRoot(""), "shared: nothing else is taken from the root");
{
  const w = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
  const sm = readFileSync(new URL("../home/sitemap.xml", import.meta.url), "utf8");
  const pv = readFileSync(new URL("../privacy.html", import.meta.url), "utf8");
  ok(/const shared = sharedRoot\(u\.pathname\)/.test(w), "the site proxy uses sharedRoot (one rule, tested here)");
  ok(!sm.includes("milesetapp.com/privacy") && !sm.includes("milesetapp.com/terms<"), "the sitemap leaves out privacy and terms, which say noindex (Search Console flagged them Dec 13)");
  ok(pv.includes('<link rel="canonical" href="https://milesetapp.com/privacy">'), "the privacy page's canonical is /privacy");
}

// every address is ours
for (const h of ["milesetapp.com", "www.milesetapp.com", "app.milesetapp.com", "hybrdrunning.com", "www.hybrdrunning.com", "app.hybrdrunning.com", "hybridrunnin.com", "www.hybridrunnin.com", "app.hybridrunnin.com"])
  ok(SITE_HOSTS.has(h), "served by the Worker: " + h);
ok(!SITE_HOSTS.has("evil.com") && !SITE_HOSTS.has("milesetapp.com.evil.com"), "nobody else's host");

// before the switch: both domains serve, nothing moves
ok(r("milesetapp.com", "/fueling-calculator", "?src=ig", OFF).serve, "off: milesetapp.com serves the website");
ok(r("app.milesetapp.com", "/", "", OFF).serve && r("app.milesetapp.com", "/hq/", "", OFF).serve, "off: app.milesetapp.com serves the app and HQ");
ok(r("hybrdrunning.com", "/terms", "", OFF).serve && r("app.hybrdrunning.com", "/hq/", "", OFF).serve, "off: hybrdrunning.com unchanged (no redirect, no HQ hop)");
ok(r("www.milesetapp.com", "/links", "?a=1", OFF).redirect === "https://milesetapp.com/links?a=1", "www.milesetapp.com 301s to milesetapp.com (path + query kept)");
ok(r("www.hybrdrunning.com", "/x", "?q=2", OFF).redirect === "https://hybrdrunning.com/x?q=2", "off: www.hybrdrunning.com still goes to hybrdrunning.com");
ok(r("hybridrunnin.com", "/", "", OFF).redirect === "https://hybrdrunning.com/", "off: hybridrunnin.com still goes to hybrdrunning.com");

// after the switch
ok(r("hybrdrunning.com", "/race-pace-calculator", "?src=pace&x=1", ON).redirect === "https://milesetapp.com/race-pace-calculator?src=pace&x=1", "on: old site 301s with path + query");
ok(r("www.hybrdrunning.com", "/", "", ON).redirect === "https://milesetapp.com/" && r("hybridrunnin.com", "/a", "", ON).redirect === "https://milesetapp.com/a", "on: www and the oldest domain go straight to milesetapp.com (one hop)");
ok(r("hybrdrunning.com", "/google59f1fe97e32e6c3b.html", "", ON).serve, "on: the Search Console verification file still answers on the old site (no redirect)");
ok(r("hybrdrunning.com", "/google-search.html", "", ON).redirect, "on: only the real verification file pattern is exempt");
ok(r("app.hybrdrunning.com", "/", "", ON).serve && r("app.hybrdrunning.com", "/index.html", "?ref=abcd1234", ON).serve,
   "on: the old app address keeps serving the app (a server redirect would sign members out; the tab moves itself)");
ok(r("app.hybrdrunning.com", "/plan.js", "", ON).serve && r("app.hybrdrunning.com", "/sw.js", "", ON).serve, "on: old app scripts and service worker keep working (Home Screen icons)");
ok(r("app.hybrdrunning.com", "/hq/", "", ON).hop && r("app.hybrdrunning.com", "/hq/next/", "", ON).hop && r("app.hybrdrunning.com", "/hq", "", ON).hop, "on: HQ on the old address hops (and carries the key)");
ok(!r("app.hybrdrunning.com", "/hqx", "", ON).hop, "on: only /hq paths hop");
ok(r("app.hybrdrunning.com", "/vesper-hud/", "?v=3", ON).redirect === "https://app.milesetapp.com/vesper-hud/?v=3", "on: the HUD 301s (its data rides in the #part, which browsers keep)");
ok(r("app.milesetapp.com", "/hq/", "", ON).serve && r("milesetapp.com", "/", "", ON).serve, "on: the new addresses serve");

// the HQ hop page
const hop = hqHop();
ok(hop.includes('localStorage.getItem("hq-k")') && hop.includes('location.replace("https://app.milesetapp.com"+location.pathname+location.search'), "hop: reads this device's key and keeps path + query");
ok(/!\/\(\^\|&\)k=\/\.test\(h\)/.test(hop) && hop.includes('h="k="+k+(h?"&"+h:"")'), "hop: adds the key in front of the #part (so #open=... still works) and never twice");
ok(hop.includes("{40,}") && !/fetch\(|XMLHttpRequest|sendBeacon|<img|<link/.test(hop), "hop: only a valid key, and the page sends nothing anywhere");
ok(hop.includes('name="robots" content="noindex"'), "hop: never indexed");
// simulate the hop in a fake browser
const run = (hash, key) => { let to = null; const localStorage = {getItem: () => key}, location = {hash, pathname: "/hq/", search: "?x=1", replace: u => to = u};
  new Function("localStorage", "location", hop.match(/<script>([\s\S]*?)<\/script>/)[1])(localStorage, location); return to; };
const K = "A".repeat(43);
ok(run("", K) === "https://app.milesetapp.com/hq/?x=1#k=" + K, "hop: key carried in the #part (never sent to a server)");
ok(run("#open=approvals", K) === "https://app.milesetapp.com/hq/?x=1#k=" + K + "&open=approvals", "hop: Telegram 'Open in HQ' (#open=approvals) still opens the right drawer");
ok(run("#k=" + "B".repeat(43), K) === "https://app.milesetapp.com/hq/?x=1#k=" + "B".repeat(43), "hop: a key already in the link wins, not doubled");
ok(run("", null) === "https://app.milesetapp.com/hq/?x=1" && run("", "short") === "https://app.milesetapp.com/hq/?x=1", "hop: no key or a junk key: moves without one");
// HQ itself reads open= before the key handler rewrites the address, and accepts &open=
const hq = readFileSync(new URL("../hq/index.html", import.meta.url), "utf8"), hqNext = readFileSync(new URL("../hq/next/index.html", import.meta.url), "utf8");
ok(/location\.hash\.match\(\/k=\(\[A-Za-z0-9_-\]\{40,\}\)\/\)/.test(hq) && /location\.hash\.match\(\/k=\(\[A-Za-z0-9_-\]\{40,\}\)\/\)/.test(hqNext),
   "HQ pages take the key from #k=... wherever it sits in the #part");
// (#open= is read by the new HQ in #122 with /(?:^#|&)open=/, so "#k=...&open=approvals" from the hop works there too)

// search engines (Dec 1): only the old app address says noindex, and only after the switch; app.milesetapp.com stays listed
ok(robotsTag("app.hybrdrunning.com", ON) === "noindex", "on: the old app address tells search engines noindex");
for (const h of ["app.milesetapp.com", "milesetapp.com", "www.milesetapp.com"])
  ok(robotsTag(h, ON) === null && robotsTag(h, OFF) === null, "stays indexable: " + h);
ok(robotsTag("app.hybrdrunning.com", OFF) === null && robotsTag("app.hybrdrunning.com", {}) === null, "off: the old app address is still home, so it stays indexable");
ok(robotsTag("hybrdrunning.com", ON) === null && robotsTag("app.hybrdrunning.com.evil.com", ON) === null && robotsTag("APP.milesetapp.com", ON) === null, "noindex matches the old app host exactly, nothing else");
ok(r("app.hybrdrunning.com", "/", "?m=1", ON).serve, "on: the old app address still serves (no redirect: members stay signed in)");
const worker = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
const siteFn = worker.slice(worker.indexOf("async function site("), worker.indexOf("\n}", worker.indexOf("async function site(")));
ok(/const rt = robotsTag\(host, env\); if \(rt\) h\.set\("X-Robots-Tag", rt\);/.test(siteFn), "worker: every page and file served through site() carries the header the host calls for");
ok(!/Set-Cookie|cookie/i.test(siteFn.slice(siteFn.indexOf("robotsTag"), siteFn.indexOf("robotsTag") + 120)), "worker: the noindex line touches no cookie or session");
const robots = readFileSync(new URL("../robots.txt", import.meta.url), "utf8");
ok(!/^Disallow:\s*\/\s*$/m.test(robots), "robots.txt lets crawlers fetch the app address, so they can see the noindex");
const appHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
ok(appHtml.includes('<link rel="canonical" href="https://app.milesetapp.com/">') && !/<meta name="robots" content="[^"]*noindex/i.test(appHtml),
   "app page: canonical names app.milesetapp.com and the page itself carries no noindex (the new address stays listed)");

// CORS and sign-in returns
for (const o of ["https://app.milesetapp.com", "https://milesetapp.com", "https://www.milesetapp.com", "https://app.hybrdrunning.com", "https://hybrdrunning.com"])
  ok(allowOrigin(o, OFF) === o && ORIGINS.includes(o), "CORS allows " + o);
ok(allowOrigin("https://evil.com", OFF) === "https://app.hybrdrunning.com" && allowOrigin("https://evil.com", ON) === "https://app.milesetapp.com", "CORS: anyone else gets the canonical app origin, never their own");
ok(allowOrigin("https://app.milesetapp.com.evil.com", ON) === "https://app.milesetapp.com", "CORS: look-alike hosts refused");
ok(returnFor("https://app.milesetapp.com") === "https://app.milesetapp.com/" && returnFor("https://app.hybrdrunning.com") === "https://app.hybrdrunning.com/", "Strava/Garmin send people back to the app address they started from");
ok(returnFor("https://milesetapp.com") === null && returnFor("https://evil.com") === null, "sign-in returns only to an app address");
ok(siteKind("milesetapp.com") === "site" && siteKind("app.milesetapp.com") === "app" && siteKind("hybrdrunning.com") === "site" && siteKind("www.milesetapp.com") === null, "visit counter covers both domains");

// the app moves a browser tab only when the server says live, never a Home Screen icon, never mid password reset
const app = readFileSync(new URL("../index.html", import.meta.url), "utf8");
ok(/location\.hostname === "app\.hybrdrunning\.com" && !isStandalone && API/.test(app) && /j && j\.live \?/.test(app) && /!resetCode\) moveApp/.test(app),
   "app: an old-address tab moves only when /api/home says live, never from the Home Screen or mid reset");
// Dec 3 (login CSRF): the link carries a one-time code; the page never stores anything from the hash itself, and signs in only
// through moveFlow, which asks first unless this tab made the hop (tests/mail_link_login.mjs, tests/move_link.mjs)
ok(!/tokenStore\.set\(mv\[\d\]\)/.test(app) && /pendingMove = \{code: mv\[1\]/.test(app) && /\/api\/move\/peek/.test(app) && /\/api\/move\/finish/.test(app), "app: a carried code never signs anyone in by itself, the member is asked first");
ok(/\^#\(move=\|moved\|reset=\)/.test(app) && /\^#\?move=\|\^#\?moved/.test(app), "app: the carried #part can't smuggle another login or loop");

// Dec 14 security review: internal files (notes, reports, tools, store art, iPhone project, outbox) stay off the live domains and out of the deploy
{
  for (const p of ["/docs/security-report.md", "/DOCS/x", "/tools/a.mjs", "/ios/App/App/Info.plist", "/store-assets/a.png", "/HQ_CONTEXT.md", "/README.md",
    "/IOS-README.md", "/package.json", "/package-lock.json", "/capacitor.config.json", "/mail/outbox.json", "/api/worker.js", "/tests/x.mjs", "/CLAUDE.md",
    "/previews/b11-native-tabbar/README.md", "/previews/hq-redesign-b/shots/desktop-01-home.png",
    "/CLAUDE.local.md", "/.github/workflows/pages.yml", "/.claude/x", "/.wrangler/x"])
    ok(repoInternal(p), "internal: " + p + " is not served");
  for (const p of ["/", "/index.html", "/home/", "/brand/README.txt", "/brand/ig/a.png", "/privacy", "/vesper-hud/", "/hq/", "/sw.js", "/manifest.webmanifest",
    "/docs-guide", "/preview", "/readme", "/tools", "/home/docs/", "/c/abc", "/icon-192.png", "/robots.txt"])
    ok(!repoInternal(p), "public: " + p + " still served");
  const w = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
  ok(/if \(repoInternal\(u\.pathname\)\) return new Response\("Not found", \{status: 404\}\)/.test(w), "the site proxy 404s internal files");
}

// Dec 16 security review: the website deploy leaves out internal files (notes, tools, iPhone project)
{
  const y = readFileSync(new URL("../.github/workflows/pages.yml", import.meta.url), "utf8");
  for (const x of ["/docs", "/tools", "/ios", "/store-assets", "/HQ_CONTEXT.md", "/README.md", "/IOS-README.md", "/package.json", "/capacitor.config.json", "api", "tests", ".github"])
    ok(y.includes("--exclude " + x + " ") || y.includes("--exclude " + x + "\n"), "deploy leaves out " + x);
}

console.log(failed ? failed + " failed" : "all domain checks pass");
process.exit(failed ? 1 : 0);
