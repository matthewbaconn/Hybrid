// Before/after iPhone pictures (393x852 @2x) of the Liquid Glass surfaces (Build 11). Test member only, no network, fixed clock,
// the app's own bundled fonts; the same mock as tests/screen_size_audit.mjs, drawn as the iPhone app (window.Capacitor).
//   node docs/build11-liquid-glass/shots.mjs <out-dir> [root]     (root: a checkout to draw; default this one)
// Writes today-, sheet-, navbar-, plan-scrolled- and menu- (dark and light) and toast-dark .png
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] || path.join(here, "after")), root = path.resolve(process.argv[3] || path.join(here, "..", ".."));
fs.mkdirSync(OUT, {recursive: true});
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = [1, 2, 4, 6].map((n, i) => ({id: "a" + n, date: add(today, -n), type: i === 2 ? "WeightTraining" : "Run", name: i === 2 ? "Upper body strength" : "Morning run",
  distance_mi: i === 2 ? 0 : 4 + i, moving_sec: 2400 + i * 300, avg_hr: 148, source: "garmin"}));
const ME = {user: USER, profile: PROFILE, activities: ACTS, done: [], features: {ask: true}, coach: true, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"}};

const b = await chromium.launch();
async function open(theme){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th); } catch(e){}
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, theme);
  const p = await ctx.newPage();
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: ME}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1600);
  await p.evaluate(() => document.fonts && document.fonts.ready);
  return {ctx, p};
}
const shot = async (p, name) => { await p.waitForTimeout(700); await p.screenshot({path: path.join(OUT, name + ".png")}); console.log("saved " + name); };
const closeSheets = async p => { for (let i = 0; i < 3 && await p.$(".back"); i++){ await p.keyboard.press("Escape"); await p.waitForTimeout(600); } };

for (const theme of ["dark", "light"]){
  const {ctx, p} = await open(theme);
  if (await p.$(".back .sheet")) await shot(p, "sheet-" + theme);           // the after-workout sheet opens by itself for yesterday's run
  await closeSheets(p);
  await p.evaluate(() => scrollTo(0, 260)); await shot(p, "today-" + theme);   // content passes under the coach bar and tab bar
  await p.evaluate(() => { const e = document.querySelector('.tabbar [data-tab="plan"]'); e && e.click(); }); await p.waitForTimeout(800);
  await p.evaluate(() => scrollTo(0, 420)); await p.waitForTimeout(300); await p.evaluate(() => dispatchEvent(new Event("scroll")));
  await shot(p, "navbar-" + theme);                                         // the bar under the clock once the page scrolls under it
  await p.evaluate(() => scrollTo(0, 1150)); await p.waitForTimeout(300);
  await shot(p, "plan-scrolled-" + theme);                                  // the week's text runs under the coach bar and the tab bar
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
  await p.evaluate(() => { const e = document.querySelector('[data-act="tabmenu"]'); e && e.click(); }); await shot(p, "menu-" + theme);
  await p.keyboard.press("Escape"); await p.waitForTimeout(500);
  if (theme === "dark"){
    await p.evaluate(() => { const e = document.querySelector('.tabbar [data-tab="today"]'); e && e.click(); }); await p.waitForTimeout(600);
    await p.evaluate(() => scrollTo(0, 260)); await p.waitForTimeout(200);
    await p.evaluate(() => { const t = document.createElement("div"); t.className = "toast has-undo"; t.setAttribute("role", "status");   // the app's toast() markup
      t.innerHTML = '<span>Workout moved to Saturday.</span><button type="button" class="toast-undo">Undo</button>'; document.body.appendChild(t); });
    await shot(p, "toast-dark");
  }
  await ctx.close();
}
await b.close(); srv.close();
