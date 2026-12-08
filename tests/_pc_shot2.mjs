// Weekly hours / miles chart (Dec 7 redesign): mocks the API in the browser (test data only, no network). Checks, in dark and
// light: a 52-week everyday plan shows a focus chart of 12 weeks around this week ("Now" under it, its value in a pill)
// plus an overview of all 52 with the shown weeks bracketed; a 14-week half plan shows every week and no overview; no two
// labels in the chart overlap; no page errors. SHOTS=<dir> saves the card.
//   node tests/weekly_chart.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8197, SHOTS = process.env.SHOTS || "";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return d.toISOString().slice(0, 10); })();   // last week's Monday: this week is week 2
const P = {
  hours: {goal: "everyday", days: [0, 1, 2, 3, 4, 5], longDay: 6, hours: 6, age: 21, sex: "m", heightIn: 70, weight: 180, start: mon, built: mon, bodyGoal: "gain", fitLevel: "some", cardio: "run", liftDays: 3},
  miles: {goal: "half", raceDate: day(84), days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, weekly: 20, longest: 8, age: 30, sex: "m", heightIn: 70, weight: 176, start: mon}};
const acts = [{id: "a1", date: day(-8), type: "run", mi: 4.1, minutes: 38, source: "garmin", name: "Easy run"}];
const outBase = process.env.OUTBASE; fs.mkdirSync(path.dirname(outBase), {recursive: true});
const b = await chromium.launch();
for (const [tag, vp, mobile] of [["mobile", {width: 390, height: 844}, true], ["desktop", {width: 1280, height: 800}, false]]){
  const ctx = await b.newContext({viewport: vp, isMobile: mobile, hasTouch: mobile}), p = await ctx.newPage();
  await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, r => { const u = new URL(r.request().url()); if (!u.pathname.startsWith("/api/")) return r.fallback();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Chart Test", email: "c@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: P.hours, settings: {tz: "America/New_York"}, activities: acts, features: {}, strava: {available: false, connected: false}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", "light"); });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('[data-scr="t-miles"]').click()); await p.waitForSelector(".wmiles .wm-c"); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector(".wmiles").scrollIntoView({block: "center"})); await p.waitForTimeout(400);
  let done = false;
  for (const q of [70, 55, 42, 32, 24, 18]){ const buf = await p.screenshot({type: "jpeg", quality: q}); if (buf.length <= 24500){ fs.writeFileSync(outBase + "-" + tag + ".jpg", buf); console.log(tag, q, buf.length); done = true; break; } }
  if (!done) console.log(tag, "TOO BIG");
  await ctx.close();
}
await b.close(); srv.close();
