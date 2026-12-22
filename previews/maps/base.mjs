// PREVIEW ONLY, never merged: map pictures. Made-up member, routes from Apple walking directions. Based on tests/route_colors.mjs.
// Part 1 checks the maths (api/track.mjs, HP.trackView, HP.lapView). Part 2 opens
// workouts in the app with a fake member and a mocked API: Garmin run, long run against the plan, ride, open-water swim, pool swim,
// treadmill, Apple Health, WHOOP, Oura, an older Garmin workout, a failed read, km, light and dark, small and big phones, big text.
// Apple Watch and runs tracked in Mileset with a route (Dec 21, second pass).
// No street tiles here (blank tile), nothing leaves the machine.
// Run: node tests/route_colors.mjs        SHOTS=<dir> also saves phone pictures.
import {chromium, webkit} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
import "../../plan.js";
import {packTrack, garminRows, stravaRows, TRACK_MAX, pointRows} from "../../api/track.mjs";
const HP = globalThis.HP, here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(process.env.ROOT || path.join(here, "../..")), SHOTS = process.env.SHOTS || "";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
function enc(pts){ let out = "", pl = 0, pg = 0; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [la, lg] of pts){ const a = Math.round(la * 1e5), g = Math.round(lg * 1e5); out += one(a - pl) + one(g - pg); pl = a; pg = g; } return out; }
const blob = (f, lat, lng, r, k) => { const a = f * 2 * Math.PI, w = 1 + .22 * Math.sin(3 * a + k) + .12 * Math.cos(5 * a); return [lat + r * .7 * w * Math.sin(a), lng + r * w * Math.cos(a)]; };
// test data, not a real workout: one point every 5 s, the speed (m/s), heart rate, height and watts given along the way (0 to 1)
function samples({mi, speed, hr, ele, watts, at = [38.889, -77.035, .012, 1], pause}){
  const out = [], end = mi * 1609.344; let d = 0, s = 0, clock = 1796900000;
  while (d < end){ const f = d / end, [la, ln] = typeof at === "function" ? at(f) : blob(f, ...at); out.push({latitudeInDegree: la, longitudeInDegree: ln, startTimeInSeconds: clock, timerDurationInSeconds: s, totalDistanceInMeters: d,
      ...(hr ? {heartRate: Math.round(hr(f))} : {}), ...(ele ? {elevationInMeters: ele(f)} : {}), ...(watts ? {powerInWatts: Math.round(watts(f))} : {})});
    if (pause && Math.abs(f - .5) < .002) clock += 300; clock += 5; s += 5; d += speed(f) * 5; }
  return out; }
const mph = p => 1609.344 / p;   // s/mi -> m/s
const step = (f, a) => a.find(x => f < x[0])[1];

const R = JSON.parse(fs.readFileSync(process.env.ROUTES, "utf8"));
function along(pts){ const c = [0]; for (let i = 1; i < pts.length; i++){ const [a, b] = pts[i - 1], [x, y] = pts[i]; c.push(c[i - 1] + Math.hypot((x - a) * 111320, (y - b) * 111320 * Math.cos(a * Math.PI / 180))); }
  const L = c[c.length - 1]; return {mi: L / 1609.344, at: f => { const d = f * L; let i = c.findIndex(x => x >= d); if (i < 1) i = 1; const u = (d - c[i - 1]) / ((c[i] - c[i - 1]) || 1); return [0, 1].map(k => pts[i - 1][k] + (pts[i][k] - pts[i - 1][k]) * u); }}; }
