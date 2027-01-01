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
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));   // fileURLToPath: also right on Windows (a bare pathname gave C:\\C:\\...)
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

// every feature members have: the names open in api/wrangler.toml (Jan 1, 2027: the new bar, Today and pages)
const FEATURES = Object.fromEntries((/^BUILD13_OPEN = "([^"]*)"/m.exec(fs.readFileSync(path.join(root, "api", "wrangler.toml"), "utf8")) || ["", ""])[1].split(",").filter(Boolean).map(k => [k, true]));
// a fixed member and a fixed day (Thursday Dec 10, 2026, 9am ET), so the same screens are drawn every night
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = [1, 2, 4, 6].map((n, i) => ({id: "a" + n, date: add(today, -n), type: i === 2 ? "lift" : "run", name: i === 2 ? "Upper body strength" : "Morning run",
  mi: i === 2 ? 0 : 4 + i, minutes: 40 + i * 5, avg_hr: 148, source: "garmin"}));
const ME = {user: USER, profile: PROFILE, activities: ACTS, done: [], features: FEATURES, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", tips: ["today", "plan", "food", "training", "activities", "moved"]}};

// runs in the page: the size numbers for the screen as it is drawn now
function measure(){
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  const r1 = x => Math.round(x * 10) / 10;
  const vh = innerHeight, sizes = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()){
    if (!n.textContent.trim()) continue; const e = n.parentElement; if (!e || e.closest(".tabbar, #swipe-under, [hidden], svg, script, style")) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height || r.bottom < 0 || r.top > vh * 2 || r.right < 0 || r.left > innerWidth || s.visibility === "hidden" || +s.opacity === 0) continue;
    sizes.push(parseFloat(s.fontSize));
  }
  const boxes = [...document.querySelectorAll("#app .view .card, #app .view .scards, #app .view .srow, #app .view .slist")]
    .map(e => e.getBoundingClientRect()).filter(r => r.width > 100 && r.height > 0 && r.top < vh * 2 && r.bottom > 0);
  const title = [...document.querySelectorAll("#app .ibar-lt")].find(e => !e.closest(".pane.off") && e.getBoundingClientRect().width > 0) || [...document.querySelectorAll("#app h1, #app .view h2")].find(e => !e.closest(".pane.off") && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().top < vh);
  const vp = document.querySelector('meta[name="viewport"]');
  return {viewport: vp ? vp.content : "", rootFs: parseFloat(getComputedStyle(document.documentElement).fontSize), bodyFs: parseFloat(getComputedStyle(document.body).fontSize),
    scrollW: document.documentElement.scrollWidth, textMedian: r1(med(sizes)), textMean: r1(sizes.reduce((a, b) => a + b, 0) / (sizes.length || 1)), texts: sizes.length,
    cardLeft: r1(med(boxes.map(r => r.left))), cardWidth: r1(med(boxes.map(r => r.width))), cards: boxes.length,
    titleLeft: title ? r1(title.getBoundingClientRect().left) : null, titleFs: title ? parseFloat(getComputedStyle(title).fontSize) : null};
}

const b = await chromium.launch(), got = {}, errors = [];
for (const mode of MODES){
  const ctx = await b.newContext(VIEW);
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(native => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-actpop", '["a1","a2","a4","a6"]'); localStorage.setItem("hy-theme", "dark"); } catch(e){}
    if (native) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, mode === "ios");
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(mode + ": " + e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: ME}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1500);
  await p.evaluate(() => document.fonts && document.fonts.ready);
  for (const [name, tab] of SCREENS){
    const opened = await p.evaluate(tab => { const e = tab ? document.querySelector('.tabbar [data-tab="' + tab + '"]') : [...document.querySelectorAll('[data-act="profile"]')].find(x => x.getBoundingClientRect().width > 0); if (!e) return false; e.click(); return true; }, tab);
    if (!opened){ errors.push(mode + "/" + name + ": could not open the screen"); continue; }
    await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(250);
    got[mode + "/" + name] = await p.evaluate(measure);
    fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, mode + "-" + name + ".png")});
    if (UPDATE){ fs.mkdirSync(BASE_DIR, {recursive: true}); await p.screenshot({path: path.join(BASE_DIR, mode + "-" + name + ".png")}); }
  }
  await ctx.close();
}
await b.close(); srv.close();

let bad = errors.length; for (const e of errors) console.log("FAIL " + e);
if (UPDATE){
  fs.writeFileSync(BASE_FILE, JSON.stringify({made: new Date().toISOString().slice(0, 10), view: "393x852", tol: TOL, screens: got}, null, 1) + "\n");
  console.log("baseline saved: " + path.relative(path.join(here, ".."), BASE_FILE) + " (" + Object.keys(got).length + " screens). Commit it only with an intended design change.");
  process.exit(bad ? 1 : 0);
}
const base = JSON.parse(fs.readFileSync(BASE_FILE, "utf8")).screens;
const SCALE = {rootFs: 1, bodyFs: 1, textMedian: 1, textMean: 1, titleFs: 1, cardWidth: 1, cardLeft: 393, titleLeft: 393, scrollW: 1};   // positions: share of the screen width
for (const k of Object.keys(base)){
  const a = got[k], e = base[k]; if (!a){ console.log("FAIL " + k + ": not measured"); bad++; continue; }
  const shifts = [];
  if (a.viewport !== e.viewport) shifts.push("viewport tag \"" + a.viewport + "\" (was \"" + e.viewport + "\")");
  for (const [m, den] of Object.entries(SCALE)){
    if (e[m] == null && a[m] == null) continue;
    if (e[m] == null || a[m] == null){ shifts.push(m + " " + a[m] + " (was " + e[m] + ")"); continue; }
    const d = Math.abs(a[m] - e[m]) / (den === 1 ? Math.max(Math.abs(e[m]), 1) : den);
    if (d > TOL) shifts.push(m + " " + a[m] + " (was " + e[m] + ", " + (d * 100).toFixed(1) + "%)");
  }
  if (shifts.length){ bad++; console.log("FAIL " + k + " text or layout size shifted more than " + Math.round(TOL * 100) + "%: " + shifts.join("; ")); }
  else console.log("ok   " + k + " (text " + a.textMedian + "/" + a.textMean + "px, cards at " + a.cardLeft + "px, " + a.cardWidth + "px wide)");
}
if (bad) console.log("::error::screen size audit: " + bad + " screen(s) shifted from the baseline. If the design change was intended, update the baseline in that PR (UPDATE=1); otherwise it is a bug.");
else console.log("screen size audit: all screens match the baseline");
process.exit(bad ? 1 : 0);
