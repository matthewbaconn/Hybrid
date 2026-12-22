// Colored route maps (Dec 21, 2026, option A). Part 1 checks the maths (api/track.mjs, HP.trackView, HP.lapView). Part 2 opens
// workouts in the app with a fake member and a mocked API: Garmin run, long run against the plan, ride, open-water swim, pool swim,
// treadmill, Apple Health, WHOOP, Oura, an older Garmin workout, a failed read, km, light and dark, small and big phones, big text.
// Apple Watch and runs tracked in Mileset with a route (Dec 21, second pass).
// No street tiles here (blank tile), nothing leaves the machine.
// Run: node tests/route_colors.mjs        SHOTS=<dir> also saves phone pictures.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
import "../plan.js";
import {packTrack, garminRows, stravaRows, TRACK_MAX, pointRows} from "../api/track.mjs";
const HP = globalThis.HP, here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(process.env.ROOT || path.join(here, "..")), SHOTS = process.env.SHOTS || "";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
function enc(pts){ let out = "", pl = 0, pg = 0; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [la, lg] of pts){ const a = Math.round(la * 1e5), g = Math.round(lg * 1e5); out += one(a - pl) + one(g - pg); pl = a; pg = g; } return out; }
const blob = (f, lat, lng, r, k) => { const a = f * 2 * Math.PI, w = 1 + .22 * Math.sin(3 * a + k) + .12 * Math.cos(5 * a); return [lat + r * .7 * w * Math.sin(a), lng + r * w * Math.cos(a)]; };
// test data, not a real workout: one point every 5 s, the speed (m/s), heart rate, height and watts given along the way (0 to 1)
function samples({mi, speed, hr, ele, watts, at = [38.889, -77.035, .012, 1], pause}){
  const out = [], end = mi * 1609.344; let d = 0, s = 0, clock = 1796900000;
  while (d < end){ const f = d / end, [la, ln] = blob(f, ...at); out.push({latitudeInDegree: la, longitudeInDegree: ln, startTimeInSeconds: clock, timerDurationInSeconds: s, totalDistanceInMeters: d,
      ...(hr ? {heartRate: Math.round(hr(f))} : {}), ...(ele ? {elevationInMeters: ele(f)} : {}), ...(watts ? {powerInWatts: Math.round(watts(f))} : {})});
    if (pause && Math.abs(f - .5) < .002) clock += 300; clock += 5; s += 5; d += speed(f) * 5; }
  return out; }
const mph = p => 1609.344 / p;   // s/mi -> m/s
const step = (f, a) => a.find(x => f < x[0])[1];