const R1 = along(R.mall), R2 = along(R.river);

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10", add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
// the plan's own latest long run and its easy range, so the test follows the plan rather than guessing it
const plan = HP.buildPlan(PROFILE, today) || HP.buildPlan(PROFILE), E = plan.P.E[0];
let longD = "", longMi = 0; for (let n = -1; n > -14 && !longD; n--){ const d = HP.dayOf(plan, add(today, n)), s = d && d.sessions.find(x => x.type === "long"); if (s){ longD = add(today, n); longMi = s.mi; } }
t(!!longD, "the test member has a long run on the plan (" + longD + ", " + longMi + " mi, easy range from " + HP.fmtPace(E) + ")");
// the shape our own app sends: [lat, lon, seconds, metres, metres up, bpm]
const own = (v, mi, hr) => Object.assign(v, {m: mi * 1609.344, pts: v.filter((_, i) => i % Math.ceil(v.length / 480) === 0).map(x => [x.latitudeInDegree, x.longitudeInDegree, Math.round(x.timerDurationInSeconds), Math.round(x.totalDistanceInMeters), x.elevationInMeters, hr ? Math.round(x.heartRate) : null])});
const T = {
  long: samples({mi: R1.mi, at: R1.at, speed: f => mph(E + step(f, [[.42, 22], [.55, -9], [.74, 14], [.9, -42], [2, 10]]) + 5 * Math.sin(f * 60)), hr: f => step(f, [[.42, 138], [.55, 149], [.74, 146], [.9, 172], [2, 152]]) + 3 * Math.sin(f * 40), ele: f => 18 + 34 * Math.max(0, Math.sin(f * 9)) + 10 * Math.sin(f * 25)}),
  ride: samples({mi: 22, speed: f => 8 + 1.6 * Math.sin(f * 11), hr: f => 128 + 22 * Math.sin(f * 7), ele: f => 40 + 90 * Math.max(0, Math.sin(f * 8)), watts: f => 185 + 60 * Math.sin(f * 11), at: [38.93, -77.12, .035, 2.2]}),
  swim: samples({mi: .93, speed: f => step(f, [[.4, 1.0], [.7, .92], [2, .82]]), at: [38.80, -77.03, .003, .6]}),
  watch: samples({mi: R2.mi, speed: f => mph(560 + 45 * Math.sin(f * 14)), hr: f => 150 + 16 * Math.sin(f * 12), ele: f => 30 + 20 * Math.sin(f * 9), at: R2.at}), phone: samples({mi: 3, speed: f => mph(590 + 40 * Math.sin(f * 10)), ele: f => 30 + 12 * Math.sin(f * 9), at: [38.90, -77.00, .008, .4]})};
T.watch = own(T.watch, R2.mi, 1); T.phone = own(T.phone, 3, 0);
const tr = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, packTrack(v.pts ? pointRows(v.pts, v.m) : garminRows(v), enc)]));
const id = n => String(n).padStart(20, "0"), A = (n, source, date, type, name, mi, minutes, x) => ({id: id(n), source, ext_id: source === "strava" ? "9" + n : "g" + n, date, start_local: date + "T07:1" + n % 10, type, name, mi, minutes, avg_hr: 148, max_hr: 176, ...x});
const mins = s => +(s[s.length - 1].timerDurationInSeconds / 60).toFixed(1), W = longD >= add(today, -1) ? -3 : -1;
const ACTS0 = [
  A(1, "garmin", longD, "run", "Long run", +R1.mi.toFixed(2), mins(T.long), {poly: tr.long.p, trk: 1, laps: Array.from({length: Math.floor(longMi)}, (_, i) => [1609, E + (i > 6 ? -30 : 12), 145])}),
  A(2, "strava", add(today, W), "bike", "River ride", 22, mins(T.ride), {poly: tr.ride.p}),
  A(3, "garmin", add(today, -4), "swim", "Open water swim", .93, mins(T.swim), {poly: tr.swim.p, trk: 1}),
  A(4, "garmin", add(today, -5), "swim", "Pool swim", .497, 16.7, {laps: [[100, 118, 124], [100, 121, 131], [100, 124, 138], [100, 129, 146], [100, 131, 151], [100, 126, 149], [100, 119, 156], [100, 134, 158]]}),
  A(5, "garmin", add(today, -6), "run", "Treadmill run", 5, 44, {laps: [[1609, 560, 134], [1609, 548, 141], [1609, 530, 150], [1609, 505, 163], [1609, 497, 171]]}),
  A(6, "apple", add(today, -7), "run", "Apple Watch treadmill", 3, 27, {}), A(7, "whoop", add(today, -7), "bike", "WHOOP ride", 0, 40, {}), A(8, "oura", add(today, -8), "run", "Oura run", 3, 28, {}),
  A(9, "garmin", add(today, -9), "run", "Older Garmin run", 5, 45, {poly: enc(Array.from({length: 60}, (_, i) => blob(i / 59, 38.889, -77.035, .01, 1)))}),
  A(10, "strava", add(today, -10), "run", "Strava can't answer", 5, 45, {poly: enc(Array.from({length: 60}, (_, i) => blob(i / 59, 38.889, -77.035, .01, 2)))}),
  A(11, "garmin", add(today, -11), "bike", "Trainer ride", 15, 45, {laps: [[8000, 960, 130], [8000, 840, 152], [8000, 900, 145]]}),
  A(12, "apple", add(today, -24), "run", "Apple Watch run", 5, mins(T.watch), {poly: tr.watch.p, trk: 1}), A(13, "manual", add(today, -25), "run", "Easy run", 3, mins(T.phone), {ext_id: undefined, poly: tr.phone.p, trk: 1})];
