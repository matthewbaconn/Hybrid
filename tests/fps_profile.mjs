// Smoothness profile (Dec 18, build 11: "a steady 60 fps, never janky", measured on a throttled phone before and after).
// An iPhone-sized page (390 x 844, touch, CPU slowed 4x), a test member mocked in the browser, no live data. Each moment is
// timed with requestAnimationFrame and scored as a 60 Hz screen: frames per second, the worst frame, and missed frames.
//   today-scroll   a fling down the Today tab
//   list-scroll    a fling down Activities with 300 workouts
//   tab-*          Today > Plan > Food > Progress > Today, each switch on its own
//   push           opening a screen (More > Settings > Account)
//   back           the Back button
//   swipe-back     an edge swipe back, plus how far the screen underneath jumps on letting go (status bar padding of 62 px
//                  put on the page, as on an iPhone with a Dynamic Island)
//   sheet-open     the after-workout sheet sliding up, and sheet-swipe swiping it down
// Usage: node tests/fps_profile.mjs [--json out.json]   (CHROME=path to use an installed Chrome)
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const ROOT = process.env.APP_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(process.env.PW_FROM || ROOT, "package.json")); const {chromium} = require("playwright");
const TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
const PORT = 8351; await new Promise(ok => srv.listen(PORT, ok));
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const acts = [{id: "new1", source: "strava", date: day(0), start_local: day(0) + "T07:10:00", type: "run", name: "Morning Run", mi: 4.1, minutes: 38}];
for (let i = 1; i <= 300; i++) acts.push({id: "a" + i, source: i % 3 ? "strava" : "garmin", date: day(-Math.ceil(i / 2)), type: i % 4 ? "run" : "lift", name: i % 4 ? "Easy Run" : "Strength", mi: i % 4 ? 3 + (i % 5) : 0, minutes: 30 + (i % 20)});
const ME = {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z", created: day(-20) + "T10:00:00Z"}, profile, activities: acts, done: [], lifts: [], health: [], features: {}, settings: {},
  strava: {available: true, connected: true}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}};

const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, userAgent: IPHONE, deviceScaleFactor: 1});
const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(String(e)));
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => new URL(r.request().url()).pathname === "/api/me" ? r.fulfill({json: ME}) : r.fulfill({json: {ok: true}}));
await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", "dark");
  localStorage.setItem("hy-nblock", String(Date.now()));
  window.__frStart = () => { window.__fr = []; window.__frOn = true; const f = t => { if (!window.__frOn) return; window.__fr.push(t); requestAnimationFrame(f); }; requestAnimationFrame(f); };
  window.__frStop = () => { window.__frOn = false; return window.__fr; }; });
await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
await p.waitForTimeout(1200);
const c = await ctx.newCDPSession(p); await c.send("Emulation.setCPUThrottlingRate", {rate: 4});
const out = {};
const measure = async (name, fn, settle = 150) => {
  await p.waitForTimeout(200); await p.evaluate(() => window.__frStart()); await fn(); await p.waitForTimeout(settle);
  const t = await p.evaluate(() => window.__frStop()), d = []; for (let i = 1; i < t.length; i++) d.push(t[i] - t[i - 1]);
  const ms = t.length > 1 ? t[t.length - 1] - t[0] : 0;
  // scored as a 60 Hz phone screen: a frame that takes longer than 16.7 ms misses the refreshes it runs over
  const slots = Math.max(1, Math.round(ms / 16.67)), missed = d.reduce((n, x) => n + Math.max(0, Math.round(x / 16.67) - 1), 0);
  out[name] = {fps: Math.round(60 * Math.max(0, slots - missed) / slots), worst: Math.round(Math.max(0, ...d)), janky: d.filter(x => x > 33.4).length, missed};
  console.log(name.padEnd(13) + String(out[name].fps).padStart(4) + " fps   worst " + String(out[name].worst).padStart(4) + " ms   missed frames " + out[name].missed);
};
const touch = (type, x, y) => c.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y}]});
const drag = async (x0, y0, x1, y1, steps, gap = 16) => { await touch("touchStart", x0, y0); for (let i = 1; i <= steps; i++){ await touch("touchMove", x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await p.waitForTimeout(gap); } await touch("touchEnd"); };
const fling = () => c.send("Input.synthesizeScrollGesture", {x: 195, y: 600, yDistance: -1600, speed: 2400, gestureSourceType: "touch", repeatCount: 1});

// the after-workout sheet pops up on its own for today's synced run
const popped = await p.waitForSelector(".back .apls", {timeout: 4000}).then(() => true, () => false);
if (popped){ await measure("sheet-swipe", () => drag(195, 230, 195, 760, 14), 450); }
else console.log("(the after-workout sheet did not pop up)");
await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); document.documentElement.classList.remove("sheet-open"); scrollTo(0, 0); });

