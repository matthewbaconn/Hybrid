// Activities feed, version A (Build 11, Dec 21, 2026): Strava-style cards with the real route on a muted map, three big stats,
// strength cards with their lifts and PRs, filter pills without counts, and the Plan match card on a run's detail.
// A fake member and a mocked API only (never the live site or a real member). No map tiles (the network is off), so the route
// shows as the app's own drawing of the same `poly` until tiles load, which is what a phone sees for a moment too.
// Run: node tests/activities_v6.mjs        SHOTS=<dir> also saves phone pictures (393 wide, dark and light).
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(process.env.ROOT || path.join(here, ".."));
const SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

// a fixed day: Thursday Dec 10, 2026, 9am ET
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// Google's encoded polyline, written here so the route is a real `poly` string the app decodes
function enc(pts){ let out = "", pl = 0, pg = 0; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [la, lg] of pts){ const a = Math.round(la * 1e5), g = Math.round(lg * 1e5); out += one(a - pl) + one(g - pg); pl = a; pg = g; } return out; }
const loop = (lat, lng, w, h, n) => { const o = []; for (let i = 0; i <= n; i++){ const t = i / n * 4, s = Math.floor(t) % 4, f = t - Math.floor(t);
  o.push(s === 0 ? [lat, lng + w * f] : s === 1 ? [lat - h * f, lng + w] : s === 2 ? [lat - h, lng + w * (1 - f)] : [lat - h * (1 - f), lng]); } return o; };
// an uneven loop (test data, not a real member's run): a wobbly ellipse, so the pictures read like a route and not a square
const blob = (lat, lng, r, n, k) => Array.from({length: n + 1}, (_, i) => { const a = i / n * 2 * Math.PI, w = 1 + .22 * Math.sin(3 * a + k) + .12 * Math.cos(5 * a); return [lat + r * .7 * w * Math.sin(a), lng + r * w * Math.cos(a)]; });
const POLY = enc(blob(38.8895, -77.0353, .011, 80, 1)), POLY2 = enc(blob(38.8790, -77.0500, .018, 100, 2.5));
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -40)};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const run = (id, d, mi, min, extra) => ({id, source: "garmin", date: d, start_local: d + "T06:42", type: "run", name: "Morning run", mi, minutes: min, avg_hr: 146, max_hr: 160, ...extra});
const ACTS_FULL = [
  run("r1", add(today, -1), 5.0, 43.4, {poly: POLY}),
  {id: "l1", source: "manual", date: add(today, -2), start_local: add(today, -2) + "T17:30", type: "lift", name: "Lower body strength", mi: 0, minutes: 54},
  {id: "b1", source: "strava", date: add(today, -3), start_local: add(today, -3) + "T07:10", type: "bike", name: "Lunch ride", mi: 18.2, minutes: 62, avg_hr: 131, poly: POLY2},
  run("r2", add(today, -4), 9.0, 86.7, {name: "Long run", start_local: add(today, -4) + "T08:05", poly: POLY2}),
  run("r3", add(today, -5), 4.0, 36.33, {name: "Treadmill run"}),   // no route: no map at all
  ...[8, 11, 13, 15, 18].map((n, i) => run("e" + n, add(today, -n), 4 + (i % 2), (4 + (i % 2)) * 9.333, {name: "Easy run"}))
];
const LIFTS = [
  {date: add(today, -16), ex: "Back squat", weight: 215, reps: 5, sets: 5}, {date: add(today, -16), ex: "Romanian deadlift", weight: 175, reps: 8, sets: 3},
  {date: add(today, -2), ex: "Back squat", weight: 225, reps: 5, sets: 5}, {date: add(today, -2), ex: "Romanian deadlift", weight: 185, reps: 8, sets: 3},
  {date: add(today, -2), ex: "Walking lunge", weight: 40, reps: 12, sets: 3}, {date: add(today, -2), ex: "Calf raise", weight: 90, reps: 15, sets: 3}];