const TRK = {[id(1)]: tr.long, [id(2)]: tr.ride, [id(3)]: tr.swim, [id(12)]: tr.watch, [id(13)]: tr.phone};
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const ACTS = [ACTS0[0], {...ACTS0.find(a => a.id === id(12)), date: add(longD, -2), start_local: add(longD, -2) + "T06:48", name: "Easy run", source: "garmin", mi: +R2.mi.toFixed(2)}];
let ME; const SPY = ';(function(){L.Map.mergeOptions({fadeAnimation:false});var m=L.map;window.__maps=[];L.map=function(){var x=m.apply(L,arguments);window.__maps.push(x);return x};})();';
const b = await (process.env.WK ? webkit : chromium).launch(process.env.WK ? {} : {args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]});
async function open({site = ORIGIN, width = 393, height = 852, theme = "dark", scale = 1, dsf = 1, metric = false, reduced = false} = {}){
  const ctx = await b.newContext({serviceWorkers: "block", viewport: {width, height}, isMobile: true, hasTouch: true, deviceScaleFactor: dsf, timezoneId: "America/New_York", locale: "en-US", reducedMotion: reduced ? "reduce" : "no-preference"});
  await (site === ORIGIN ? ctx.clock.setFixedTime(new Date(NOW)) : ctx.clock.install({time: new Date(NOW)}));
  await ctx.addInitScript(([theme, scale, ids, metric]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-actpop", JSON.stringify(ids)); } catch(e){}
    if (scale !== 1) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * scale) + "px"; }); }, [theme, scale, ACTS.map(a => a.id), metric]);
  const p = await ctx.newPage(), errs = [], asked = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS})); if (!process.env.LIVE) await p.route(/tile\.openstreetmap/, r => r.fulfill({contentType: "image/png", body: TILE}));
  await p.route(/vendor\/leaflet\.js/, r => r.fulfill({contentType: "text/javascript", body: fs.readFileSync(path.join(root, "vendor/leaflet.js"), "utf8") + "\n" + SPY}));
  await p.route(/fonts\.gstatic|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const me = ME = {user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -40)}, profile: PROFILE, activities: ACTS, lifts: [], done: [], features: {ask: true}, strava: {available: true, connected: true, last_sync: NOW}, garmin: {available: true, connected: true}, push: {key: "x", devices: 0},
    settings: {tz: "America/New_York", run_time: "07:00", hr_max: 188, ...(metric ? {units_pref: "metric"} : {})}};
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()), m = u.pathname.match(/^\/api\/activity\/(\d+)\/track$/);
    if (m){ asked.push(m[1]); if (m[1] === id(10)) return r.fulfill({status: 502, json: {error: "busy"}}); return r.fulfill({json: {track: process.env.PLAIN ? null : TRK[m[1]] || null}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: me}); return r.fulfill({json: {ok: true}}); });
  if (site !== ORIGIN) await p.route(u => u.origin === site, r => { const u = new URL(r.request().url()), f = path.join(root, u.pathname === "/" ? "index.html" : u.pathname); return fs.existsSync(f) ? r.fulfill({contentType: types[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f)}) : r.fulfill({status: 404, body: ""}); });
  const net = []; p.on("response", r => { const u = new URL(r.url()); if (/apple/.test(u.hostname)) net.push(r.status() + " " + u.hostname + u.pathname.slice(0, 50)); }); p.on("console", m => { if (/mapkit/i.test(m.text())) net.push("console " + m.text().slice(0, 200)); });
  await p.goto(site + "/"); await p.waitForTimeout(1200); await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(500);
  const go = async n => { if (await p.locator(".rcf").count()) await p.locator(".rcf .rc-x").click(); await p.evaluate(() => { const x = document.querySelector('.tabbar [data-tab="today"]'); x.click(); }); await p.waitForTimeout(250); await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(250);
    if (!await p.locator('.a6[data-id="' + id(n) + '"]').count()){ const bk = p.locator('[data-act="actback"]'); if (await bk.count()) await bk.first().click(); await p.waitForTimeout(250); }
    await p.evaluate(i => { const c = document.querySelector('.a6[data-id="' + i + '"]'), x = c.querySelector('[data-act="act"],[data-act="actsel"],[data-act="actopen"]') || c; x.click(); }, id(n)); await p.waitForTimeout(900); };
  return {p, ctx, errs, asked, go, net};
}

export const meOf = () => ME; export const DATA = {TRK, ACTS, NOW};
export {open, b, srv, id, E, longMi, R1, R2};