await measure("today-scroll", fling, 400);
await p.evaluate(() => scrollTo(0, 0));
const TABS = await p.evaluate(() => [...document.querySelectorAll(".tabbar button[data-tab]")].filter(x => x.offsetParent).map(x => x.dataset.tab));
for (const t of ["plan", "food", "training", "activities", "today"].filter(t => TABS.includes(t))) await measure("tab-" + t, () => p.tap('.tabbar [data-tab="' + t + '"]'), 350);
// Dec 19: back to tabs already seen (build 11 keeps each tab's screen, so a return visit has nothing to lay out)
for (const t of ["plan", "training", "activities", "today"].filter(t => TABS.includes(t))) await measure("tab-" + t + "-again", () => p.tap('.tabbar [data-tab="' + t + '"]'), 350);

await p.tap('.tabbar [data-tab="activities"]').catch(() => {}); await p.waitForTimeout(800);
await measure("list-scroll", fling, 400);
// the after-workout sheet again: open a workout's editor
const ed = await p.evaluate(() => { scrollTo(0, 0); const a = document.querySelector("[data-act='aopen'],[data-aid],.actc[data-id],.actc"); if (a) a.click(); return !!a; });
await p.waitForTimeout(700);
if (ed && await p.$('[data-act="aedit"]')){ await measure("sheet-open", () => p.evaluate(() => document.querySelector('[data-act="aedit"]').click()), 500);
  await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); document.documentElement.classList.remove("sheet-open"); }); }

await p.tap('[data-act="tabmenu"]'); await p.waitForTimeout(300); await p.tap('#lpm [data-tab="more"]').catch(() => p.evaluate(() => document.querySelector('#lpm [data-tab="more"]').click())); await p.waitForTimeout(600);
await p.evaluate(() => document.querySelector('[data-scr="settings"]').click()); await p.waitForTimeout(700);
await p.evaluate(() => scrollTo(0, 120)); await p.waitForTimeout(150);
await measure("push", () => p.evaluate(() => document.querySelector('[data-scr="set-acct"]').click()), 450);
await measure("back", () => p.evaluate(() => document.querySelector('.scrbar [data-act="back"]').click()), 450);
// the status bar padding an iPhone with a Dynamic Island gives the page
await p.addStyleTag({content: "body{padding-top:62px!important}"});
await p.evaluate(() => document.querySelector('[data-scr="set-acct"]').click()); await p.waitForTimeout(700);
let jump = null;
await measure("swipe-back", async () => {
  await touch("touchStart", 8, 420); await p.waitForTimeout(60);
  for (let x = 24; x <= 300; x += 18){ await touch("touchMove", x, 420); await p.waitForTimeout(16); }
  const under = await p.evaluate(() => { const v = document.querySelector("#swipe-under .view"); return v ? v.getBoundingClientRect().top : null; });
  await touch("touchEnd"); await p.waitForTimeout(700);
  const real = await p.evaluate(() => { const v = [...document.querySelectorAll("#app .view")].find(v => !v.closest(".pane.off")); return v ? v.getBoundingClientRect().top : null; });
  jump = under == null || real == null ? null : Math.round(real - under);
}, 100);
out.swipeJump = jump; console.log("swipe-back jump on letting go: " + (jump == null ? "(no copy underneath)" : jump + " px"));
if (errs.length) console.log("page errors: " + errs.join(" | "));
const ji = process.argv.indexOf("--json"); if (ji > 0) fs.writeFileSync(process.argv[ji + 1], JSON.stringify(out, null, 1));
await b.close(); srv.close();