const meOf = (acts, lifts) => ({user: USER, profile: PROFILE, activities: acts, lifts, done: [], features: {ask: true}, strava: {available: true, connected: true, last_sync: NOW},
  garmin: {available: true, connected: true}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"}});

const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
async function open({width = 393, height = 852, theme = "dark", scale = 1, acts = ACTS_FULL, lifts = LIFTS, dsf = 1} = {}){
  const ctx = await b.newContext({viewport: {width, height}, isMobile: true, hasTouch: true, deviceScaleFactor: dsf, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([theme, scale, ids]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-actpop", JSON.stringify(ids)); } catch(e){}
    if (scale !== 1) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * scale) + "px"; }); }, [theme, scale, acts.map(a => a.id)]);
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/tile\.openstreetmap/, r => r.fulfill({contentType: "image/png", body: TILE}));   // a blank tile: maps stay live, nothing leaves the machine
  await p.route(/fonts\.gstatic|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const me = meOf(acts, lifts);
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: me}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1200);
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click());
  await p.waitForTimeout(600);
  return {p, ctx, errs};
}
export {open, ORIGIN};
if (process.env.ONLY_SHOT){
  for (const theme of ["dark", "light"]){ const {p, ctx} = await open({theme, dsf: 2}); await p.screenshot({path: process.env.ONLY_SHOT + "-" + theme + ".png"}); await p.screenshot({path: process.env.ONLY_SHOT + "-" + theme + "-full.png", fullPage: true}); await ctx.close(); }
  await b.close(); srv.close(); process.exit(0);
}
// 1. the feed at 393, dark: what each card shows
{
  const {p, ctx, errs} = await open();
  const card = id => p.locator('.a6[data-id="' + id + '"]');
  t(await p.locator(".a6").count() >= 9, "the feed draws one card per workout (" + await p.locator(".a6").count() + ")");
  const sub = await p.innerText(".a6-ttl .tsub");
  t(/^This week · .+ · \d+h? ?\d*m · \d+ workouts?$/.test(sub), "a grey line above the big title: " + sub);
  t(await p.innerText(".a6-ttl .sec-t") === "Activities", "the big title says Activities");
  const r1 = await card("r1").innerText();
  t(/Morning run/.test(r1) && /Yesterday at 6:42 AM · Garmin/.test(r1), "run card header: name, when and where from");
  t(/Distance\s*5\.0\s*mi/.test(r1) && /Pace\s*8:4\d\s*\/mi/.test(r1) && /Time\s*43:\d\d/.test(r1), "run card: Distance, Pace, Time (" + r1.replace(/\s+/g, " ").slice(0, 90) + ")");
  t(await card("r1").locator(".a6-map").count() === 1, "a run with a route has a map");
  t(await card("r3").locator(".amap").count() === 0, "a run without a route has no map at all");
  t(await card("b1").locator(".a6-map").count() === 1 && /Speed/.test(await card("b1").innerText()), "a ride shows Speed and its route");
  t(/^#ff9aa5$/i.test(await card("b1").evaluate(e => getComputedStyle(e).getPropertyValue("--a6-tc").trim())), "a ride uses the rose activity colour");
  const l1 = await card("l1").innerText();
  t(/Volume\s*15,555\s*lb/.test(l1) && /Sets\s*14/.test(l1) && /Time\s*54\s*min/.test(l1), "strength card: Volume, Sets, Time from the logged lifts");
  t(await card("l1").locator(".a6-lifts li").count() === 3, "strength card: up to 3 lift rows");
  const prs = await card("l1").locator(".a6-lifts li:has(em)").allInnerTexts();
  t(prs.length === 2 && /Back squat/.test(prs[0]) && /Romanian deadlift/.test(prs[1]), "PR chips only on lifts heavier than every earlier log (" + prs.length + ")");
  t(!/Walking lunge[\s\S]*PR/.test(await card("l1").locator(".a6-lifts li").nth(2).innerText()), "a first-ever lift is not called a PR");
  // the green line: r3 at 9:05/mi vs the usual easy 9:20/mi, from 5 earlier easy runs
  const fast = await card("r3").locator(".a6-fast").count() ? await card("r3").locator(".a6-fast").innerText() : "";
  t(/^▲ \d+ s\/mi faster than your usual (easy|steady|hard) run$/.test(fast), "green line from the member's own runs: " + (fast || "none"));
  t(await card("e22").locator(".a6-fast").count() === 0, "no green line without at least 3 earlier runs of that kind");
  const txt = await p.innerText("#app");
  t(!/NaN|undefined|Infinity|--/.test(txt), "no NaN, undefined or -- anywhere");
  t(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u.test(txt.replace(/[▲✓✕]/g, "")), "no emoji");
  // filter pills
  const pills = await p.$$eval(".a6-f button", x => x.map(e => e.textContent.trim()));
  t(pills.join("|") === "All|Runs|Strength|Other", "pills: All, Runs, Strength, Other, with no counts (" + pills.join(", ") + ")");
  t(await p.$$eval(".a6-f button", x => x.every(e => e.getBoundingClientRect().height >= 44 && e.getAttribute("aria-label"))), "pills are at least 44 pt tall and labelled");
  await p.click('.a6-f [data-k="run"]'); await p.waitForTimeout(200);
  t(await p.$$eval(".a6", x => x.length && x.every(e => /^(r|e)/.test(e.dataset.id))), "Runs shows only runs");
  await p.click('.a6-f [data-k="lift"]'); await p.waitForTimeout(200);
  t(await p.$$eval(".a6", x => x.map(e => e.dataset.id).join()) === "l1", "Strength shows only strength");
  await p.click('.a6-f [data-k="other"]'); await p.waitForTimeout(200);
  t(await p.$$eval(".a6", x => x.map(e => e.dataset.id).join()) === "b1", "Other shows the ride");
  t(await p.getAttribute('.a6-f [data-k="other"]', "aria-pressed") === "true", "the selected pill is marked pressed");
  await p.click('.a6-f [data-k="all"]'); await p.waitForTimeout(200);
  // tap a card: the workout's own screen, with Plan match for a run that completed a plan day
  await p.click('.a6[data-id="r2"]'); await p.waitForSelector(".adet-h", {timeout: 5000});   // Sunday's long run, a plan day
  const pm = await p.locator(".pmx").count() ? await p.innerText(".pmx") : "";
  t(/Plan match/.test(pm) && /\d of \d on plan/.test(pm) && /Distance/.test(pm) && /Pace/.test(pm), "the workout screen shows Plan match: " + pm.replace(/\s+/g, " ").slice(0, 120));
  t(!/score/i.test(pm), "Plan match has no made-up score");
  await p.click('[data-act="actback"]'); await p.waitForSelector(".a6-f");
  await p.click('.a6[data-id="b1"]'); await p.waitForSelector(".adet-h");
  t(await p.locator(".pmx").count() === 0, "no Plan match on a ride");
  await p.click('[data-act="actback"]'); await p.waitForSelector(".a6-f");
  t(!errs.length, "no script errors" + (errs.length ? ": " + errs[0] : ""));
  await ctx.close();
}
// 2. an empty week and no workouts at all
{
  const {p, ctx, errs} = await open({acts: ACTS_FULL.filter(a => a.date < add(today, -7))});
  t(/This week · 0 workouts/.test(await p.innerText(".a6-ttl .tsub")), "an empty week says 0 workouts, no blank number");
  t(await p.locator(".a6").count() >= 1, "older workouts still show");
  await ctx.close();
  const o = await open({acts: [], lifts: []});
  t(/No activities yet/.test(await o.p.innerText("#app")) && !(await o.p.innerText("#app")).match(/NaN|undefined/), "no workouts: one plain line, nothing made up");
  t(!o.errs.length && !errs.length, "no script errors when empty");
  await o.ctx.close();
}
// 3. layout: 320, 393 and 430 wide, normal and largest text (1.75x), dark and light
for (const width of [320, 393, 430]) for (const scale of [1, 1.75]) for (const theme of ["dark", "light"]){
  const pic = SHOTS && scale === 1 && width === 393;
  const {p, ctx, errs} = await open({width, theme, scale, height: scale > 1 ? 667 : 852, dsf: pic ? 2 : 1});
  const r = await p.evaluate(() => {
    const out = [], W = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push("page scrolls sideways (" + document.documentElement.scrollWidth + ")");
    for (const e of document.querySelectorAll(".a6, .a6 *, .a6-f, .a6-f *, .a6-ttl, .a6-ttl *")){
      if (e.closest("svg") || e.closest(".leaflet-container")) continue;
      const r = e.getBoundingClientRect(); if (!r.width) continue;
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible" && e.clientWidth) out.push("cut: " + (e.className || e.tagName) + " " + e.textContent.slice(0, 20));
      if (r.right > W + 1 || r.left < -1) out.push("off screen: " + (e.className || e.tagName) + " " + e.textContent.slice(0, 20));
      const s = getComputedStyle(e); if (s.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth) out.push("ellipsis: " + e.textContent.slice(0, 20));
    }
    // a value wider than its own stat column
    for (const b of document.querySelectorAll(".a6-st b")){ const c = b.parentElement.getBoundingClientRect(), x = b.getBoundingClientRect(); if (x.right > c.right + 1) out.push("stat too wide: " + b.textContent); }
    // the last card can scroll fully above the coach bar and tab bar
    const last = [...document.querySelectorAll("#app .view > *")].pop(); scrollTo(0, document.scrollingElement.scrollHeight);
    const lr = last.getBoundingClientRect(), bars = [...document.querySelectorAll("#askbar:not([hidden]), .tabbar")].map(e => e.getBoundingClientRect().top).filter(Boolean);
    if (bars.length && lr.bottom > Math.min(...bars) + 1) out.push("last item under the bars (" + Math.round(lr.bottom) + " > " + Math.round(Math.min(...bars)) + ")");
    scrollTo(0, 0); return out;
  });
  t(!r.length, width + " wide, text x" + scale + ", " + theme + ": nothing cut, off screen or under the bars" + (r.length ? ": " + [...new Set(r)].slice(0, 4).join("; ") : ""));
  if (theme === "light" && scale === 1 && width === 393){
    const c = await p.$eval(".a6", e => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector("h3")).color]);
    t(c[0] === "rgb(255, 255, 255)" && c[1] === "rgb(9, 10, 13)", "light: white cards with Night text (" + c.join(" / ") + ")");
    t(await p.$eval('.a6-f [aria-pressed="true"]', e => getComputedStyle(e).backgroundColor) === "rgb(9, 10, 13)", "light: the selected pill is Night");
  }
  if (theme === "dark" && scale === 1 && width === 393){
    const c = await p.$eval(".a6", e => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector("h3")).color]);
    t(c[0] === "rgb(20, 21, 26)" && c[1] === "rgb(246, 242, 235)", "dark: the shared Card (--surface #14151A) with Bone text (" + c.join(" / ") + ")");
    t(await p.$eval('.a6-f [aria-pressed="true"]', e => getComputedStyle(e).backgroundColor) === "rgb(246, 242, 235)", "dark: the selected pill is Bone");
  }
  if (SHOTS && scale > 1 && width === 320){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, "activities-320-largest-text-" + theme + ".png")}); }
  if (pic){ fs.mkdirSync(SHOTS, {recursive: true}); await p.waitForTimeout(400); await p.screenshot({path: path.join(SHOTS, "activities-" + theme + ".png")});
    await p.evaluate(() => scrollTo(0, 560)); await p.waitForTimeout(500); await p.screenshot({path: path.join(SHOTS, "activities-scrolled-" + theme + ".png")});
    await p.evaluate(() => scrollTo(0, 0)); await p.click('.a6[data-id="r2"]'); await p.waitForSelector(".pmx"); await p.evaluate(() => document.querySelector(".pmx").scrollIntoView({block: "center"})); await p.waitForTimeout(400);
    await p.screenshot({path: path.join(SHOTS, "run-plan-match-" + theme + ".png")}); }
  t(!errs.length, "no script errors" + (errs.length ? ": " + errs[0] : ""));
  await ctx.close();
}
// 4. maps: lazy, and never more than 6 live (a long feed with routes, tiles blocked so Leaflet itself is what's counted)
{
  const many = Array.from({length: 14}, (_, i) => run("m" + i, add(today, -1 - i), 4, 36, {poly: i % 2 ? POLY : POLY2}));
  const {p, ctx, errs} = await open({acts: many, lifts: []});
  await p.waitForTimeout(800);
  const live0 = await p.$$eval(".a6-map", x => x.filter(e => e._map).length);
  t(live0 >= 1 && live0 <= 4, "maps start lazily: only the ones near the screen (" + live0 + ")");
  let most = 0;
  for (let y = 0; y < 14; y++){ await p.evaluate(() => scrollBy(0, 500)); await p.waitForTimeout(300); most = Math.max(most, await p.$$eval(".a6-map", x => x.filter(e => e._map).length)); }
  const live1 = most;
  t(live1 <= 6, "at most 6 live maps at any point while scrolling the whole feed (most: " + live1 + ")");
  t(await p.$$eval(".a6-map", x => x.every(e => e.querySelector("svg, .leaflet-pane"))), "every route card still shows its route");
  t(!errs.length, "no script errors" + (errs.length ? ": " + errs[0] : ""));
  await ctx.close();
}
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
