// A workout shared to Friends shows its route on a real map (Dec 30, 2026; Matthew: "I want all them to show the actual map"). Held for
// Build 13 as `friendmap`. What has to hold: every shared workout with a route gets the map, old ones too; the pieces are never joined up,
// there is no start or finish dot, the map is framed on the shown pieces alone (moving the hidden home changes nothing), it can't be zoomed,
// and every failure ends on the plain drawing. A fake member, a mocked API and stand-ins for Apple's map; real maps are checked on the Mac
// runner (docs/maps.md). Nothing leaves the machine.
// Run: node tests/friend_maps.mjs        SHOTS=<dir> also saves phone pictures.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
import {cutRoute} from "../api/community.mjs";
const root = path.resolve(path.join(path.dirname(fileURLToPath(import.meta.url)), "..")), SHOTS = process.env.SHOTS || "";
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || extra == null ? "" : "\n     " + JSON.stringify(extra).slice(0, 500))); if (!ok) bad++; };
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const TODAY = new Date().toLocaleDateString("en-CA", {timeZone: "America/New_York"}), add = n => { const x = new Date(TODAY + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function enc(pts){ let out = "", pl = 0, pg = 0; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [la, lg] of pts){ const a = Math.round(la * 1e5), g = Math.round(lg * 1e5); out += one(a - pl) + one(g - pg); pl = a; pg = g; } return out; }
// a loop from a made-up door that comes back past it halfway round, so the server cuts it in two
const oval = (cy, cx, h, w, from, n) => Array.from({length: n}, (_, i) => { const a = from + i / (n - 1) * 2 * Math.PI; return [cy + h * Math.sin(a), cx + w * Math.cos(a)]; });
const DOOR = [38.889, -77.035], eight = [...oval(38.889, -77.055, .012, .02, 0, 200), ...oval(38.889, -77.015, .012, .02, Math.PI, 200)];
const pieces = await cutRoute(eight, "salt"); t(pieces.length === 2, "the test route is cut in two at the door"); const LINES = pieces.map(enc), ALL = pieces.flat();
const who = {name: "Ben Okafor", handle: "ben", photo: null}, post = (i, x) => ({sid: "s" + i, type: "run", title: "Run " + i, date: add(-i), mi: 6.2, minutes: 53.7, source: "Garmin", kudos: 0, you: false, who, comments: 0, ...x});
const FEED = [post(1, {route: LINES}), post(2, {title: "No map shared"}), ...[3, 4, 5, 6, 7, 8, 9, 10].map(i => post(i, {route: LINES.map(l => l), type: i === 4 ? "bike" : "run", source: i === 5 ? "Mileset" : "Garmin"})), post(50, {title: "Seven weeks old", route: LINES})];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const NATIVE = mode => { window.__shots = [];
  const snapshot = q => { window.__shots.push(q); if (mode === "fail") return Promise.reject(new Error("offline")); const c = document.createElement("canvas"); c.width = q.width; c.height = q.height; const g = c.getContext("2d"); g.fillStyle = "#E9E4D8"; g.fillRect(0, 0, c.width, c.height); return Promise.resolve({image: c.toDataURL("image/jpeg", .8)}); };
  const quiet = new Proxy({}, {get: (o, k) => k === "then" ? undefined : k === "addListener" ? () => Promise.resolve({remove(){}}) : () => new Promise(() => {})});
  window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: new Proxy({MilesetMap: {snapshot}}, {get: (o, k) => o[k] || (typeof k === "string" && /^[A-Z]/.test(k) ? quiet : undefined)})}; };
const b = await chromium.launch(), F = ".pane:not(.off) ";
async function open({theme = "dark", native = "", tiles = true, held = false} = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"}); ctx.setDefaultTimeout(6000);
  if (native) await ctx.addInitScript(NATIVE, native);
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th); localStorage.setItem("hp-hint", "1"); localStorage.setItem("hy-actpop", '["own1"]'); } catch(e){} }, theme);
  const p = await ctx.newPage(), errs = []; let osm = 0; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/tile\.openstreetmap/, r => { osm++; return tiles ? r.fulfill({contentType: "image/png", body: PNG}) : r.abort(); });
  const me = {user: {id: "u1", name: "Ann Rivera", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(-40)}, lifts: [], done: [], strava: {available: true}, garmin: {available: true, connected: true}, push: {available: true},
    profile: {name: "Ann", goal: "half", raceDate: add(84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(-17), built: add(-17), pv: 3, peak: 40},
    activities: [{id: "own1", source: "garmin", ext_id: "g1", date: add(-1), start_local: add(-1) + "T07:10", type: "run", name: "Long run", mi: 9, minutes: 80, poly: enc(eight)}], features: {ask: true, friendmap: !held}, settings: {tz: "America/New_York", tips: ["today", "plan", "food", "training", "activities"]}};
  const C = {"": {on: true, name: "Ann", handle: "ann", focus: "run", friends: 1, requests: 0}, "/feed": {posts: FEED}, "/friends": {friends: [who], requests: []}, "/train": {trains: []}, "/shared": {shared: []}, "/person": {name: "Ben Okafor", handle: "ben", rel: "friends", focusName: "Runs", photo: null, posts: FEED}};
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()).pathname; if (u.startsWith("/api/community")){ const k = u.slice(14), who = k === "/person" && /"ann"/.test(r.request().postData() || ""); return r.fulfill({json: who ? {posts: []} : C[k] || {ok: true}}); }
    return r.fulfill({json: u === "/api/me" ? me : {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1300); await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(900);
  await p.locator(F + '[data-act="cmseg"][data-k="friends"]').click(); await p.waitForTimeout(1600);
  return {p, ctx, errs, osm: () => osm};
}
const shot = async (p, name) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name + ".png")}); } };
const card = i => F + '.cm-post:has(h3:text-is("Run ' + i + '")) .cm-map';

