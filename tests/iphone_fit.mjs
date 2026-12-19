// iPhone fit check (Dec 12, 2026, Build 5 beta report: the app "isn't fitting" a tester's iPhone). Opens Today, Plan, Food,
// Activities and Settings as the iPhone app at every width a phone really gives the page: 302-347 are the 375-430pt phones
// with Larger Text (the app zooms the page up to 124%, MilesetViewController.swift, so the page gets fewer CSS pixels),
// 320 is Display Zoom, 375-430 are the normal sizes. Fails when the page scrolls sideways or any element sticks out past
// the screen edge (outside a row that scrolls on purpose). Root cause it caught: the Activities footer was width:100%
// plus the 16px side margin every screen child gets, so Export CSV / Sync Strava ran 16px off the right edge.
// Run: node tests/iphone_fit.mjs      (WIDTHS=317,393 to pick widths, SHOTS=<dir> to keep pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(process.env.ROOT || path.join(here, ".."));
const BASE_DIR = path.join(here, "fixtures", "screen-baseline"), BASE_FILE = path.join(BASE_DIR, "metrics.json");
const UPDATE = process.env.UPDATE === "1", TOL = +(process.env.TOL || 0.03), SHOTS = process.env.SHOTS || "e2e-shots/screen-size";
const VIEW = {viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: 1, timezoneId: "America/New_York", locale: "en-US"};
const SCREENS = [["today", "today"], ["plan", "plan"], ["food", "food"], ["activities", "activities"], ["settings", null]];
const MODES = ["web", "ios"];

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
// the brand fonts from the app's own copies, so every machine measures the same type
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

// a fixed member and a fixed day (Thursday Dec 10, 2026, 9am ET), so the same screens are drawn every night
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = [1, 2, 4, 6].map((n, i) => ({id: "a" + n, date: add(today, -n), type: i === 2 ? "WeightTraining" : "Run", name: i === 2 ? "Upper body strength" : "Morning run",
  distance_mi: i === 2 ? 0 : 4 + i, moving_sec: 2400 + i * 300, avg_hr: 148, source: "garmin"}));
const ME = {user: USER, profile: PROFILE, activities: ACTS, done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"}};


function probe(){
  const W = innerWidth, out = [];
  const scrollable = e => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement){ const o = getComputedStyle(a).overflowX; if ((o === "auto" || o === "scroll") && a.scrollWidth > a.clientWidth) return true; if (o === "hidden" || o === "clip") { const r = a.getBoundingClientRect(); if (r.right <= W + 1) return true; } } return false; };
  for (const e of document.querySelectorAll("#app *, .tabbar, .askbar, .tabbar *, .askbar *")){
    if (e.closest("svg") && e.tagName !== "svg") continue;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const s = getComputedStyle(e); if (s.visibility === "hidden" || s.display === "none") continue;
    if (r.right > W + 1 || r.left < -1){ if (scrollable(e)) continue; out.push((e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0,2).join(".") : "") + " " + Math.round(r.left) + ".." + Math.round(r.right)).slice(0, 90)); }
  }
  const tb = document.querySelector(".tabbar"), ab = document.querySelector(".askbar");
  const R = e => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
  return {W, H: innerHeight, scrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth, over: [...new Set(out)].slice(0, 8), tabbar: R(tb), askbar: R(ab), docH: document.documentElement.scrollHeight};
}
const WIDTHS = (process.env.WIDTHS || "302,317,320,347,375,390,393,430").split(",").map(Number);
const b = await chromium.launch(), errors = []; let bad = 0;
for (const W of WIDTHS){
  const ctx = await b.newContext({...VIEW, viewport: {width: W, height: Math.round(W * 2.17)}});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", "dark"); } catch(e){}
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; });
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(W + ": " + e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/me") return r.fulfill({json: {...ME, features: {ask: true}, settings: {...ME.settings, ai: true}}}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1500); await p.evaluate(() => document.fonts && document.fonts.ready);
  for (const [name, tab] of SCREENS){
    const opened = await p.evaluate(tab => {
      if (tab){ const e = document.querySelector('#tabbar [data-tab="' + tab + '"]'); if (!e) return false; e.click(); return true; }
      const m = document.querySelector('#tabbar [data-tab="more"]'); if (!m) return false; m.click();
      const s = document.querySelector('[data-scr="settings"]'); if (!s) return false; s.click(); return true;
    }, tab);
    if (!opened){ console.log("FAIL " + W + "/" + name + ": could not open"); bad++; continue; }
    await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll(".sheet .x, [data-act=\"close\"], [data-act=\"sheetx\"]").forEach(e => e.click())); await p.waitForTimeout(600); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
    const m = await p.evaluate(probe);
    const sideways = m.scrollW > m.W || m.bodyScrollW > m.W || m.over.length;
    if (sideways) bad++;
    console.log((sideways ? "FAIL " : "ok   ") + W + "/" + name + " scrollW " + m.scrollW + (m.over.length ? " over: " + m.over.join(" | ") : "") + " tab " + JSON.stringify(m.tabbar) + " ask " + JSON.stringify(m.askbar));
    if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, {recursive: true}); await p.screenshot({path: path.join(process.env.SHOTS, W + "-" + name + ".png")}); }
  }
  await ctx.close();
}
await b.close(); srv.close(); for (const e of errors) console.log("ERR " + e);
process.exit(bad ? 1 : 0);
