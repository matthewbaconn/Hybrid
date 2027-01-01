// Notification links (Dec 8, Matthew: "I wanna make sure every notification people get goes to something in the app and not
// just to the home stream"). Checks:
//   1. every member notification the server sends carries its own link (a run's links to its recap through its tag)
//   2. the service worker opens that link; where the phone can't move the open app (iOS), it tells the app the link
//   Dec 11: Matthew's weekly email notification opens that email's preview page, and the service worker opens a page
//   outside the app on its own (the open app can't show it; on iOS it was told a link with no screen in it and did nothing)
//   3. the app opens each link: #go=set-notif, #checkin, #recovery, #training, and a link passed on by the service worker
// Test member; a local copy of the app; every API call answered by a stand-in. Run: node tests/notif_links.mjs
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import vm from "node:vm"; import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import "../units.js"; import "../plan.js"; import {nightCopy, lateCopy, noneCopy} from "../api/morning.mjs"; import {bedCopy, foodAsk, foodCopy} from "../api/member_push.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json")); const {chromium} = require("playwright");
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };

// 1. the server: each member push names where it goes
const w = fs.readFileSync(path.join(ROOT, "api/worker.js"), "utf8");
// Dec 11: member reminders go through memberPush(env, who, kind, msg, ...) (the daily budget); same rule for their links
const calls = [...w.matchAll(/(?<!function )(?:pushTo|memberPush)\(env, (\w+(?:\.id)?), (?:"\w+", |kind, )?/g)].map(m => {
  let i = m.index + m[0].length, depth = 1, j = i; for (; j < w.length && depth; j++){ if (w[j] === "(") depth++; else if (w[j] === ")") depth--; }
  return {who: m[1], text: w.slice(i, j)}; });
const member = calls.filter(c => c.who !== "own" && c.text !== "msg)");   // not the definition itself
ok(member.length >= 9, "found the member notifications (" + member.length + ")");
// Dec 21: the workout pushes (workoutPush, loggedCopy) and the evening/recap copy carry their link from api/member_push.mjs; tests/notif_copy.mjs checks those
const noLink = member.filter(c => !/url: "\.\/(\?[^"#]*)?#[a-z]/.test(c.text) && !/tag: "run-" \+/.test(c.text) && !/^(\{\.\.\.)?(workoutPush|loggedCopy|nightCopy)\(|^week\.length \? lateCopy\(|url: c\.url\b/.test(c.text) && !/^(c|msg), (\{\.\.\.st, morning|st, L\b|\.\.\.\(await sundayWaits)/.test(c.text));   // Dec 21: the Day 1 reminder's copy (day1Copy) carries its link; notif_copy checks it
ok(!noLink.length, "every member notification has its own link (a run's goes to its recap)", noLink.map(c => c.text.slice(0, 80)));
const linkOf = re => { const c = member.find(c => re.test(c.text)); return c && (c.text.match(/url: "([^"]+)"/) || [])[1]; };
ok(linkOf(/stress-/) === "./#recovery", "stress -> Recovery", linkOf(/stress-/));
{ const d = "2026-12-29", long = [{type: "long", title: "Long run · 10 mi", mi: 10}];   // Jan 1, 2027: these carry their link from api/member_push.mjs
  ok(bedCopy({sessions: long, today: d}).url === "./#recovery" && foodAsk({today: d}).url === "./#food" && foodCopy({sessions: long, cal: 2900, lastLog: "2026-12-28", today: d}).url === "./#food", "bedtime -> Recovery, food -> Food"); }
ok(!/weeklyPush|"weekly", tidy/.test(w), "no Monday recap any more: Sunday's says it");
ok(linkOf(/tag: "test"/) === "./#go=set-notif", "test notification -> Settings > Notifications", linkOf(/tag: "test"/));
// Dec 28: the morning check-in's links come from api/morning.mjs
{ const t = {still: [{type: "easy", title: "Easy run · 3 mi", mi: 3}], done: false, planned: true}, o = {name: "Al", r: {score: 80, level: 0}, hours: 7, t, date: "2026-12-29", seed: "a"};
  const ez = {type: "easy", title: "Easy run · 2 mi", mi: 2, custom: 1, why: globalThis.HP.EASED + " The plan had: Tempo."};
  ok(nightCopy(o).url === "./#recovery" && nightCopy({...o, r: {score: 50, level: 2}, eased: true, t: {...t, still: [ez]}}).url === "./#today" && lateCopy({t, src: "garmin", date: o.date}).url === "./#checkin" && noneCopy({t, date: o.date}).url === "./#checkin", "morning: night in -> Recovery, workout changed -> Today, no sleep -> the check-in"); }
const weekly = calls.find(c => c.who === "own" && /tag: "weekly-" \+ et\.date/.test(c.text));
ok(weekly && /url: link\b/.test(weekly.text) && /link = API_BASE\(env\) \+ "\/api\/weekly\/" \+ token/.test(w), "Matthew's weekly email notification -> that email's preview page", weekly && weekly.text.slice(-80));

// 2. the service worker
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const opened = [];
async function click(client, link = "./#go=set-notif"){
  const ctx = {self: {addEventListener: (k, f) => { ctx["on" + k] = f; }, location: {href: "https://app.test/sw.js", origin: "https://app.test"}, registration: {}, skipWaiting(){},
    clients: {matchAll: () => Promise.resolve([client]), openWindow: u => { opened.push(u); return Promise.resolve(); }}}, caches: {}, fetch(){}, URL, Promise, setTimeout, clearTimeout};
  vm.runInNewContext(sw, ctx); let wait; ctx.onnotificationclick({notification: {close(){}, data: {url: link}}, waitUntil: p => { wait = p; }});
  await wait; await new Promise(r => setTimeout(r, 10)); return client.sent; }
const mk = nav => { const c = {sent: [], focus(){ return Promise.resolve(c); }, postMessage(m){ c.sent.push(m); }}; if (nav) c.navigate = nav; return c; };
let sent = await click(mk(null));
ok(sent.length === 1 && sent[0].hy === "open" && sent[0].url === "https://app.test/#go=set-notif", "no navigate (iOS): the app is told the link", sent);
sent = await click(mk(() => Promise.reject(new Error("no"))));
ok(sent.length === 1, "navigate refused: the app is told the link", sent);
sent = await click(mk(u => Promise.resolve({url: u})));
ok(sent.length === 0, "navigate worked: nothing extra sent", sent);
const preview = "https://api.test/api/weekly/" + "a".repeat(32); let moved = 0; opened.length = 0;
sent = await click(mk(() => { moved++; return Promise.resolve({}); }), preview);
ok(opened.length === 1 && opened[0] === preview && !moved && !sent.length, "a page outside the app (weekly email preview) opens on its own; the open app stays as it is", {opened, moved, sent});
const hq = "https://app.test/hq/#open=mail:" + "a1".repeat(8); opened.length = 0;   // Dec 25: HQ lives on the app's own address, but the app can't show it
sent = await click(mk(() => { moved++; return Promise.resolve({}); }), hq);
ok(opened.length === 1 && opened[0] === hq && !moved && !sent.length, "the alert for a new email opens HQ on its own; the open app stays as it is", {opened, moved, sent});
opened.length = 0; sent = await click(mk(null));
ok(!opened.length && sent.length === 1, "an app link still goes to the open app, not a new window", {opened, sent});

// 3. the app
const TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
const PORT = 8345; await new Promise(r => srv.listen(PORT, r));
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const b = await chromium.launch(), errs = [];
async function open(hash){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e)));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => new URL(r.request().url()).pathname === "/api/me"
    ? r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], health: [], ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}}})
    : r.fulfill({json: {}}));
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); });
  await p.goto(`http://localhost:${PORT}/index.html${hash}`); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await p.waitForTimeout(900);
  return {p, ctx}; }
