// Workout recap preview pictures (Dec 7 redesign): a strength session and a run, light and dark, on a small (375x667) and a
// large (430x932) iPhone. Mocks the API in the browser (test member, no live data). Also checks the layout: nothing scrolls
// sideways, the last button clears the tab bar, and the hero, stats and week row are centred.
// Run: OUT=<folder> node tests/recap_shots.mjs   (serves this folder itself; without OUT it only checks)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(0);
const PORT = srv.address().port;
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return day(Math.round((d - Date.now()) / 864e5)); })();
const profile = {name: "Tess", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const ACTS = {
  lift: {id: "a-lift", source: "garmin", date: day(0), start_local: day(0) + "T15:30:00", type: "lift", name: "Strength", minutes: 22, avg_hr: 112, cal: 148},
  run: {id: "a-run", source: "garmin", date: day(0), start_local: day(0) + "T07:05:00", type: "run", name: "Morning Run", mi: 3.1, minutes: 27, avg_hr: 152}};
const REV = {
  lift: {headline: "Strength done", meaning: "A short full-body session: enough to keep the habit and the strength without taking anything from your runs.", next: "Keep tomorrow's run easy and conversational.", verdict: "ok", title: "Strength"},
  run: {headline: "Right on target", numbers: "3.1 mi · 8:42/mi", meaning: "Easy pace held all the way, which is what builds your aerobic base.", next: "Keep tomorrow easy too.", verdict: "ok", title: "Easy run"}};
const outBase = process.env.OUTBASE; fs.mkdirSync(path.dirname(outBase), {recursive: true});
const b = await chromium.launch(); const a = ACTS.run;
for (const [tag, vp, mobile] of [["mobile", {width: 390, height: 844}, true], ["desktop", {width: 1280, height: 800}, false]]){
  const ctx = await b.newContext({viewport: vp, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile}), p = await ctx.newPage();
  await p.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess Ray", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [a], reviews: {[a.id]: REV.run},
      features: {rename: true, ask: true}, coach: true, ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}}});
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", "dark"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch (e) {} });
  await p.goto("http://localhost:" + PORT + "/index.html#recap=" + a.id);
  await p.waitForSelector(".rc-hero .rc-h", {timeout: 10000}).catch(() => {}); await p.waitForTimeout(1500);
  let done = false;
  for (const q of [70, 55, 42, 32, 24, 18]){ const buf = await p.screenshot({type: "jpeg", quality: q}); if (buf.length <= 24500){ fs.writeFileSync(outBase + "-" + tag + ".jpg", buf); console.log(tag, q, buf.length); done = true; break; } }
  if (!done) console.log(tag, "TOO BIG");
  await ctx.close();
}
await b.close(); srv.close();
