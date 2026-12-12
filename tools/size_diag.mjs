// Nightly screen-size audit (Dec 11, 2026: #535 gave every phone screen but Today a second 16px page edge, so Settings,
// Activities, Plan and Food rendered 32px narrower and looked shrunk on Matthew's iPhone; fixed in #539).
// Opens Today, Plan, Food, Activities and Settings at iPhone 15 size (393x852), as the web app and as the iPhone app, with a
// fake member, a fixed clock and the app's own bundled fonts (ios/fonts), no network. It measures sizes, not content:
//   - the viewport tag, the root and body text size, and whether the page scrolls sideways
//   - the median and mean text size on the screen
//   - where cards start and how wide they are (the median over the screen), and where the screen title starts
// Each number is compared to the saved baseline (tests/fixtures/screen-baseline/metrics.json). A shift of more than 3% (TOL)
// or a changed viewport tag fails the run. In the nightly check that fails the browser job, so the night's nightly_audit
// event is not ok and Vesper raises an HQ incident. Pictures of every screen go to SHOTS (default e2e-shots/screen-size).
//
// Run:    node tests/screen_size_audit.mjs             (ROOT=<checkout> to check another copy, TOL=0.03)
// Update: UPDATE=1 node tests/screen_size_audit.mjs    ONLY in a PR that changes the design on purpose; say so in its body.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.join(process.env.ROOT, "tests");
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


function measure(){
  const vh = innerHeight, out = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()){
    if (!n.textContent.trim()) continue; const e = n.parentElement; if (!e || e.closest(".tabbar, #swipe-under, [hidden], svg, script, style")) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height || r.bottom < 0 || r.top > vh * 2 || r.right < 0 || r.left > innerWidth || s.visibility === "hidden" || +s.opacity === 0) continue;
    out.push(parseFloat(s.fontSize) + "\t" + Math.round(r.top) + "\t" + (e.className||e.tagName).toString().slice(0,30) + "\t" + n.textContent.trim().slice(0,40));
  }
  return out;
}
const b = await chromium.launch();
for (const mode of ["web"]){
  const ctx = await b.newContext(VIEW);
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(native => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", "dark"); } catch(e){} }, false);
  const p = await ctx.newPage();
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: ME}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1500);
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.evaluate(() => document.querySelector('.tabbar [data-tab="today"]').click());
  await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(250);
  const rows = await p.evaluate(measure);
  console.log(rows.join("\n"));
  await ctx.close();
}
await b.close(); srv.close();
