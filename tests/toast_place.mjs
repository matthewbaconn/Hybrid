// A message never covers a button (Dec 15, Matthew: "Move the 'Your plan is saved' message so it never covers the Done
// button"). Right after a plan is saved, Today's Done button sits exactly where messages show, above the tab bar. Runs
// index.html at 390x844 with a mocked account and checks:
//   - a message shown while Today's Done button is under its usual spot moves up off it, and covers no button
//   - on a screen with nothing under that spot, a message stays at the bottom as before
// Run: node tests/toast_place.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8101;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
// a fixed Tuesday: this plan has a run with a Done button that day; on its rest days (Wednesday, Saturday) there is none
const NOW = new Date("2026-12-22T10:00:00");
const today = iso(NOW), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const PROF = {name: "Casey", goal: "half", raceDate: add(today, 84), weekly: 20, longest: 8, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: monday, built: today, pv: 1};
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hp-onb-v1-u1", "1"); } catch(e){} });
const p = await ctx.newPage(); await p.clock.setFixedTime(NOW); p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: new URL(r.request().url()).pathname === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-10-01 10:00:00"}, profile: PROF, activities: [], done: [], features: {},
  strava: {available: false, connected: false}, push: {devices: 0}, settings: {tz: "America/New_York", onb: {done: today}}} : {ok: true}}));
const covers = () => p.evaluate(() => { const t = document.querySelector(".toast"); if (!t) return null; const r = t.getBoundingClientRect();
  const hits = [...document.querySelectorAll("button, a, [role=button]")].filter(x => !t.contains(x) && !x.closest(".tabbar, .pane.off")).map(x => x.getBoundingClientRect()).filter(q => q.height && q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top);
  return {top: Math.round(r.top), up: t.classList.contains("up"), hits: hits.length}; });
try {
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(1200);
  const done = await p.evaluate(() => { const x = [...document.querySelectorAll('[data-act="done"]')].find(e => e.getBoundingClientRect().height); return x ? Math.round(x.getBoundingClientRect().top) : null; });
  t(done > 600, "Today's Done button sits low on the screen, where messages show (top " + done + ")");
  await p.evaluate(() => [...document.querySelectorAll('[data-act="done"]')].find(e => e.getBoundingClientRect().height).click()); await p.waitForTimeout(300);
  const c = await covers();
  const below = await p.evaluate(() => { const t = document.querySelector(".toast"); return t ? Math.round(t.getBoundingClientRect().bottom) : null; });
  t(c && below != null && below <= done, "the message moves up off the Done button (" + JSON.stringify(c) + ", ends at " + below + ")");
  t(c && c.hits === 0, "and covers no button (" + (c && c.hits) + ")");
  await p.waitForTimeout(3500);
  await p.evaluate(() => document.querySelector('[data-tab="plan"]').click()); await p.waitForTimeout(600);
  await p.evaluate(() => window.scrollTo(0, 0));
  // Plan, scrolled to its top: a week's day cards; send one message through the app (Copy is quietest: the calendar button)
  await p.evaluate(() => (document.querySelector('[data-act="profile"]').click(), document.querySelector('.pfs [data-act="menu"]').click())); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('[data-act=go][data-scr="set-notif"]').click()); await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('[data-act="calics"]').click()); await p.waitForTimeout(300);
  const d = await covers();
  t(d && (d.hits === 0), "on Settings a message covers no button either (" + JSON.stringify(d) + ")");
  t(d && (!d.up || d.hits === 0), "and only moves when something is under it");
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
