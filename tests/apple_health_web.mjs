// Apple Health on the website (Dec 15; Matthew: "put a little block on the connect button in setting when you try to connect
// to it, and it brings up the beta link"). Apple Health connects only in the iPhone app (HealthKit). On the website, Settings >
// Devices and apps still lists Apple Health; Connect opens a small box with the iPhone beta link and Not now, and nothing on
// the website starts a Shortcut set-up. A made-up member, no live data.
// Run: node tests/apple_health_web.mjs   (serves this folder itself; SHOTS=<dir> also saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8197);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const TESTFLIGHT = "https://testflight.apple.com/join/yDUYpv7V";
const SHEET_COPY = "Apple Health connects in the Mileset iPhone app. Join the iPhone beta to connect it.";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();
async function open(iphone, theme, appleWatch){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, ...(iphone ? {userAgent: IPHONE} : {})}), p = await ctx.newPage(), errs = [], calls = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, r => { const u = new URL(r.request().url()); calls.push(u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: [], health: [], features: {},
      ai: {on: true, asked: true, needs: false, available: true}, health_link: {on: true, v2: true, last_used: day(-3)}, strava: {available: true, connected: appleWatch, apple_seen: appleWatch ? new Date().toISOString() : null}, garmin: {available: true, connected: false}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hybrid-hk-u1", "old-shortcut-key"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, theme || "");
  await p.goto("http://localhost:8197/index.html"); await p.waitForTimeout(1800);
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "set-watch"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForTimeout(500);
  return {p, ctx, errs, calls};
}
try {
  for (const [iphone, theme, appleWatch] of [[true, "dark", false], [true, "light", true], [false, "", false]]){
    const who = (iphone ? "iPhone browser" : "computer") + (theme ? " " + theme : "");
    const {p, ctx, errs, calls} = await open(iphone, theme, appleWatch);
    const c = await p.evaluate(() => [...document.querySelectorAll(".icard, .card, section")].map(x => x.innerText).find(x => /Apple Health/.test(x)) || "");
    t((appleWatch ? /Apple Watch workouts synced via Strava/ : /Connects in the Mileset iPhone app/).test(c), who + ": Devices shows Apple Health");
    t(await p.evaluate(() => localStorage.getItem("hybrid-hk-u1") === null), who + ": old browser upload key is cleared");
    t(!/Shortcut/.test(c), who + ": no Shortcut wording on the website");
    const btn = p.locator('[data-act="ahweb"]');
    t(await btn.count() === 1 && await p.locator('[data-act="hlsetup"]').count() === 0, who + ": one Connect button, no web set-up button");
    await btn.first().click(); await p.waitForTimeout(400);
    const box = p.locator(".back:not(.out) .ahweb");
    t(await box.count() === 1, who + ": Connect opens the small box");
    t(await box.locator("p").innerText() === SHEET_COPY, who + ": the sheet explains how to connect");
    const a = await p.$eval(".ahweb a[data-beta]", a => ({href: a.href, text: a.innerText.trim()})).catch(() => null);
    t(!!a && a.href === TESTFLIGHT && a.text === "Join the iPhone beta", who + ": the button points to the existing TestFlight beta");
    t(await p.evaluate(() => location.hash.indexOf("set-health") < 0) && !(await p.$(".hpart")), who + ": no Shortcut set-up screen opened");
    if (SHOTS) await p.screenshot({path: path.join(SHOTS, "ah-web-" + (iphone ? "iphone" : "computer") + (theme ? "-" + theme : "") + ".png")});
    await p.locator('.ahweb [data-act="close"]').click(); await p.waitForTimeout(500);
    t(await p.locator(".back:not(.out) .ahweb").count() === 0, who + ": Not now closes it");
    await p.route(TESTFLIGHT, route => route.fulfill({body: "TestFlight"}));
    await btn.click();
    await Promise.all([p.waitForURL(TESTFLIGHT), box.getByRole("link", {name: "Join the iPhone beta"}).click()]);
    t(p.url() === TESTFLIGHT, who + ": the button opens TestFlight");
    t(!calls.some(path => /\/api\/(import|apple\/setup)/.test(path)), who + ": no Shortcut setup or token request");
    t(!errs.length, who + ": no page errors" + (errs.length ? ": " + errs[0] : ""));
    await ctx.close();
  }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " problem(s)" : "ALL PASS"); process.exit(bad ? 1 : 0);