for (const theme of ["dark", "light"]){
  const {p, ctx, errs, osm} = await open({theme, native: "ok"}), T = theme + " iPhone: ";
  t(await p.locator(card(1) + " img.map-pic").count() === 1 && osm() === 0, T + "a friend's run is on Apple's map"); await shot(p, "friends-" + theme);
  t(await p.locator(F + ".cm-post:has(.cm-map)").evaluateAll(es => { const by = es.map(e => [e.querySelector("h3").textContent, e.querySelector(".cm-by").innerText]); return by.length > 5 && by.every(([h, b]) => /Garmin/.test(b) === (h !== "Run 5")); }), T + "every mapped Garmin workout names Garmin on its card, and one from elsewhere doesn't");
  const d = await p.evaluate(s => { const e = document.querySelector(s), m = e._map, ls = []; let dots = 0; m.eachLayer(l => { if (l.getRadius) dots++; else if (l.getLatLngs) ls.push(...l.getLatLngs()); }); return {n: ls.length, dots, pts: ls.map(l => l.length), zoom: m.touchZoom.enabled() || m.doubleClickZoom.enabled() || m.dragging.enabled(), btn: e.querySelectorAll("button").length}; }, '.pane:not(.off) .cm-post .cm-map');
  t(d.n === 2 && d.pts.join() === pieces.map(l => l.length).join(), T + "two pieces, not joined up", d); t(d.dots === 0, T + "no start or finish dot"); t(!d.zoom && !d.btn, T + "it can't be moved, zoomed or switched to satellite");
  const q = (await p.evaluate(() => window.__shots)).pop(), Y = la => { const r = la * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; }, mid = (a, b) => (a + b) / 2;
  const xs = ALL.map(x => (x[1] + 180) / 360), ys = ALL.map(x => Y(x[0])); t(Math.abs(mid(Math.min(...xs), Math.max(...xs)) - (q.x + q.w / 2)) < q.w * .01 && Math.abs(mid(Math.min(...ys), Math.max(...ys)) - (q.y + q.h / 2)) < q.h * .02, T + "the map is centred on the shown pieces, not on the hidden start");
  t(await p.locator(F + '.cm-post:has(h3:text-is("No map shared")) .cm-map').count() === 0, T + "a workout shared without its map still has none");
  await p.locator(F + '.cm-post:has(h3:text-is("Seven weeks old"))').scrollIntoViewIfNeeded(); await p.waitForTimeout(1200); t(await p.locator(F + '.cm-post:has(h3:text-is("Seven weeks old")) img.map-pic').count() === 1, T + "one shared weeks ago has the map too");
  t(await p.locator(F + ".cm-map.leaflet-container").count() <= 6, T + "at most six live maps, however long the list"); t(await p.locator(F + ".cm-map").evaluateAll(es => es.every(e => e._map || e.querySelectorAll("svg polyline").length === 2)), T + "a map scrolled away goes back to the two drawn pieces");
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(600); await p.locator(F + '.cm-post [data-act="cmperson"]').first().click(); await p.waitForTimeout(1400); t(await p.locator(F + ".cm-map img.map-pic").count() > 0, T + "and on the friend's profile");
  await p.evaluate(() => document.querySelector('#tabbar [data-tab="activities"]').click()); await p.waitForTimeout(700); if (await p.locator(F + '[data-act="cmseg"][data-k="you"]').count()) await p.locator(F + '[data-act="cmseg"][data-k="you"]').click(); await p.waitForTimeout(1200);
  t(await p.evaluate(() => { const e = [...document.querySelectorAll('.pane:not(.off) .amap[data-map="own1"]')].pop(); let dots = 0; if (e && e._map) e._map.eachLayer(l => { if (l.getRadius) dots++; }); return dots; }) === 2, T + "your own map still has its start and finish");
  t(errs.length === 0, T + "no script errors", errs); await ctx.close();
}
{ let o = await open({}); t(o.osm() > 0 && await o.p.locator(card(1) + " .leaflet-tile-loaded").count() > 0 && /OpenStreetMap/.test(await o.p.locator(card(1)).innerText()), "web without Apple's map: the street map, credited"); t(!o.errs.length, "no script errors", o.errs); await o.ctx.close();
  o = await open({native: "fail", tiles: false}); await o.p.waitForTimeout(2600); t(await o.p.locator(card(1) + " > svg polyline").count() === 2, "offline: the two pieces on their own, as before"); t(!o.errs.length, "no script errors", o.errs); await o.ctx.close();
  o = await open({native: "ok", held: true}); await shot(o.p, "held"); t(await o.p.locator(F + ".cm-map[data-map], " + F + ".cm-map img.map-pic").count() === 0 && await o.p.locator(card(1) + " > svg polyline").count() === 2, "held: a member sees the drawing they see today"); await o.ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " friend map check(s) failed" : "friend maps: all checks pass"); process.exit(bad ? 1 : 0);
