// The dark backdrop and its sheet reach the bottom edge of the screen (Dec 11, Matthew's screenshot of the "Strength done" sheet:
// "a blind spot at the bottom of my screen"). The iPhone app can report a short visible area for a moment while it lays out, and
// the backdrop used to stay pinned to that short height, leaving the page showing under the sheet. This fakes that short report,
// then a real keyboard, then the keyboard closing, and checks the backdrop each time.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import "../plan.js";
const HP = globalThis.HP;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp"};
const PORT = 8172, SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const TODAY = day(0), monday = n => { const d = new Date(Date.now() + n * 864e5); return day(n - (d.getDay() + 6) % 7); };
const base = {name: "T", goal: "half", start: monday(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0,1,2,3,4,5,6], longDay: 6};
const plan0 = HP.buildPlan(base, TODAY), days = plan0.weeks.flatMap(w => w.days).filter(d => d.date > TODAY && d.date <= day(13));
const keyOf = type => { for (const d of days){ const i = d.sessions.findIndex(s => s.type === type); if (i >= 0) return d.date + "-" + i; } return null; };
const ME = {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: base, activities: [{id: "a-run", source: "manual", date: day(-1), start_local: day(-1) + "T07:00:00", type: "run", name: "Morning Run", mi: 5, minutes: 42}], done: [], health: [], weights: [],
  features: {ready2: true, ask: true, rename: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true,
  garmin: {available: true, connected: false, last_push: null}, strava: {available: true, connected: false}};

const b = await chromium.launch(); let bad = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
for (const [name, js] of Object.entries({editworkout: {act: "aedit", id: "a-run"}, newworkout: {act: "mywnew"}, change: {act: "chgopen", key: keyOf("easy")}})) {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: "light"}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const pn = new URL(r.request().url()).pathname; r.fulfill({json: pn === "/api/me" ? ME : {}}); });
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", "light");
    // a stand-in visible area the test can shrink, like the iPhone app's report while it lays out or with a keyboard up
    window.__vvH = null; const vv = window.visualViewport;
    if (vv) { Object.defineProperty(vv, "height", {get(){ return window.__vvH == null ? window.innerHeight : window.__vvH; }}); Object.defineProperty(vv, "offsetTop", {get(){ return 0; }}); } });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(1800);
  await p.evaluate(d => { const bt = document.createElement("button"); for (const [k, v] of Object.entries(d)) bt.dataset[k] = v; (document.querySelector(".view") || document.body).appendChild(bt); bt.click(); }, js);
  await p.waitForTimeout(700);
  const measure = () => p.evaluate(() => { const bk = [...document.querySelectorAll(".back")].pop(), sh = bk && bk.querySelector(".sheet");
    return bk && sh ? {h: innerHeight, back: Math.round(bk.getBoundingClientRect().bottom), backH: Math.round(bk.getBoundingClientRect().height), sheet: Math.round(sh.getBoundingClientRect().bottom)} : null; });
  const shrink = h => p.evaluate(h => { window.__vvH = h; window.visualViewport.dispatchEvent(new Event("resize")); }, h);
  let m = await measure(); ok(m && m.back === m.h && m.sheet === m.h, name + ": opens flush with the bottom edge " + JSON.stringify(m));
  await shrink(844 - 50); await p.waitForTimeout(150); m = await measure();
  ok(m && m.back === m.h && m.sheet === m.h, name + ": a short report while the app lays out leaves no gap " + JSON.stringify(m));
  if (SHOTS) await p.screenshot({path: path.join(SHOTS, name + ".png")});
  await shrink(844 - 330); await p.waitForTimeout(150); m = await measure();
  ok(m && m.backH === 514, name + ": with a keyboard up the backdrop sits above it " + JSON.stringify(m));
  await shrink(null); await p.waitForTimeout(150); m = await measure();
  ok(m && m.back === m.h && m.sheet === m.h, name + ": keyboard closed, back to the bottom edge " + JSON.stringify(m));
  ok(!errs.length, name + ": no page errors " + errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