/* ---- 1. the maths ---- */
{
  const S = samples({mi: 6, speed: f => mph(step(f, [[.5, 560], [.7, 530], [2, 480]])), hr: f => 130 + 40 * f, ele: f => 20 + 60 * Math.sin(f * Math.PI)});
  const k = packTrack(garminRows(S), enc);
  t(k && k.t.length <= TRACK_MAX && k.t.length > 400, "a 6 mile run is thinned to at most " + TRACK_MAX + " points (" + k.t.length + ")");
  t(k.t[0] === 0 && k.d[0] === 0 && Math.abs(k.d[k.d.length - 1] - 6 * 1609) < 40, "it starts at 0 and keeps the full distance");
  t(k.h && k.e && !k.w, "heart rate and hills are kept, power isn't made up");
  t(JSON.stringify(k).length < 16000, "one workout's points stay small (" + JSON.stringify(k).length + " bytes)");
  const v = HP.trackView(k, "pace", {type: "run", easy: 544});
  t(v.vs === "plan" && v.runs.map(r => r.k).join() === "0,1,2", "easy range 9:04: 9:20 is green, 8:50 yellow, 8:00 red (" + v.runs.map(r => r.k) + ")");
  t(Math.abs(v.d[v.runs[0].b] / v.d[v.d.length - 1] - .5) < .02 && Math.abs(v.d[v.runs[1].b] / v.d[v.d.length - 1] - .7) < .02, "each colour starts where the pace changed");
  const o = HP.trackView(k, "pace", {type: "run"}); t(o.vs === "own" && o.runs[0].k === 2 && o.runs[o.runs.length - 1].k === 0, "with no plan range, faster than its own average is green and slower is red");
  const steady = packTrack(garminRows(samples({mi: 4, speed: f => mph(540 + 6 * Math.sin(f * 90))})), enc);
  t(HP.trackView(steady, "pace", {type: "run"}).runs.length === 1, "a steady run is one colour, not confetti");
  t(HP.trackView(steady, "pace", {type: "run", easy: 530}).cls.every(c => c === 0), "slower than the easy range is never red");
  const z = HP.zonesFrom({hr_max: 190}, 30), h = HP.trackView(k, "hr", {type: "run", zones: z});
  t(h && h.lim[0] === z.z[2][0] && h.lim[1] === z.z[3][0] && h.cls[h.cls.length - 1] === 2, "heart rate cut-offs are the member's own zones (" + h.lim + ")");
  t(!HP.trackView(k, "hr", {type: "run"}) && !HP.trackKinds(k, "run", null).includes("hr"), "no zones, no heart rate colours");
  t(HP.trackKinds(k, "run", z).join() === "pace,hr,hills" && HP.trackKinds(k, "swim", z).join() === "pace,hr", "choices follow the data, no hills for a swim");
  const p = garminRows(samples({mi: 3, speed: () => 3, pause: true})); t(HP.trackView(packTrack(p, enc), "pace", {type: "run"}).runs.length === 1, "a 5 minute pause doesn't count as slow");
  t(packTrack(garminRows([]), enc) === null && packTrack(garminRows(S.map(({latitudeInDegree, ...x}) => x)), enc) === null, "no samples or no GPS: no track");
  const st = {latlng: {data: S.map(x => [x.latitudeInDegree, x.longitudeInDegree])}, time: {data: S.map(x => x.timerDurationInSeconds)}, distance: {data: S.map(x => x.totalDistanceInMeters)}, watts: {data: S.map(() => 200)}};
  t(!packTrack(stravaRows(st, false), enc).w && packTrack(stravaRows(st, true), enc).w.length > 0, "Strava's estimated watts are left out, a power meter's are used");
  t(stravaRows({time: st.time}, false).length === 0, "Strava streams without a route: nothing");
  const L = HP.lapView([[1609, 540, 140], [1609, 500, 150], [1609, 560, 165]], "pace", {easy: 544}); t(L.cls.join() === "1,2,0", "laps use the same cut-offs (" + L.cls + ")");
  t(HP.lapView([[1609, 540]], "pace", {}) === null && HP.lapView([[400, 100], [400, 102]], "hr", {zones: z}) === null, "one lap, or laps without heart rate: no bars");
}

/* ---- 2. the app ---- */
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
  long: samples({mi: longMi, speed: f => mph(E + step(f, [[.42, 22], [.55, -9], [.74, 14], [.9, -42], [2, 10]]) + 5 * Math.sin(f * 60)), hr: f => step(f, [[.42, 138], [.55, 149], [.74, 146], [.9, 172], [2, 152]]) + 3 * Math.sin(f * 40), ele: f => 18 + 34 * Math.max(0, Math.sin(f * 9)) + 10 * Math.sin(f * 25)}),
  ride: samples({mi: 22, speed: f => 8 + 1.6 * Math.sin(f * 11), hr: f => 128 + 22 * Math.sin(f * 7), ele: f => 40 + 90 * Math.max(0, Math.sin(f * 8)), watts: f => 185 + 60 * Math.sin(f * 11), at: [38.93, -77.12, .035, 2.2]}),
  swim: samples({mi: .93, speed: f => step(f, [[.4, 1.0], [.7, .92], [2, .82]]), at: [38.80, -77.03, .003, .6]}),
  watch: samples({mi: 5, speed: f => mph(560 + 45 * Math.sin(f * 14)), hr: f => 150 + 16 * Math.sin(f * 12), ele: f => 30 + 20 * Math.sin(f * 9), at: [38.95, -77.05, .01, 1.1]}), phone: samples({mi: 3, speed: f => mph(590 + 40 * Math.sin(f * 10)), ele: f => 30 + 12 * Math.sin(f * 9), at: [38.90, -77.00, .008, .4]})};