const where = p => p.evaluate(() => { const h = document.querySelector("#app .scrbar h1"), s = document.querySelector('.pa-seg [aria-selected="true"], .segsw [aria-selected="true"]'), cur = document.querySelector("#tabbar [aria-current]");
  const ci = document.querySelector(".card.ci") || document.getElementById("d-ready"), r = ci && ci.getBoundingClientRect();
  return {screen: h ? h.textContent : null, seg: s ? s.textContent : null, tab: cur ? cur.dataset.tab : null, hash: location.hash, ciInView: !!r && r.top < innerHeight && r.bottom > 0}; });
let {p, ctx} = await open("#go=set-notif"); let at = await where(p);
ok(at.screen === "Notifications", "cold open #go=set-notif: Settings > Notifications", at);
await p.evaluate(() => { location.hash = "#recovery"; }); await p.waitForTimeout(700); at = await where(p);
ok(!at.screen && at.seg === "Recovery", "app open on a screen, #recovery: the Recovery tab", at);
await p.evaluate(() => { location.hash = "#training"; }); await p.waitForTimeout(700); at = await where(p);
ok(!at.screen && at.seg === "Progress", "#training: Progress", at);
await p.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", {data: {hy: "open", url: location.origin + "/index.html#go=set-notif"}}))); await p.waitForTimeout(700); at = await where(p);
ok(at.screen === "Notifications", "a link passed on by the service worker opens (iOS)", at);
await p.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", {data: {hy: "open", url: location.origin + "/index.html#checkin"}}))); await p.waitForTimeout(900); at = await where(p);
ok(!at.screen && at.tab === "today" && at.ciInView, "#checkin from a screen: Today, with the check-in on screen", at);
await p.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", {data: {hy: "open", url: "javascript:alert(1)"}}))); await p.waitForTimeout(300);
await p.evaluate(() => { location.hash = "#go=delete-account"; }); await p.waitForTimeout(500); at = await where(p);
ok(!at.screen, "a link to a screen not on the list opens nothing", at);
await ctx.close();
({p, ctx} = await open("#checkin")); at = await where(p);
ok(at.tab === "today" && at.ciInView && at.hash === "#today", "cold open #checkin: Today, check-in on screen, address back to #today", at);
await ctx.close();
// Dec 25 (Matthew tapped "Email from ..." and nothing opened): the iPhone app opens HQ at that email in Safari, with the app
// open, in the background, and started by the tap; never any other address
const HQL = "https://app.milesetapp.com/hq/#open=mail:" + "a1".repeat(8);
for (const [how, first] of [["app open", true], ["app started by the tap", false]]){
  const c3 = await b.newContext({viewport: {width: 393, height: 852}}), p3 = await c3.newPage(), went = []; p3.on("pageerror", e => errs.push(String(e)));
  await p3.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p3.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); if (r.request().isNavigationRequest()){ went.push(u.href); return r.fulfill({status: 204}); }
    return r.fulfill({headers: {"Access-Control-Allow-Origin": "*"}, json: u.pathname === "/api/me" ? {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], health: [], push: {ios_ready: true, ios_push: true}, ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}} : {}}); });
  await p3.route(/^https:\/\/(app\.)?milesetapp\.com|evil\.example/, r => { if (r.request().isNavigationRequest()) { went.push(r.request().url()); return r.fulfill({status: 204}); } return r.abort(); });   // the app hands such a page to Safari and stays put
  await c3.addInitScript(active => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1");
    const on = {}, W = window.__n = {active, tap: url => (on.pushNotificationActionPerformed || []).forEach(f => f({notification: {data: {url}}})), front: () => { W.active = true; (on.appStateChange || []).forEach(f => f({isActive: true})); }, bound: () => !!on.pushNotificationActionPerformed};
    const plug = o => new Proxy(o, {get: (t, k) => k in t ? t[k] : k === "then" ? undefined : k === "addListener" ? async (n, f) => { (on[n] = on[n] || []).push(f); return {remove: async () => { on[n] = on[n].filter(x => x !== f); }}; } : async () => ({})});
    const P = {PushNotifications: plug({checkPermissions: async () => ({receive: "granted"})}), App: plug({getState: async () => ({isActive: W.active})})};
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: P, isPluginAvailable: n => n in P}; }, first);
  await p3.goto(`http://localhost:${PORT}/index.html`); await p3.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await p3.waitForFunction(() => window.__n.bound(), null, {timeout: 8000}).catch(() => {});
  await p3.evaluate(u => window.__n.tap(u), "./" + HQL.split(".com/")[1]); await p3.waitForTimeout(900);
  if (!first){ ok(!went.length, "iPhone, " + how + ": waits until the app is in front", went); await p3.evaluate(() => window.__n.front()); await p3.waitForTimeout(900); }
  ok(went.length === 1 && went[0].startsWith("https://app.milesetapp.com/hq/") && await p3.isVisible("#tabbar"), "iPhone, " + how + ": the email alert opens HQ once, and the app stays as it was", went);
  await p3.evaluate(() => window.__n.front()); await p3.waitForTimeout(700); ok(went.length === 1, "iPhone, " + how + ": coming back to the app doesn't open it again", went);
  if (first){ went.length = 0;
    for (const u of ["https://evil.example/hq/#open=mail:" + "a1".repeat(8), "https://app.milesetapp.com/hq/#k=x", "https://app.milesetapp.com/other#open=mail:" + "a1".repeat(8), "javascript:alert(1)", preview]) await p3.evaluate(u => window.__n.tap(u), u);
    await p3.waitForTimeout(900); ok(!went.length, "iPhone: no other address is opened from a notification", went);
    await p3.evaluate(u => window.__n.tap(u), "https://hybrid-api.hybridapp.workers.dev/api/weekly/" + "a".repeat(32)); await p3.waitForTimeout(900); ok(went.length === 1 && /\/api\/weekly\//.test(went[0]), "iPhone: the weekly email's preview opens too", went);
    await p3.evaluate(() => window.__n.tap("./#go=set-notif")); await p3.waitForTimeout(900); ok((await where(p3)).screen === "Notifications", "iPhone: a member's notification still opens its screen"); }
  await c3.close(); }
ok(!errs.length, "no page errors", errs);
await b.close(); srv.close();
console.log(fails ? fails + " notification-link check(s) failed" : "notification links: all checks pass"); process.exit(fails ? 1 : 0);
