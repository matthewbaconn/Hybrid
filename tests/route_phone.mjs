// Where a route comes from on the phone (Dec 21, 2026): a run started in Mileset with GPS on, and Apple Health on the iPhone app.
// Mocked API, fake GPS, fake clock, a fake Health plugin (the Swift side can only be checked on a Mac). No live data.
//   node tests/route_phone.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import {packTrack, pointRows} from "../api/track.mjs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8174;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const runToday = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [dw(today), dw(add(today, 3))], longDay: dw(add(today, 3)), lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 2};
let ACTS = [];
const me = () => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: runToday, activities: ACTS, done: [], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false},
  push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}});
const b = await chromium.launch();
async function open(native){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), calls = [], net = {down: false};
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.clock.install();
  if (native) await ctx.addInitScript(NATIVE);
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){}
    try { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); } catch(e){}
    // fake GPS: the test feeds positions straight to the app's watch callback, with their own timestamps
    try { Object.defineProperty(navigator, "geolocation", {value: {watchPosition: (ok) => { window.__geo = ok; return 7; }, clearWatch: () => { window.__geo = null; }, getCurrentPosition: () => {}}}); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
    if (net.down && m !== "GET") return r.abort("internetdisconnected");
    let body = null; try { body = q.postDataJSON(); } catch(e){}
    if (m !== "GET") calls.push({m, u, body});
    if (u === "/api/activity" && m === "POST") return r.fulfill({json: {activity: {...body, id: "abcdef0123456789abcd", source: "manual"}}});
    return r.fulfill({json: u === "/api/me" ? me() : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + "/"); await ready(p);
  return {p, ctx, calls, net};
}

const NATIVE = `(() => { const log = window.__hk = {auth: 0, sync: []};
  const pl = {MilesetHealthKit: {requestAuthorization: async () => { log.auth++; return {granted: true}; }, enableBackgroundDelivery: async () => ({}), addListener: () => ({}),
    syncData: async o => { log.sync.push(o); return {workouts: [{uuid: "AAAA", type: "Running", route: [[1, 2, 3, 4]]}, {uuid: "BBBB", type: "Running"}], days: []}; }}};
  window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: pl}; })()`;
async function ready(p){ await p.waitForSelector("#tabbar", {timeout: 15000}); await p.clock.runFor(3000); await p.waitForTimeout(700); }
const tap = (p, act, key) => p.evaluate(([act, key]) => { const x = document.createElement("button"); x.dataset.act = act; if (key) x.dataset.key = key; (document.querySelector("#app") || document.body).append(x); x.click(); x.remove(); }, [act, key]);
const start = async p => { await tap(p, "play", today + "-0"); await p.waitForSelector("#player", {timeout: 3000}); };
const stored = p => p.evaluate(() => JSON.parse(localStorage.getItem("hy-run") || "null"));
// n seconds of running at about 9 min/mi, one GPS reading a second, on a curve
let km = 0;
const run = (p, n) => (async () => { for (let i = 0; i < n; i += 20){ await p.evaluate(([from]) => { for (let k = 0; k < 4; k++){ const f = from + k * .015; window.__geo && window.__geo({coords: {latitude: 38.9 + f / 111, longitude: -77.03 + .002 * Math.sin(f * 2), accuracy: 8, altitude: 20 + 8 * Math.sin(f)}, timestamp: Date.now() + k * 50}); } }, [km]); km += .06; await p.clock.runFor(20000); } })();
const last = async p => { for (let i = 0; i < 60 && !/Last step/.test(await p.$eval("#player .pl-next", e => e.innerText).catch(() => "Last step")); i++) await p.click('#player [data-pl="next"]'); };
try {
  { const {p, ctx, calls} = await open(); await ready(p); await start(p); await p.click('#player [data-pl="gps"]');
    await run(p, 900); let r = await stored(p); const n1 = r.pts.length;
    t(n1 >= 40, "GPS on: the route is kept on the phone as you run (" + n1 + " points)");
    await p.reload(); await ready(p); await p.click('#plres [data-r="go"]'); await run(p, 1500); r = await stored(p);
    t(r.pts.length > n1, "after a reload it carries on (" + r.pts.length + " points)");
    await last(p); await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.clock.runFor(1500); await p.waitForTimeout(400);
    const c = calls.find(x => x.u === "/api/activity" && x.m === "POST"), b = c && c.body, k = b && packTrack(pointRows(b.route, b.mi * 1609.344), () => "x");
    t(!!k && k.e && !k.h && Math.abs(k.d[k.d.length - 1] - b.mi * 1609.344) < 40, "the finished run is sent with its route, and the server's own check accepts it (" + (k && k.t.length) + " points, " + (b && b.mi) + " mi, " + JSON.stringify(b && b.route).length + " bytes)");
    t(k && k.t.every((x, i) => !i || x > k.t[i - 1]) && k.t[k.t.length - 1] > 1500, "its clock is moving time");
    t(!JSON.stringify(await p.evaluate(() => Object.values(localStorage))).includes("[[38.9"), "nothing of the route is left on the phone after it's saved");
    await ctx.close(); }
  { const {p, ctx, calls} = await open(); km = 0; await ready(p); await start(p); await run(p, 4500); await last(p); await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.clock.runFor(1500); await p.waitForTimeout(300);
    const a = calls.find(x => x.u === "/api/activity"); t(!!a && !a.body.route, "GPS off: no location is kept or sent"); await ctx.close(); }
  { const {p, ctx, calls} = await open(); km = 0; await ready(p); await start(p); await p.click('#player [data-pl="gps"]'); await run(p, 300); await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.clock.runFor(800); await p.waitForSelector(".aform");
    await p.click('[data-act="asave"]'); await p.waitForTimeout(400); const a = calls.find(x => x.u === "/api/activity"); t(!!a && a.body.route && a.body.route.length >= 10, "a run finished early and saved from the form keeps its route"); await ctx.close(); }
  { const {p, ctx} = await open(); km = 0; await ready(p); await start(p); await p.click('#player [data-pl="gps"]'); await run(p, 40);
    await p.evaluate(() => { const k = "hy-run", r = JSON.parse(localStorage.getItem(k)); r.run = 25200; r.mi = 42; r.gap = 40; r.pts = Array.from({length: 600}, (_, i) => [38.12345 + i * 1e-3, -77.12345, i * 42, i * 112, 123.4]); r.at = Date.now(); const set = Storage.prototype.setItem, v = JSON.stringify(r); set.call(localStorage, k, v); Storage.prototype.setItem = function(a, b){ if (a !== k) set.call(this, a, b); }; });
    await p.reload(); await ready(p); await p.click('#plres [data-r="go"]'); await run(p, 200); const r = await stored(p), n = JSON.stringify(r.pts).length;
    t(r.pts.length > 295 && r.pts.length < 320 && r.gap === 80 && n < 40000 && r.pts[0][2] === 0, "a seven-hour run is thinned instead of filling the phone (" + r.pts.length + " points, " + n + " bytes)"); await ctx.close(); }
  // Apple Health in the iPhone app
  { const A = (id, x) => ({id: String(id).padStart(20, "0"), source: "apple", ext_id: "workout:" + id, date: today, start_local: today + "T07:00", type: "run", name: "Apple Watch run", mi: 3, minutes: 27, ...x});
    ACTS = [A(1, {}), A(2, {mi: 0, type: "lift", name: "Strength"})];
    const {p, ctx} = await open(true); await p.addInitScript(() => { try { localStorage.setItem("hp-hk-u1", JSON.stringify({connected: true})); } catch(e){} }); await p.reload(); await ready(p);
    const hk = () => p.evaluate(() => window.__hk);
    t((await hk()).auth === 0, "connected before Build 11: the permission sheet never opens on its own");
    const go = async i => { await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.clock.runFor(600); if (!await p.locator('.a6[data-id="' + ACTS[i].id + '"]').count()) await p.locator('[data-act="actback"]').first().click(); await p.clock.runFor(600);
      await p.evaluate(id => { const c = document.querySelector('.a6[data-id="' + id + '"]'); (c.querySelector('[data-act="actopen"]') || c).click(); }, ACTS[i].id); await p.clock.runFor(900); await p.waitForTimeout(300); };
    await go(1); t((await hk()).auth === 0, "opening a strength workout doesn't ask");
    await go(0); let h = await hk(); t(h.auth === 1 && h.sync.length === 1, "opening an Apple Watch run with no map asks once, then syncs");
    await go(0); await tap(p, "hksyncnow"); await p.waitForTimeout(300); h = await hk(); t(h.auth === 1, "it isn't asked again");
    t(JSON.stringify(h.sync[h.sync.length - 1].skipRoutes) === '["AAAA"]', "a route already sent isn't sent again; one that hasn't arrived yet is asked for again");
    await ctx.close(); }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
