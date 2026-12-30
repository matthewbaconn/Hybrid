// Sleep stages on Recovery (Dec 21, Build 11). A fake member on a fixed day (Thursday Dec 10, 2026, 9am ET), a mocked API, no network.
//   1 Garmin night with stages: the card shows hours asleep, awake time, one bar with deep / REM / light, a plain list with
//     time and percent, the source line and Garmin's attribution; no chip, no NaN; 16px card; the bar's parts add up to 100%
//   2 the bar's colors come from the ink token (dark: Bone, light: Night), never red or a status color
//   3 an Oura night with stages says "From your Oura"
//   4 a night without stages (Apple Health, or a tracker that sent none) shows no stages card at all
//   5 a partial set (REM missing) shows no card: nothing is guessed
//   6 fits at 320 and 430 wide, dark and light
// Run: node tests/sleep_stages.mjs   (SHOTS=<dir> for pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -60)};
const HALF = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
// 8 weeks of runs (easy ones at 9:00/mi, a faster one each week) and a lift each week
const ACTS = []; let n = 0;
for (let w = 0; w < 8; w++) for (const [o, mi, pace] of [[0, 5, 9.6], [2, 6, 7.2], [5, 9, 9.8]]){ const d = add(today, -56 + w * 7 + o); if (d > today) continue; ACTS.push({id: "r" + (++n), source: "garmin", date: d, type: "run", name: "Run", mi, minutes: Math.round(mi * pace), avg_hr: null}); }
for (let w = 0; w < 8; w++){ const d = add(today, -55 + w * 7); if (d <= today) ACTS.push({id: "l" + (++n), source: "garmin", date: d, type: "lift", name: "Strength", mi: 0, minutes: 45}); }
const LIFTS = []; for (let w = 0; w < 6; w++){ const d = add(today, -40 + w * 7); LIFTS.push({date: d, ex: "Back squat", weight: 100 + w * 5, reps: 8, sets: 3}, {date: d, ex: "Bench press", weight: 80 + w * 2.5, reps: 6, sets: 3}); }
LIFTS.push({date: add(today, -1), ex: "Back squat", weight: 125, reps: 8, sets: 4});
const health = (src, o = {}) => Array.from({length: 15}, (_, i) => { const d = add(today, i - 14), last = i === 14;
  return {date: d, source: src, sleep_h: d === add(today, -2) ? 6.4 : 7.4, sleep_score: last ? 84 : 78, hrv: last ? (o.hrv || 62) : 54 + (i % 3), rhr: last ? (o.rhr || 51) : 53 + (i % 2), steps: 8000, active_cal: 400,
    bb: src === "garmin" ? 72 : null, stress: src === "garmin" ? 28 : null, recovery: src === "whoop" ? 71 : null, ...(last && o.stages ? o.stages : {})}; });
const me = (o = {}) => ({user: USER, profile: o.profile || HALF, activities: o.acts || ACTS, done: [], features: {}, strava: {available: true, connected: false},
  garmin: {available: true, connected: o.src === "garmin"}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"},
  health: o.src ? health(o.src, o) : [], lifts: o.lifts || LIFTS, checkins: []});

let fails = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) fails++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, seg]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th); if (seg) localStorage.setItem("hy-progseg", seg);
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, [o.theme || "dark", o.seg || ""]);
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const body = me(o);
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/me") return r.fulfill({json: body}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1300);
  await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); document.querySelector('#tabbar [data-tab="training"]').click(); });
  await p.waitForTimeout(600);
  return {ctx, p, errs};
}
const txt = (p, s) => p.evaluate(s => { const e = s === ".view" ? [...document.querySelectorAll(".view")].filter(v => v.offsetParent).sort((a, b) => b.innerText.length - a.innerText.length)[0] : [...document.querySelectorAll(s)].find(v => v.offsetParent) || document.querySelector(s); return e ? e.innerText.replace(/\s+/g, " ").trim() : null; }, s);
const seg = async (p, k) => { await p.click('.pa-seg [data-tab2="' + k + '"]'); await p.waitForTimeout(500); };
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); };
const drv = p => p.evaluate(() => [...document.querySelectorAll(".pa-drs .pa-dr:not(.pa-fr)")].map(r => { const c = r.querySelector(".pa-chip"); return {t: r.innerText.replace(/\s+/g, " "), k: c ? c.className.replace("pa-chip ", "") : "", bar: r.querySelector(".pa-tb u").className}; }));
const chips = p => p.evaluate(() => [...document.querySelectorAll(".view .pa-chip")].map(e => [e.textContent, e.className]));
const junk = p => p.evaluate(() => { const v = [...document.querySelectorAll(".view")].filter(v => v.offsetParent).sort((a, b) => b.innerText.length - a.innerText.length)[0], s = v ? v.innerText : ""; return (s.match(/NaN|undefined|Infinity|null\b|--/g) || []).join(","); });

const ST = {deep_m: 92, rem_m: 104, light_m: 248, awake_m: 18};
const card = p => p.evaluate(() => { const c = document.querySelector(".view .pa-stg"); if (!c || !c.offsetParent) return null;
  const bar = [...c.querySelectorAll(".pa-stbar u")].map(u => ({k: u.className, w: parseFloat(u.style.width), bg: getComputedStyle(u).backgroundColor}));
  const r = c.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  return {t: c.innerText.replace(/\s+/g, " "), bar, chips: c.querySelectorAll(".pa-chip").length, rad: getComputedStyle(c).borderRadius, attr: !!c.querySelector("h3 .gby"),
    fit: r.left >= 0 && r.right <= vw + .5 && c.scrollWidth <= c.clientWidth + 1, aria: (c.querySelector(".pa-stbar") || {}).getAttribute ? c.querySelector(".pa-stbar").getAttribute("aria-label") : ""}; });