T.watch = own(T.watch, 5, 1); T.phone = own(T.phone, 3, 0);
const tr = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, packTrack(v.pts ? pointRows(v.pts, v.m) : garminRows(v), enc)]));
const id = n => String(n).padStart(20, "0"), A = (n, source, date, type, name, mi, minutes, x) => ({id: id(n), source, ext_id: source === "strava" ? "9" + n : "g" + n, date, start_local: date + "T07:1" + n % 10, type, name, mi, minutes, avg_hr: 148, max_hr: 176, ...x});
const mins = s => +(s[s.length - 1].timerDurationInSeconds / 60).toFixed(1), W = longD >= add(today, -1) ? -3 : -1;
const ACTS = [
  A(1, "garmin", longD, "run", "Long run", longMi, mins(T.long), {poly: tr.long.p, trk: 1, laps: Array.from({length: Math.floor(longMi)}, (_, i) => [1609, E + (i > 6 ? -30 : 12), 145])}),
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
const b = await chromium.launch();
async function open({width = 393, height = 852, theme = "dark", scale = 1, dsf = 1, metric = false, reduced = false} = {}){
  const ctx = await b.newContext({viewport: {width, height}, isMobile: true, hasTouch: true, deviceScaleFactor: dsf, timezoneId: "America/New_York", locale: "en-US", reducedMotion: reduced ? "reduce" : "no-preference"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([theme, scale, ids, metric]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-actpop", JSON.stringify(ids)); } catch(e){}
    if (scale !== 1) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * scale) + "px"; }); }, [theme, scale, ACTS.map(a => a.id), metric]);
  const p = await ctx.newPage(), errs = [], asked = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS})); await p.route(/tile\.openstreetmap/, r => r.fulfill({contentType: "image/png", body: TILE}));
  await p.route(/fonts\.gstatic|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const me = {user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -40)}, profile: PROFILE, activities: ACTS, lifts: [], done: [], features: {ask: true}, strava: {available: true, connected: true, last_sync: NOW}, garmin: {available: true, connected: true}, push: {key: "x", devices: 0},
    settings: {tz: "America/New_York", run_time: "07:00", hr_max: 188, ...(metric ? {units_pref: "metric"} : {})}};
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()), m = u.pathname.match(/^\/api\/activity\/(\d+)\/track$/);
    if (m){ asked.push(m[1]); if (m[1] === id(10)) return r.fulfill({status: 502, json: {error: "busy"}}); return r.fulfill({json: {track: TRK[m[1]] || null}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: me}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1200); await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(500);
  const go = async n => { if (await p.locator(".rcf").count()) await p.locator(".rcf .rc-x").click(); await p.evaluate(() => { const x = document.querySelector('.tabbar [data-tab="today"]'); x.click(); }); await p.waitForTimeout(250); await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(250);
    if (!await p.locator('.a6[data-id="' + id(n) + '"]').count()){ const bk = p.locator('[data-act="actback"]'); if (await bk.count()) await bk.first().click(); await p.waitForTimeout(250); }
    await p.evaluate(i => { const c = document.querySelector('.a6[data-id="' + i + '"]'), x = c.querySelector('[data-act="act"],[data-act="actsel"],[data-act="actopen"]') || c; x.click(); }, id(n)); await p.waitForTimeout(900); };
  return {p, ctx, errs, asked, go};
}
const fits = p => p.evaluate(() => { const w = document.documentElement.clientWidth, o = []; if (document.documentElement.scrollWidth > w) o.push("page " + document.documentElement.scrollWidth);
  document.querySelectorAll(".rc *, .rcf *").forEach(e => { if (e.closest(".leaflet-container,svg")) return; const r = e.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1)) o.push(e.className + " " + Math.round(r.right)); if (e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") o.push("cut " + e.textContent); }); return o; });
const press = p => p.locator('.rc .rc-p button').evaluateAll(b => b.map(x => x.textContent + (x.getAttribute("aria-pressed") === "true" ? "*" : "")).join());
const shot = async (p, n, sel) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); if (sel) await p.locator(sel).first().evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130)); await p.waitForTimeout(250); await p.screenshot({path: path.join(SHOTS, n + ".png")}); } };
const dsf = SHOTS ? 2 : 1;
async function screens(theme){
  const {p, ctx, errs, asked, go} = await open({theme, dsf});
  t(asked.length === 0 && await p.locator(".rc").count() === 0, theme + ": the feed reads no track and keeps the plain route");
  await go(1); t(await press(p) === "Pace*,Heart rate,Hills", theme + ": a Garmin run has Pace, Heart rate and Hills (" + await press(p) + ")");
  let k = await p.innerText(".rc-k"); t(/against your plan's easy range/.test(k) && k.includes(HP.fmtPace(E) + " or slower") && k.includes("under " + HP.fmtPace(E - 20)), theme + ": the long run is judged against the plan (" + k.replace(/\s+/g, " ") + ")");
  const n = q => p.locator(".rc-map " + q).count(); t(await n(".rc-s0") > 0 && await n(".rc-s1") > 0 && await n(".rc-s2") > 0 && await n(".rc-tick") === await n(".rc-s2"), theme + ": the map draws green, yellow and red, and every red stretch has ticks");
  t(await p.evaluate(() => getComputedStyle(document.querySelector(".rc-map .rc-s0")).stroke) === "rgb(48, 209, 88)" , theme + ": green is the locked stat green");
  t(await p.evaluate(() => getComputedStyle(document.querySelector(".rc-map .rc-s2")).stroke) === "rgb(255, 45, 45)", theme + ": too fast is a true red, not orange");
  t(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--rc-ol").trim().toUpperCase()) === "#090A0D" && await p.evaluate(() => getComputedStyle(document.querySelector(".rc-map .rc-tick")).stroke) === "rgb(9, 10, 13)", theme + ": the ticks and outline are Night, " + await p.evaluate(() => getComputedStyle(document.querySelector(".rc-map .rc-tick")).stroke));
  t((await fits(p)).length === 0, theme + ": nothing sticks out " + await fits(p)); await shot(p, "run-pace-" + theme, ".rc");
  await p.locator('.rc [data-k="hr"]').click(); await p.waitForTimeout(200); k = await p.innerText(".rc-k"); t(/against your zones/.test(k) && (await press(p)).includes("Heart rate*"), theme + ": Heart rate recolours it, against zones"); await shot(p, "run-hr-" + theme, ".rc");
  await p.locator('.rc [data-k="hills"]').click(); t(/How steep/.test(await p.innerText(".rc-k")), theme + ": Hills");
  t(asked.length === 1, theme + ": switching asks the server nothing more"); await p.locator('.rc [data-k="pace"]').click();
  // full screen
  await p.locator(".rc .rc-x").click(); await p.waitForTimeout(700); t(await p.locator(".rcf .leaflet-container, .rcf-m.leaflet-container").count() > 0 && await p.locator(".rcf-mk").count() >= 3, theme + ": full screen has its own map with mile dots (" + await p.locator(".rcf-mk").count() + ")");
  t((await fits(p)).length === 0, theme + ": full screen fits " + await fits(p)); await shot(p, "run-full-" + theme);
  const v0 = await p.innerText(".rcf-v"), bx = await p.locator(".rcf-c").boundingBox(); await p.mouse.move(bx.x + 40, bx.y + 40); await p.mouse.down(); await p.mouse.move(bx.x + 90, bx.y + 40, {steps: 4}); await p.mouse.up();
  const v1 = await p.innerText(".rcf-v"); t(v0 !== v1 && /at mile \d+\.\d/.test(v1) && /bpm/.test(v1), theme + ": dragging the chart reads that spot (" + v1.replace(/\s+/g, " ") + ")");
  await p.locator(".rcf-c").focus(); await p.keyboard.press("End"); t(+(await p.getAttribute(".rcf-c", "aria-valuenow")) === +(await p.getAttribute(".rcf-c", "aria-valuemax")), theme + ": the keyboard moves it too");
  await p.locator('.rcf [data-k="hr"]').click(); t((await press(p)).includes("Heart rate*") && /bpm/.test(await p.innerText(".rcf-v b")), theme + ": switching there switches the workout behind it");
  await p.locator(".rcf .rc-x").click(); await p.waitForTimeout(500); t(await p.locator(".rcf").count() === 0, theme + ": Close closes it");
  await go(2); t(await press(p) === "Speed*,Heart rate,Hills,Power", theme + ": a Strava ride with a power meter has Speed, Heart rate, Hills, Power (" + await press(p) + ")"); t((await fits(p)).length === 0, theme + ": four choices fit " + await fits(p)); await shot(p, "ride-" + theme, ".rc");
  await p.locator('.rc [data-k="power"]').click(); t(/Power in watts/.test(await p.innerText(".rc-k")), theme + ": Power");
  await go(3); t(/\/100 yd/.test(await p.innerText(".rc-k")) && await press(p) === "Pace*", theme + ": an open-water swim is per 100 yd (" + (await p.innerText(".rc-k")).replace(/\s+/g, " ") + ")"); await shot(p, "swim-" + theme, ".rc");
  await p.locator(".rc .rc-x").click(); await p.waitForTimeout(500); t(/at [\d,]+ yd/.test(await p.innerText(".rcf-v")), theme + ": the swim's chart is in yards"); await shot(p, "swim-full-" + theme);
  await go(4); t(await p.locator(".rc-l > div").count() === 9 && await p.locator(".amap.big").count() === 0 && await press(p) === "Pace*,Heart rate", theme + ": a pool swim has lap bars and no map"); t((await fits(p)).length === 0, theme + ": pool bars fit " + await fits(p)); await shot(p, "pool-" + theme, ".rc");
  await p.locator('.rc [data-k="hr"]').click(); t(/zones/.test(await p.innerText(".rc-k")), theme + ": pool bars by heart rate");
  await go(5); t(await p.locator(".rc-l > div").count() === 6 && await p.getByText("Lap distances").count() === 1 && await p.getByText("Splits", {exact: true}).count() === 0, theme + ": a treadmill run has bars, its lap distances, and no second splits card"); await shot(p, "treadmill-" + theme, ".rc");
  await go(11); t(await p.locator(".rc-l > div").count() === 4 && (await press(p)).startsWith("Speed*"), theme + ": a trainer ride has speed bars");
  for (const [i, w] of [[6, "Apple Health"], [7, "WHOOP"], [8, "Oura"]]){ await go(i); t(await p.locator(".rc, .amap.big").count() === 0 && !/route|map/i.test(await p.locator("#app").innerText().then(x => x.split("\n").filter(l => /color|colour/i.test(l)).join())), theme + ": " + w + " has no map, no colours and no empty box"); }
  await go(12); t(await press(p) === "Pace*,Heart rate,Hills" && /· Apple Health/.test(await p.innerText(".adet-h")), theme + ": an Apple Watch run has a colored map (" + await press(p) + ")"); await shot(p, "apple-" + theme, ".rc");
  await go(13); t(await press(p) === "Pace*,Hills" && /· Tracked in Mileset/.test(await p.innerText(".adet-h")), theme + ": a run tracked in Mileset has a colored map, without heart rate (" + await press(p) + ")"); await shot(p, "phone-" + theme, ".rc");
  await go(9); t(await p.locator(".rc").count() === 0 && await p.locator(".amap.big").count() === 1 && !asked.includes(id(9)), theme + ": an older Garmin run keeps its plain route"); await shot(p, "older-" + theme, ".amap.big");
  await go(10); t(await p.locator(".rc").count() === 0 && await p.locator(".amap.big").count() === 1, theme + ": when Strava can't answer, the plain route stays and no empty space is left");
  t(errs.length === 0, theme + ": no script errors " + errs.join(" | ")); await ctx.close();
}
async function size([w, scale, h]){ for (const n of [1, 2, 4]){
  const {p, ctx, errs, go} = await open({width: w, height: h, scale, reduced: true}); await go(n); const f1 = await fits(p); let f2 = [];
  if (n < 3){ await p.locator(".rc .rc-x").click(); await p.waitForTimeout(400); f2 = await fits(p); const m = await p.locator(".rcf-m").boundingBox(); if (m.height < 110) f2.push("map only " + m.height); if (n === 1) await shot(p, "full-" + w + "-x" + scale); }
  t(!f1.length && !f2.length && !errs.length, w + " wide, text x" + scale + ", workout " + n + " fits " + f1 + f2 + errs); await ctx.close(); } }
async function km(){ const {p, ctx, go} = await open({metric: true}); await go(1); const k = await p.innerText(".rc-k"); t(/\/km/.test(k) && k.includes(HP.fmtPace(E / 1.609344)), "kilometres: the key is per km (" + k.replace(/\s+/g, " ") + ")"); await p.locator(".rc .rc-x").click(); await p.waitForTimeout(400); t(/at km/.test(await p.innerText(".rcf-v")), "kilometres in full screen");
  await go(3); t(/\/100 m/.test(await p.innerText(".rc-k")), "metric swim is per 100 m"); await ctx.close(); }
await Promise.all([screens("dark"), screens("light"), km(), ...[[320, 1, 568], [430, 1, 932], [393, 1.75, 852]].map(size)]);
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
