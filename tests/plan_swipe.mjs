// Plan tab, swiping between weeks (Dec 8, 2026). Mocks the API in the browser (a made-up member, no live data). Real touch
// events through the browser's touch emulation. Checks, in dark and light:
//   - a sideways drag moves the week with the finger before letting go
//   - letting go past a quarter of the screen slides to the next week, the old one sliding out beside it, then cleans up
//   - a short drag springs back to the same week; a vertical drag never changes the week
//   - at the first week a drag to the right only gives a little and springs back
//   - the arrows slide too; no page errors
// VIDEO=<dir> also records the swipe (webm) for the PR.
// Run: node tests/plan_swipe.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = HP.isoLocal(new Date()), monday = HP.mondayOf(today), video = process.env.VIDEO;
const prof = {name: "Jordan", goal: "half", raceDate: HP.addDays(monday, 7 * 8 + 6), weekly: 22, longest: 8, prDist: "10k", prSec: 3000, weight: 150, lifts: 0, liftExp: "Some", days: [1, 3, 5, 6], longDay: 6, age: 30, start: monday, built: today, pv: 2};
const wait = ms => new Promise(r => setTimeout(r, ms));
for (const theme of ["dark", "light"]){
  const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, deviceScaleFactor: video ? 2 : 1, ...(video && theme === "dark" ? {recordVideo: {dir: video, size: {width: 390, height: 844}}} : {})}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "a1", name: "Jordan Runner", email: "a1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: prof, activities: [], done: [], features: {}, strava: {available: false, connected: false}, garmin: {available: true, connected: false}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", th); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} }, theme);
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y}]});
  async function drag(x1, y1, x2, y2, steps, hold){ await touch("touchStart", x1, y1); for (let i = 1; i <= steps; i++){ await touch("touchMove", x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps); await wait(16); } if (hold) await hold(); await touch("touchEnd"); }
  const week = () => p.$eval(".weekhead .mid span", e => e.textContent.split(" ·")[0]);
  const tx = () => p.$eval("#app .view", e => getComputedStyle(e).transform);
  try {
    await p.goto("http://localhost:8099/"); await wait(2000);
    await p.click('.tabbar [data-tab="plan"]'); await wait(800);
    t(await week() === "Week 1", theme + ": Plan opens on week 1");
    let mid = null; await drag(330, 500, 160, 505, 10, async () => { mid = await tx(); });
    const mx = mid && /matrix\(([^)]+)\)/.exec(mid) ? +/matrix\(([^)]+)\)/.exec(mid)[1].split(",")[4] : 0;
    t(mx < -120, theme + ": the week follows the finger while dragging, right after opening the tab (" + Math.round(mx) + " px)");
    await wait(80); const ghost = await p.$(".wk-ghost");
    t(!!ghost && await week() === "Week 2", theme + ": past a quarter, week 2 slides in while week 1 slides out");
    await wait(400);
    t(!(await p.$(".wk-ghost")) && (await tx()) === "none", theme + ": the slide finishes clean: no leftover copy, no offset");
    await drag(250, 500, 200, 502, 4); await wait(400);
    t(await week() === "Week 2" && (await tx()) === "none", theme + ": a short drag springs back to the same week");
    await drag(200, 600, 210, 350, 8); await wait(400);
    t(await week() === "Week 2", theme + ": a vertical drag never changes the week");
    await drag(60, 500, 330, 500, 10); await wait(450);
    t(await week() === "Week 1", theme + ": swiping right goes back to week 1");
    let edge = null; await drag(60, 500, 330, 500, 10, async () => { edge = await tx(); }); await wait(400);
    const ex = edge && /matrix\(([^)]+)\)/.exec(edge) ? +/matrix\(([^)]+)\)/.exec(edge)[1].split(",")[4] : 0;
    t(await week() === "Week 1" && ex > 0 && ex < 100 && (await tx()) === "none", theme + ": at the first week it only gives a little (" + Math.round(ex) + " px) and springs back");
    await p.click('.weekhead [data-act="wk"][data-dir="1"]'); await wait(60);
    t(!!(await p.$(".wk-ghost")), theme + ": the arrow slides too"); await wait(400);
    t(await week() === "Week 2" && !(await p.$(".wk-ghost")), theme + ": and lands on week 2");
    if (video && theme === "dark"){ await wait(300); for (const [a, c] of [[330, 140], [330, 140], [60, 330], [60, 330]]){ await drag(a, 520, c, 524, 14); await wait(650); } }
  } catch(e){ console.log("FAIL " + theme + " stopped early: " + e.message.split("\n")[0]); bad++; }
  await ctx.close(); await b.close();
}
srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