// 1 + 2 Garmin, dark
{ const {ctx, p, errs} = await open({src: "garmin", seg: "recovery", stages: ST});
  const C = await card(p);
  t(!!C, "a Garmin night with stages shows the Sleep stages card");
  t(C && /Sleep stages last night/.test(C.t) && /7h 24m asleep · 18m awake/.test(C.t), "hours asleep (deep + REM + light) and awake time", C && C.t);
  t(C && /Deep 1h 32m 21%/.test(C.t) && /REM 1h 44m 23%/.test(C.t) && /Light 4h 8m 56%/.test(C.t), "deep, REM and light with time and percent", C && C.t);
  t(C && /last night · Garmin/.test(C.t) && C.attr && !/device-sourced/.test(C.t), "names Garmin by the heading", C && C.t);
  t(C && C.chips === 0 && C.rad === "16px", "no chip, 16px card", C && C.chips + " " + C.rad);
  t(C && C.bar.length === 3 && Math.abs(C.bar.reduce((s, x) => s + x.w, 0) - 100) < .5, "one bar in three parts that add up to 100%", C && JSON.stringify(C.bar));
  t(C && /246, 242, 235/.test(C.bar[0].bg) && C.bar.every(x => !/168, 31, 35|240, 78, 83|48, 209, 88|255, 214, 10|255, 69, 58/.test(x.bg)), "bar colors come from Bone (dark), never red or a status color", C && C.bar.map(x => x.bg).join(" ; "));
  t(C && /Deep 1h 32m, 21%/.test(C.aria), "the bar reads out for VoiceOver", C && C.aria);
  const order = await p.evaluate(() => [...document.querySelectorAll(".view .pa-card")].filter(c => c.offsetParent).map(c => (c.querySelector("h3") || {}).textContent || "").filter(Boolean));
  const si = order.findIndex(x => /^Sleep 7/.test(x)), gi = order.findIndex(x => /^Sleep stages/.test(x));
  t(si >= 0 && gi === si + 1, "it sits right under the 7-night sleep chart", order.join(" | "));
  t(C && C.fit, "fits the screen at 393");
  t(!(await junk(p)), "nothing reads NaN, undefined or --", await junk(p));
  await p.evaluate(() => document.querySelector(".view .pa-stg").scrollIntoView({block: "center"})); await p.waitForTimeout(200);
  if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, "sleep-stages-dark-393.png")}); await (await p.$(".view .pa-stg")).screenshot({path: path.join(SHOTS, "sleep-stages-card-dark.png")}); }
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }
// 2 light mode
{ const {ctx, p, errs} = await open({src: "garmin", seg: "recovery", stages: ST, theme: "light"});
  const C = await card(p);
  const ink = await p.evaluate(() => { const e = document.createElement("i"); e.style.color = "var(--pa-ink)"; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; });
  t(C && C.bar[0].bg === ink && !/246, 242, 235/.test(ink), "light mode: deep uses the dark ink token, not Bone", C && C.bar.map(x => x.bg).join(" ; ") + " ink " + ink);
  await p.evaluate(() => document.querySelector(".view .pa-stg").scrollIntoView({block: "center"})); await p.waitForTimeout(200);
  if (SHOTS){ await p.screenshot({path: path.join(SHOTS, "sleep-stages-light-393.png")}); await (await p.$(".view .pa-stg")).screenshot({path: path.join(SHOTS, "sleep-stages-card-light.png")}); }
  t(!errs.length, "no page errors (light)", errs.join(" | "));
  await ctx.close(); }
// 3 Oura
{ const {ctx, p} = await open({src: "oura", seg: "recovery", stages: {deep_m: 80, rem_m: 110, light_m: 250, awake_m: 0}});
  const C = await card(p);
  t(C && /From your Oura\./.test(C.t) && !C.attr && /7h 20m asleep/.test(C.t) && !/awake/.test(C.t), "Oura: its own source line, no Garmin attribution, no awake line when there was none", C && C.t);
  await ctx.close(); }
// 4 no stages
for (const src of ["apple", "garmin", "whoop"]){ const {ctx, p} = await open({src, seg: "recovery"});
  t(!(await card(p)) && !/Sleep stages/.test(await txt(p, ".view")), src + " night without stages: no stages card");
  await ctx.close(); }
// 5 partial
{ const {ctx, p} = await open({src: "garmin", seg: "recovery", stages: {deep_m: 90, light_m: 250, awake_m: 10}});
  t(!(await card(p)), "REM missing: no card, nothing guessed");
  await ctx.close(); }
// 6 widths
for (const [w, th] of [[320, "dark"], [430, "light"]]){ const {ctx, p} = await open({src: "garmin", seg: "recovery", stages: ST, w, theme: th});
  const C = await card(p);
  t(C && C.fit, "fits at " + w + " (" + th + ")", C && JSON.stringify(C));
  await ctx.close(); }
await b.close(); srv.close();
console.log(fails ? fails + " sleep stages check(s) failed" : "sleep stages: all checks pass");
process.exit(fails ? 1 : 0);
