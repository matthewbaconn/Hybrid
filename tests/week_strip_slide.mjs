// Plan tab, the 7-day row at the top (Dec 8, 2026). Mocks the API in the browser (a made-up member, no live data). Real touch
// events through the browser's touch emulation. Checks, in dark and light:
//   - a sideways drag on the top card moves only the 7-day row, with the finger; the next week's dates come into view
//   - letting go past a third glides the row to the next week, then the title, stats and days below show that week
//   - a short drag springs back; a vertical drag, or a sideways one on the day cards, never changes the week
//   - at the first week the row only gives a little and springs back
//   - the arrows glide the row too; tapping a date still jumps to that day; no page errors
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
  const week = () => p.$eval(".pv6-sub", e => e.textContent.split("·")[0].trim());
  const px = () => p.$eval(".strip-track", e => { const m = /translateX\((-?[\d.]+)px\)/.exec(e.style.transform); return m ? +m[1] : null; });
  const days1 = () => p.$eval(".view .days .day", e => e.id);
  const viewTx = () => p.$eval("#app .view", e => getComputedStyle(e).transform);
  try {
    await p.goto("http://localhost:8099/"); await wait(2000);
    await p.click('.tabbar [data-tab="plan"]'); await wait(900);
    const sb = await p.$eval(".strip-vp", e => { const r = e.getBoundingClientRect(); return {y: r.top + r.height / 2, w: r.width, n: e.querySelectorAll(".strip").length, card: e.closest(".weekhead-card").getBoundingClientRect().width}; });
    const Y = sb.y, W = sb.w;
    t(await week() === "Week 1" && sb.n === 2, theme + ": Plan opens on week 1 with week 2 waiting beside the row");
    t(Math.abs(W - sb.card + 16) < 2, theme + ": the row keeps the same width as before (" + Math.round(W) + " px, card " + Math.round(sb.card) + ")");
    const d0 = await days1();
    let mid = null, vmid = null; await drag(330, Y, 160, Y + 4, 10, async () => { mid = await px(); vmid = await viewTx(); });
    t(mid != null && mid < -120 && mid > -200, theme + ": the row follows the finger (" + Math.round(mid) + " px)");
    t(vmid === "none" || vmid === "matrix(1, 0, 0, 1, 0, 0)", theme + ": the rest of the page stays put while dragging (" + vmid + ")");
    await wait(60); t(await week() === "Week 1", theme + ": the row is still gliding (title waits)");
    await wait(450);
    t(await week() === "Week 2" && await days1() !== d0, theme + ": past a third, it lands on week 2 and the days below follow");
    t(await p.$eval(".strip-track", e => e.dataset.at === "1" && e.children.length === 3 && e.getAnimations().length === 0), theme + ": settles clean with weeks 1 and 3 on either side");
    await drag(250, Y, 200, Y + 2, 4); await wait(400);
    t(await week() === "Week 2", theme + ": a short drag springs back to the same week");
    await drag(200, Y, 210, Y + 250, 8); await wait(400);
    t(await week() === "Week 2" && await p.$(".pv6-mo") != null, theme + ": a drag down opens the month and never changes the week");
    await p.click('.calbtn'); await wait(500); t(await week() === "Week 2" && await p.$(".pv6-mo") == null, theme + ": the calendar button closes it, still on week 2");
    await drag(330, 620, 80, 622, 10); await wait(450);
    t(await week() === "Week 2", theme + ": a sideways drag on the day cards leaves the week alone");
    await drag(60, Y, 330, Y, 10); await wait(500);
    t(await week() === "Week 1", theme + ": swiping right goes back to week 1");
    let edge = null; await drag(60, Y, 330, Y, 10, async () => { edge = await px(); }); await wait(400);
    t(await week() === "Week 1" && edge > 0 && edge < 100, theme + ": at the first week it only gives a little (" + Math.round(edge) + " px) and springs back");
    await p.click('.pv6-btns [data-act="wk"][data-dir="1"]'); await wait(60);
    t(await p.$eval(".strip-track", e => e.getAnimations().length > 0) && await week() === "Week 1", theme + ": the arrow glides the row too"); await wait(450);
    t(await week() === "Week 2", theme + ": and lands on week 2");
    await p.evaluate(() => window.scrollTo(0, 0)); const y0 = await p.evaluate(() => scrollY);
    await p.tap('.strip-track > .pv6-strip:nth-child(2) .pv6-sd:nth-child(7)'); await wait(900);
    t(await p.evaluate(() => scrollY) > y0 + 100, theme + ": tapping a date still jumps to that day");
    if (video && theme === "dark"){ await p.evaluate(() => window.scrollTo(0, 0)); await wait(500); for (const [a, c] of [[330, 140], [330, 140], [60, 330], [60, 330], [300, 250], [330, 150]]){ await drag(a, Y, c, Y + 3, 16); await wait(700); } await p.click('.pv6-btns [data-act="wk"][data-dir="1"]'); await wait(700); }
  } catch(e){ console.log("FAIL " + theme + " stopped early: " + e.message.split("\n")[0]); bad++; }
  await ctx.close(); await b.close();
}
srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
