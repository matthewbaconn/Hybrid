// Page-change animation cancelled mid-way (Dec 7, 2026): when the window size changes during a screen change, the browser
// aborts the view transition and rejects its ready / updateCallbackDone promises. Unhandled, that put "Transition was
// aborted because of invalid state" in the console and failed the phone e2e now and then. Changes screens while resizing,
// many times, with a made-up member (no live data), and checks no error reaches the console.  Run: node tests/nav_transition.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8197);
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = [];
p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => new URL(r.request().url()).pathname === "/api/me"
  ? r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: [], health: [], features: {}, ai: {on: true, asked: true, needs: false, available: true}, health_link: {on: false}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}}})
  : r.fulfill({json: {}}));
await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); });
await p.goto("http://localhost:8197/index.html"); await p.waitForTimeout(1800);
const screens = ["settings", "set-watch", "set-health", "set-notif", "settings"];
for (let i = 0; i < 12; i++){
  await p.evaluate(s => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = s; document.querySelector(".view").appendChild(x); x.click(); }, screens[i % screens.length]);
  await p.setViewportSize({width: i % 2 ? 390 : 1200, height: i % 2 ? 844 : 800});
  await p.waitForTimeout(250);
}
await p.waitForTimeout(500);
const bad = errs.filter(e => /Transition|AbortError|invalid state/i.test(e) || true);
console.log(bad.length ? "FAIL page changes during a resize put errors in the console: " + bad.slice(0, 3).join(" | ") : "ok   12 screen changes during window resizes, no console errors");
await b.close(); srv.close(); process.exit(bad.length ? 1 : 0);
