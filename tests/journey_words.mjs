// Member journey sweep, part 3 (Dec 6, 2026; Matthew: "go through literally everything and fix little things like this and make sure
// everything runs orderly and personalized"). Made-up members, API mocked, no live data:
//   - the recap after a lift doesn't tell a walker or lifter to keep "the run" easy or ask about lifting hurting their runs
//   - Settings > Help > How Mileset works describes the member's own plan (no "goal race" and "run paces" for a lose-weight member,
//     a surplus for a gain member), and stays as it was for a race runner
//   - the day-7 tip says workouts (not only runs) check off from a watch
// Run: node tests/journey_words.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8145;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const dw = n => (new Date(Date.now() + n * 864e5).getDay() + 6) % 7, mon = n => day(n - dw(n));
const body = {heightIn: 68, age: 30, weight: 185, sex: "m", daily: "some", pv: 2, start: mon(-14), built: day(-14)};
const P = {
  walker: {name: "Lena", goal: "everyday", bodyGoal: "lose", fitLevel: "new", cardio: "walk", lifts: 2, liftExp: "New", days: [0, 2, 4, 5], longDay: 5, ...body, goalWeight: 170},
  gainer: {name: "Gus", goal: "everyday", bodyGoal: "gain", fitLevel: "some", cardio: "bike", lifts: 4, liftExp: "Some", days: [0, 1, 3, 4, 5], longDay: 5, ...body, goalWeight: 200},
  marathon: {name: "Mara", goal: "marathon", raceDate: day(100), weekly: 30, longest: 12, prDist: "half", prSec: 6600, lifts: 2, liftExp: "Some", days: [0, 1, 3, 4, 6], longDay: 6, ...body},
};
const acts = [{id: "a1", date: day(-1), type: "lift", name: "Weight Training", minutes: 50, source: "garmin"}];
const ME = prof => ({user: {id: "u1234567", name: prof.name, email: "x@x.test", terms_at: "2026-11-01T00:00:00Z", created: prof.built}, profile: prof, activities: acts, done: [], health: [], weights: [],
  features: {ask: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true, garmin: {available: true, connected: true}, strava: {available: true, connected: false}, settings: {tz: "America/New_York"}});
const b = await chromium.launch();
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; (document.querySelector(".view") || document.body).appendChild(b); b.click(); }, x);
const read = p => p.evaluate(() => document.querySelector("#app").innerText.replace(/\s+/g, " "));
async function member(who){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname; return r.fulfill({json: u === "/api/me" ? ME(P[who]) : u === "/api/settings" ? {settings: {}} : {}}); });
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", JSON.stringify(["a1"])); });
  await p.goto("http://localhost:" + PORT + "/index.html#recap=a1"); await p.waitForSelector(".rc-hero", {timeout: 8000}).catch(() => {}); await p.waitForTimeout(400);
  const out = {recap: await read(p)};
  await GO(p, "set-about"); await p.waitForTimeout(300); out.about = await read(p);
  await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "back"; (document.querySelector(".view") || document.body).appendChild(b); b.click(); }); await p.waitForTimeout(300);
  await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "back"; (document.querySelector(".view") || document.body).appendChild(b); b.click(); }); await p.waitForTimeout(300);
  await p.evaluate(() => { const b = [...document.querySelectorAll("#tabbar button")].find(b => b.dataset.tab === "today"); if (b) b.click(); }); await p.waitForTimeout(400);
  if (await p.$('[data-act="q7pick"][data-v="sync"]')){ await p.evaluate(() => document.querySelector('[data-act="q7pick"][data-v="sync"]').click()); await p.waitForTimeout(400); out.q7 = await read(p); }
  t(!errs.length, who + ": no page errors", errs.join(" | "));
  await ctx.close(); return out;
}
const w = await member("walker");
t(w.recap.includes("Get protein in") && w.recap.includes("How should I progress my lifts") && !w.recap.includes("keep the run truly easy") && !w.recap.includes("hurting my runs"), "walker: the lift recap doesn't talk about runs", w.recap.slice(0, 700));
t(!w.about.includes("goal race") && !w.about.includes("Run paces") && w.about.includes("how active you are now") && w.about.includes("deficit"), "walker: How Mileset works fits an everyday plan", w.about);
t(!!w.q7 && w.q7.includes("your workouts check off on their own"), "walker: the day-7 watch tip says workouts", (w.q7 || "no day-7 card").slice(0, 300));
const g = await member("gainer");
t(g.about.includes("surplus") && !g.about.includes("deficit"), "gainer: How Mileset works says surplus, not deficit", g.about);
const m = await member("marathon");
t(m.recap.includes("keep the run truly easy") && m.recap.includes("hurting my runs"), "marathon: the lift recap still protects the runs", m.recap.slice(0, 700));
t(m.about.includes("goal race") && m.about.includes("Run paces") && m.about.includes("today's run"), "marathon: How Mileset works unchanged for a runner", m.about);
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all journey word checks passed"); process.exit(bad ? 1 : 0);
