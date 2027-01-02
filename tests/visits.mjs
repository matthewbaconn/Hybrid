// Visitor-kind diagnostic (Nov 17, 2026): realistic user agents land in the right broad label, only a fixed label can
// ever come out (never the user agent, an email or anything typed), and nothing but day/path/kind/count is stored.
// Runs in PR checks from tests/webhooks.mjs (pr-checks.yml is a protected file).   node tests/visits.mjs
import {readFileSync, readdirSync, existsSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const API = join(dirname(fileURLToPath(import.meta.url)), "..", "api");
const {visitKind, KIND_LABELS, SITE_PAGES, isSitePage, isCloud, isRealKind, REAL_KINDS, isAutomation, seenToday, seenCookie, visitSource, VISIT_SOURCES, AUTOMATION_HEADER} = await import(join(API, "visits.mjs"));
const {siteKind} = await import(join(API, "domains.mjs"));
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "visit kinds: " + m); if (!c) failed++; };
const cases = [
  ["mobile", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"],
  ["mobile", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"],
  ["in-app", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; en_US)"],
  ["in-app", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.40.108;FBBV/123]"],
  ["desktop", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"],
  ["desktop", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"],
  ["agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/0.14.10 Chrome/130.0.6723.137 Electron/33.2.0 Safari/537.36"],
  ["agent", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot"],
  ["agent", "Claude-User (claude-code/1.0; +https://support.anthropic.com/)"],
  ["bot", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
  ["bot", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"],
  ["bot", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0"],
  ["tool", "curl/8.5.0"], ["tool", "python-httpx/0.27.0"], ["tool", "node"], ["tool", "Wget/1.21.4"],
  ["test", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 Playwright MilesetTest"],
  ["test", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/141.0.7390.37 Safari/537.36"],
  ["none", ""], ["other", "Mozilla/5.0"]];
for (const [want, ua] of cases) ok(visitKind(ua) === want, want + " <- " + (ua.slice(0, 70) || "(empty)") + " (got " + visitKind(ua) + ")");
ok(visitKind(cases[0][1], "", true) === "own" && visitKind(cases[0][1], "prefetch", true) === "own" && visitKind("", "", true) === "own", "the team's own browsers (ms_own cookie) get the label own, whatever else they send");
ok(visitKind(cases[0][1], "prefetch") === "prefetch" && visitKind(cases[0][1], "prerender") === "prefetch", "browser prefetches are their own label");
// privacy: only a fixed label ever comes out, whatever the input
const hostile = ["jane.doe@gmail.com", "Jane Doe 555-0100", "<script>alert(1)</script>", "x".repeat(5000), "'; DROP TABLE users; --", "\u0000‮", "Mozilla/5.0 (iPhone) token=sk-ant-AAAA"];
const outs = [...cases.map(c => visitKind(c[1])), ...hostile.map(h => visitKind(h)), ...hostile.map(h => visitKind(cases[0][1], h))];
ok(outs.every(o => KIND_LABELS.includes(o)) && KIND_LABELS.length === 13, "only one of " + KIND_LABELS.length + " fixed labels can come out (" + KIND_LABELS.join(", ") + ")");
// storage: the table holds day, path, kind and a count, nothing else; the worker binds only those
const mig = readFileSync(join(API, "migrations", "0025_page_view_kinds.sql"), "utf8");
const cols = [...mig.matchAll(/^\s+(\w+)\s+(TEXT|INTEGER)/gm)].map(m => m[1]);
ok(cols.join() === "day,path,kind,n", "page_view_kinds has only day, path, kind, n (" + cols.join() + ")");
const W = readFileSync(join(API, "worker.js"), "utf8");
const ins = W.match(/INSERT INTO page_view_kinds[^"]*"\)\s*\.bind\(([^)]*)\)/);
ok(ins && ins[1].replace(/\s/g, "") === "day,p,kind" && /const kind = visitKind\(ua, purpose, own, \{asn: cf\.asn, org: cf\.asOrganization, page, auto: isAutomation\(req\.headers\)\}\)/.test(W), "the worker stores only day, page and the label (" + (ins ? ins[1] : "not found") + ")");
ok((W.match(/page_view_kinds/g) || []).length === 2 && !/CF-Connecting-IP|cf-connecting-ip/.test(W.slice(W.indexOf("function countView"), W.indexOf("async function stravaToken"))), "no other use of the table, and no IP read in the visit counter");
const CV = W.slice(W.indexOf("function countView"), W.indexOf("async function stravaToken"));
ok(/if \(own \|\| !ua/.test(CV) && /const own = isOwn\(req\)/.test(CV), "own browsers are never counted as visits (page_views skipped)");
ok(/OWN_COOKIE \+ "=" \+ \(off \? "1; Max-Age/.test(W) && /HttpOnly; SameSite=Lax/.test(W), "the own-browser cookie holds only the fixed value 1, HttpOnly");
ok(/cnt === "off" \|\| cnt === "on"\) return ownSwitch/.test(W), "?count=off / ?count=on switch a browser's own-visit cookie");
// open redirect guard (gate review Nov 29): run ownSwitch itself on hostile paths; Location must stay a single-slash path on our host
const OS = W.slice(W.indexOf("function ownSwitch"), W.indexOf("\n}\n", W.indexOf("function ownSwitch")) + 2);
const ownSwitchFn = new Function("OWN_COOKIE", OS + "\nreturn ownSwitch;")("ms_own");
for (const bad of ["https://milesetapp.com//evil.example/x?count=off", "https://milesetapp.com/%2F%2Fevil.example?count=off", "https://milesetapp.com/\\evil.example/x?count=off", "https://milesetapp.com///evil.example?count=on"]) {
  const loc = ownSwitchFn("milesetapp.com", new URL(bad), true).headers.get("Location");
  const res = new URL(loc, "https://milesetapp.com/");
  ok(res.host === "milesetapp.com" && /^\/(?![\/\\])/.test(loc), "?count= redirect stays on our site for " + bad + " (Location " + loc + ")");
}
{ const loc = ownSwitchFn("milesetapp.com", new URL("https://milesetapp.com/fueling-calculator?count=off&src=ig#top"), true).headers.get("Location");
  ok(loc === "/fueling-calculator?src=ig#top", "?count=off keeps the page, its other tags and the anchor (" + loc + ")"); }
ok(/DELETE FROM page_view_kinds WHERE day < \?/.test(W), "diagnostic rows are pruned after 30 days");

// ---- Dec 1: real people only (Matthew: "make sure you're not tracking my visits or bot visits") ----
const iphone = cases[0][1], mac = cases[4][1];
// our own scripts and servers are tagged at the source and never look like a person
for (const ua of ["MilesetVesper/1.0 (+https://milesetapp.com)", "mileset-signals", "HeyVesper/1", "vesper-web", "Vesper-HeyVesper/1.0 (Mileset)", iphone + " MilesetTest"])
  ok(visitKind(ua) === "test", "our own automation is labelled test: " + ua);
// cloud networks: a browser on AWS, Google Cloud, Azure (GitHub's machines), DigitalOcean is not a person
for (const [asn, org] of [[16509, "Amazon.com, Inc."], [15169, "Google LLC"], [8075, "Microsoft Corporation"], [14061, "DigitalOcean, LLC"], [24940, "Hetzner Online GmbH"], [99999, "Some Hosting Ltd"]])
  ok(visitKind(mac, "", false, {asn, org, page: true}) === "cloud" && visitKind(iphone, "", false, {asn, org, page: true}) === "cloud", "a browser on a cloud network is labelled cloud (" + org + ")");
// iCloud Private Relay (Cloudflare, Akamai 36183, Fastly) and home / phone networks still count as people
for (const [asn, org] of [[13335, "Cloudflare, Inc."], [36183, "Akamai Technologies, Inc."], [54113, "Fastly, Inc."], [7922, "Comcast Cable Communications, LLC"], [21928, "T-Mobile USA, Inc."], [7018, "AT&T Services, Inc."], [undefined, undefined]])
  ok(visitKind(iphone, "", false, {asn, org, page: true}) === "mobile", "a phone on " + (org || "an unknown network") + " still counts as a person");
ok(!isCloud(13335, "Cloudflare, Inc.") && !isCloud(36183, "Akamai Technologies, Inc.") && isCloud(63949, "Akamai Connected Cloud"), "Private Relay networks are not cloud; Linode (Akamai Connected Cloud) is");
// pages the site doesn't have are scanners, whatever browser they claim
for (const p of ["/wp-json", "/phpinfo", "/login", "/secure", "/en", "/home", "/wp-includes"]) ok(!isSitePage(p), p + " is not a site page");
ok(visitKind(mac, "", false, {page: false}) === "scan" && visitKind(iphone, "", false, {asn: 7922, page: false}) === "scan", "a browser loading a page the site doesn't have is labelled scan");
ok(visitKind(mac, "", true, {asn: 16509, page: false}) === "own", "own beats every other label");
ok(REAL_KINDS.join() === "in-app,mobile,desktop" && ["other", "cloud", "scan", "own", "test", "agent", "bot", "tool", "none", "prefetch"].every(k => !isRealKind(k)), "only phone, computer and in-app browsers are real visits");
// every page in home/ is a site page (404.html is the not-found page, so not one), and every listed page has its file (a new SEO page can't be silently uncounted)
const HOME = join(API, "..", "home");
const files = readdirSync(HOME).filter(f => f.endsWith(".html") && !/^google[0-9a-f]+\.html$/.test(f) && f !== "404.html").map(f => f === "index.html" ? "/" : "/" + f.replace(/\.html$/, ""));
ok(files.every(p => isSitePage(p)), "every page in home/ is counted (" + files.filter(p => !isSitePage(p)).join(", ") + ")");
const missing = [...SITE_PAGES].filter(p => p !== "app:/" && p !== "/privacy" && p !== "/app-store" && !files.includes(p));
ok(!missing.length && existsSync(join(API, "..", "privacy.html")), "every listed page has its file (" + missing.join(", ") + ")");
ok(isSitePage("/founding/vero-run-club") && !isSitePage("/founding/") && !isSitePage("/founding/a/b"), "partner pages (/founding/<slug>) count");
// run the worker's own countView on fake requests and see which counters it writes
const fnSrc = name => { const i = W.indexOf("function " + name); return W.slice(i, W.indexOf("\n}\n", i) + 2); };
const BOT = W.match(/const BOT_UA = (\/.*\/i);/)[1];
const makeCV = new Function("siteKind", "visitKind", "isSitePage", "isRealKind", "isAutomation", "seenToday", "seenCookie", "visitSource",
  "const OWN_COOKIE = 'ms_own'; const BOT_UA = " + BOT + ";\n" + fnSrc("isOwn") + fnSrc("viewPath") + fnSrc("countView") + "\nreturn countView;");
const countView = makeCV(siteKind, visitKind, isSitePage, isRealKind, isAutomation, seenToday, seenCookie, visitSource);
function load({host = "milesetapp.com", path = "/", ua = mac, asn = 7922, org = "Comcast Cable Communications, LLC", cookie = "", status = 200, type = "text/html; charset=utf-8", referer = "", headers = {}} = {}){
  const writes = [];
  const env = {DB: {prepare: q => ({bind: (...a) => ({run: async () => { writes.push({table: /page_view_kinds/.test(q) ? "kinds" : /site_visitors/.test(q) ? "visitors" : "views", a}); }})})}};
  const ctx = {waitUntil: p => p};
  const req = {method: "GET", headers: new Headers({"User-Agent": ua, Cookie: cookie, ...(referer ? {Referer: referer} : {}), ...headers}), cf: {asn, asOrganization: org}};
  const set = countView(env, ctx, req, host, new URL("https://" + host + path), {status, headers: new Headers({"Content-Type": type})});
  return {kinds: writes.filter(w => w.table === "kinds").map(w => w.a.slice(1).join(" ")), views: writes.filter(w => w.table === "views").map(w => w.a[1]),
          visitors: writes.filter(w => w.table === "visitors").map(w => w.a.slice(1).join(" ")), cookie: set || ""};
}
await new Promise(r => setTimeout(r, 0));
const L = (o) => { const r = load(o); return r; };
let r;
r = L({path: "/fueling-calculator"}); ok(r.views.join() === "/fueling-calculator" && r.kinds.join() === "/fueling-calculator desktop", "a person on a computer at home: counted (" + JSON.stringify(r) + ")");
r = L({path: "/", ua: iphone, asn: 21928, org: "T-Mobile USA, Inc."}); ok(r.views.join() === "/" , "a person on a phone network: counted");
r = L({host: "app.milesetapp.com", path: "/", ua: iphone}); ok(r.views.join() === "app:/", "the app's front door: counted");
r = L({path: "/terms", asn: 16509, org: "Amazon.com, Inc."}); ok(!r.views.length && r.kinds.join() === "/terms cloud", "a cloud browser: raw only, labelled cloud");
r = L({path: "/wp-json"}); ok(!r.views.length && r.kinds.join() === "(scan) scan", "a scanner probing /wp-json: raw only, one (scan) bucket, never the probed path");
r = L({path: "/terms", cookie: "ms_own=1"}); ok(!r.views.length && r.kinds.join() === "/terms own", "Matthew's marked browser: raw only, labelled own");
r = L({path: "/", ua: "Mozilla/5.0"}); ok(!r.views.length && r.kinds.join() === "/ other", "a bare 'Mozilla/5.0' (no device): raw only");
r = L({path: "/", ua: "MilesetVesper/1.0 (+https://milesetapp.com)"}); ok(!r.views.length && r.kinds.join() === "/ test", "Vesper's own checks: raw only");
r = L({path: "/", ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", asn: 15169}); ok(!r.views.length && r.kinds.join() === "/ bot", "Googlebot: raw only");
r = L({path: "/", ua: iphone + " Playwright MilesetTest"}); ok(!r.views.length && r.kinds.join() === "/ test", "the daily sign-up test (Hybrid #206): raw only");
r = L({path: "/", status: 404}); ok(!r.views.length && !r.kinds.length, "a 404 is not a page load at all");
// the owner's browsers mark themselves: HQ (with the owner's key) and the app (signed in as the owner) send ?count=off weekly
const CORE = readFileSync(join(API, "..", "hq", "core.js"), "utf8"), APP = readFileSync(join(API, "..", "index.html"), "utf8");
ok(/function markOwn\(\)[^]*fetch\("\/\?count=off"/.test(CORE) && /S\.hsOn = true; markOwn\(\)/.test(CORE) && /S\.me\.owner\) markOwn\(\)/.test(CORE), "HQ marks the owner's browser once it opens with the owner's key");
ok(/function markOwnBrowser\(\)[^]*fetch\("\/\?count=off"/.test(APP) && /isOwner = !!j\.owner; if \(isOwner\) markOwnBrowser\(\)/.test(APP), "the app marks the browser only when the owner is signed in");
// Clarity (#207) skips the same mark: the cookie HQ (app.milesetapp.com/hq/) and the app set with ?count=off reaches the
// public website, where Clarity runs, so the owner's marked browsers are left out of the recordings with no manual step
{ const {clarityTag} = await import(join(API, "clarity.mjs"));
  const W2 = readFileSync(join(API, "worker.js"), "utf8");
  ok(/own: isOwn\(req\)/.test(W2), "Clarity's skip reads the same isOwn mark that the visit counter reads");
  const isOwnFn = new Function("OWN_COOKIE", fnSrc("isOwn") + "\nreturn isOwn;")("ms_own");
  for (const from of ["app.milesetapp.com", "milesetapp.com"]){
    const sc = ownSwitchFn(from, new URL("https://" + from + "/?count=off"), true).headers.get("Set-Cookie");
    const pair = sc.split(";")[0], dom = (/;\s*Domain=([^;]+)/i.exec(sc) || [])[1] || from;
    ok(dom === "milesetapp.com" && /Max-Age=63072000/.test(sc), "the mark from " + from + " covers the whole website for two years");
    const req = {headers: new Headers({Cookie: "a=b; " + pair})};
    const own = isOwnFn(req);
    ok(own && clarityTag({id: "abc123xyz", host: "milesetapp.com", method: "GET", status: 200, contentType: "text/html", own}) === "",
      "a browser marked from " + from + " gets no Clarity tag on milesetapp.com"); }
}

// ---- Dec 6: real visitors (Matthew: "make the site visit count show real people only ... Count unique visitors per day,
// not page loads. Keep page views as a second number") ----
const today = new Date().toISOString().slice(0, 10);
// a real person: one page view, one visitor, and the date-only cookie so the rest of today is page views only
r = L({path: "/fueling-calculator", referer: "https://www.google.com/"});
ok(r.views.join() === "/fueling-calculator" && r.visitors.join() === "site google" && r.cookie === "ms_seen=" + today + "; Max-Age=172800; Path=/; Secure; HttpOnly; SameSite=Lax",
  "a person's first load today: one page view, one visitor from Google, and the date-only cookie (" + JSON.stringify(r) + ")");
r = L({path: "/terms", cookie: "ms_seen=" + today});
ok(r.views.join() === "/terms" && !r.visitors.length && !r.cookie, "the same browser later today: a page view, not a second visitor");
r = L({path: "/", cookie: "ms_seen=2000-01-01"}); ok(r.visitors.length === 1 && r.cookie, "yesterday's cookie: a visitor again today");
r = L({host: "app.milesetapp.com", path: "/?src=ig_bio", ua: iphone}); ok(r.visitors.join() === "app instagram", "the app's front door is counted apart from the website (app)");
ok(seenCookie(today).split(";")[0] === "ms_seen=" + today && !/Domain=/i.test(seenCookie(today)), "the visitor cookie holds only the date, on the one host");
ok(!seenToday("ms_seen=" + today + "x", today) && !seenToday("xms_seen=" + today, today) && seenToday("a=1; ms_seen=" + today + "; b=2", today), "only an exact ms_seen=<today> counts as already seen");
// every skip rule: none of these is a visitor, none gets the cookie, and none is a page view
const skips = [
  ["the ship gate's live tests and the daily sign-up test (Playwright MilesetTest)", {ua: iphone + " Playwright MilesetTest"}],
  ["a headless browser (HeadlessChrome)", {ua: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/141.0.0.0 Safari/537.36"}],
  ["a headless browser that only says so in Sec-CH-UA", {headers: {"Sec-CH-UA": '"HeadlessChrome";v="141", "Chromium";v="141"'}}],
  ["a worker's real browser with the automation header (Stark, the Mac)", {ua: mac, headers: {[AUTOMATION_HEADER]: "stark"}}],
  ["the automation header, any value", {ua: iphone, headers: {[AUTOMATION_HEADER]: ""}}],
  ["Vesper's server checks (MilesetVesper)", {ua: "MilesetVesper/1.0 (+https://milesetapp.com)"}],
  ["Hey Vesper on the Mac (HeyVesper)", {ua: "HeyVesper/1"}],
  ["the smoke, health and nightly curl checks", {ua: "curl/8.5.0"}],
  ["a python script", {ua: "python-httpx/0.27.0"}],
  ["Googlebot", {ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"}],
  ["Bingbot", {ua: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0 Safari/537.36"}],
  ["an Instagram link preview", {ua: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"}],
  ["an AI agent's browser", {ua: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot"}],
  ["a cloud browser (GitHub's test machines, our cloud agents)", {asn: 8075, org: "Microsoft Corporation"}],
  ["a scanner probing a page the site doesn't have", {path: "/wp-login"}],
  ["Matthew's marked browser (?me=1, ?count=off, or signed in as the owner)", {cookie: "ms_own=1"}],
  ["Matthew's marked browser, even with no visitor cookie yet", {cookie: "ms_own=1; ms_seen=2000-01-01", referer: "https://l.instagram.com/"}],
  ["no user agent at all", {ua: ""}],
];
for (const [what, o] of skips){ r = L({path: "/", ...o}); ok(!r.visitors.length && !r.cookie && !r.views.length, "not a visitor: " + what + " (" + JSON.stringify(r) + ")"); }
r = L({path: "/", ua: mac, headers: {Purpose: "prefetch"}}); ok(!r.visitors.length && !r.views.length, "not a visitor: a browser prefetch");
ok(isAutomation(new Headers({[AUTOMATION_HEADER]: "1"})) && !isAutomation(new Headers({"User-Agent": mac})) && !isAutomation(null), "isAutomation reads the marker header");
ok(visitKind(mac, "", false, {auto: true}) === "test" && visitKind(mac, "", true, {auto: true}) === "own", "the automation marker labels a load test (own still first)");
// the "this is me" link: ?me=1 sets the same own-browser mark as ?count=off, ?me=0 takes it off, and the tag is dropped
ok(/if \(me === "1" \|\| me === "0"\) return ownSwitch\(host, u, me === "1"\)/.test(W), "?me=1 / ?me=0 switch the own-browser mark");
{ const on = ownSwitchFn("milesetapp.com", new URL("https://milesetapp.com/?me=1"), true), off = ownSwitchFn("milesetapp.com", new URL("https://milesetapp.com/links?me=0&src=ig"), false);
  ok(on.headers.get("Location") === "/" && /^ms_own=1; Max-Age=63072000/.test(on.headers.get("Set-Cookie")) && /Domain=milesetapp\.com/.test(on.headers.get("Set-Cookie")),
    "?me=1 marks the browser for the website and the app for two years and drops the tag (" + on.headers.get("Location") + ")");
  ok(off.headers.get("Location") === "/links?src=ig" && /^ms_own=; Max-Age=0/.test(off.headers.get("Set-Cookie")), "?me=0 removes the mark and keeps the page and its other tags"); }
// the site hands the visitor cookie back on the page itself
ok(/const seen = countView\(env, ctx, req, host, u, r\); if \(seen\) h\.append\("Set-Cookie", seen\)/.test(W), "the page response carries the visitor cookie");
const VI = W.match(/INSERT INTO site_visitors[^"]*"\)\s*\.bind\(([^)]*\)[^)]*)\)/);
ok(VI && VI[1].replace(/\s/g, "") === 'day,p.startsWith("app:")?"app":"site",src', "site_visitors stores only the day, website/app and the source label (" + (VI ? VI[1] : "not found") + ")");
{ const m2 = readFileSync(join(API, "migrations", "0048_site_visitors.sql"), "utf8");
  ok([...m2.matchAll(/^\s+(\w+)\s+(TEXT|INTEGER)/gm)].map(m => m[1]).join() === "day,site,src,n" && !/DROP|DELETE|ALTER|UPDATE/i.test(m2.replace(/--.*$/gm, "")), "migration 0048 adds day, site, src, n only"); }
// sources: Google, Instagram, ads, email, direct (and a few more), from the ?src= tag, the referring site or the in-app browser
const P = q => new URLSearchParams(q);
const srcCases = [
  ["direct", "", "", mac], ["google", "", "https://www.google.com/", mac], ["google", "", "https://www.google.co.uk/", iphone], ["google", "", "android-app://com.google.android.googlequicksearchbox/", iphone],
  ["google", "src=google", "", mac], ["instagram", "src=ig", "", iphone], ["instagram", "src=ig_bio", "", iphone], ["instagram", "src=cp-fuel-long-runs", "", iphone],
  ["instagram", "", "https://l.instagram.com/", iphone], ["instagram", "fbclid=IwAR0abc", "", cases[2][1]],
  ["ads", "src=meta_ad_1", "", iphone], ["ads", "utm_source=meta&utm_medium=paid&utm_campaign=auto_winner", "", iphone], ["ads", "gclid=abc", "https://www.google.com/", mac],
  ["ads", "src=ig_intro_ad", "", iphone], ["ads", "src=ig_intro_ad", "https://l.instagram.com/", iphone], ["ads", "src=fb_jan1_ad", "", iphone], ["ads", "src=ig_jan_reel_ad", "", iphone],
  ["instagram", "src=ig_bio_add", "", iphone], ["instagram", "src=ig_road", "", iphone],
  ["ads", "src=ig&utm_medium=cpc", "", iphone], ["email", "src=em-weekly", "", iphone], ["email", "utm_medium=email", "", mac], ["email", "", "https://mail.google.com/", mac],
  ["facebook", "src=fb", "", iphone], ["facebook", "", "https://l.facebook.com/", iphone], ["facebook", "", "", cases[3][1]], ["tiktok", "", "https://www.tiktok.com/", iphone],
  ["reddit", "src=reddit-r-running", "", mac], ["search", "", "https://duckduckgo.com/", mac], ["search", "", "https://www.bing.com/", mac], ["ai", "", "https://chatgpt.com/", mac],
  ["ai", "", "https://www.perplexity.ai/", mac], ["friends", "src=said-text", "", iphone], ["friends", "src=invite-share", "", iphone], ["friends", "src=together", "", iphone],
  ["friends", "src=club-fleetfeet", "", iphone], ["site", "src=home-goal", "", iphone], ["site", "", "https://milesetapp.com/fueling-calculator", iphone],
  ["other", "src=producthunt", "", mac], ["other", "", "https://news.ycombinator.com/", mac], ["direct", "src=", "", mac]];
for (const [want, q, ref, ua] of srcCases){ const got = visitSource(P(q), ref, ua); ok(got === want, want + " <- ?" + q + " " + ref + " (got " + got + ")"); }
const evil = ["jane@example.com", "<script>", "x".repeat(4000), "'; DROP TABLE users; --", "javascript:alert(1)", "\u0000"];
ok(evil.every(e => VISIT_SOURCES.includes(visitSource(P("src=" + encodeURIComponent(e)), e, e)) && VISIT_SOURCES.includes(visitSource(P("utm_medium=" + encodeURIComponent(e)), "https://" + e, ""))),
  "only one of " + VISIT_SOURCES.length + " fixed source labels can come out, whatever the tag or referrer");
// HQ state: unique visitors over 7 days, by source, website and app apart, page views kept as the second number
{ const {visitorsBlock} = await import(join(API, "hq_state.mjs"));
  const b = visitorsBlock([{day: "2026-12-01", site: "site", src: "google", n: 4}, {day: "2026-12-06", site: "site", src: "google", n: 2}, {day: "2026-12-06", site: "site", src: "instagram", n: 3},
    {day: "2026-12-06", site: "app", src: "direct", n: 9}, {day: "2026-12-05", site: "site", src: "direct", n: 1}], "2026-12-02");
  ok(b.real_visitors_7d === 6 && b.app_visitors_7d === 9 && JSON.stringify(b.real_visitors_by_source_7d) === '{"google":2,"instagram":3,"direct":1}' &&
     JSON.stringify(b.visitor_days) === '[["2026-12-01",4,0],["2026-12-05",1,0],["2026-12-06",5,9]]', "HQ: real visitors 7d, by source, app apart, per day (" + JSON.stringify(b) + ")");
  const H = readFileSync(join(API, "hq_state.mjs"), "utf8");
  ok(/site_7d: v7\.reduce/.test(H) && /\.\.\.visitorsBlock\(uniq, day\(nowMs - 6 \* 864e5\)\)/.test(H), "HQ keeps page views (site_7d) next to the new visitor counts"); }
console.log(failed ? failed + " visit-kind check(s) failed" : "visit kinds: all checks pass");
process.exit(failed ? 1 : 0);
