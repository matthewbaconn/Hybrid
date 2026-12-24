// Member journey sweep (Dec 6, 2026; Matthew: "go through literally everything and fix little things like this and make sure
// everything runs orderly and personalized"). Opens the app as made-up members whose plans have no running (lose weight with walks,
// a 5K swim) and as a marathon runner, with the API mocked (no live data), and checks that each sees words that fit their plan:
//   - no race prediction, "5K to marathon" or run paces for a plan with no running, and no "Running now 0 mi" in Your setup
//   - "best time to train" and "Workout time" instead of "best time to run" and "Running" when the plan has no runs
//   - Weekly hours (not Weekly miles) as the title of a plan counted in hours
//   - the Day 1 card says workouts from Strava or Garmin check off, not only runs
//   - the marathon runner still sees all of the running parts
// Run: node tests/journey_personas.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8143;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const dw = n => (new Date(Date.now() + n * 864e5).getDay() + 6) % 7, mon = n => day(n - dw(n));
const body = {heightIn: 66, age: 34, weight: 190, sex: "f", daily: "some", start: mon(-14), built: day(-14), pv: 2};
const P = {
  walker: {name: "Lena", goal: "everyday", bodyGoal: "lose", fitLevel: "new", cardio: "walk", lifts: 2, liftExp: "New", days: [0, 2, 4, 5], longDay: 5, ...body, goalWeight: 170},
  swimmer: {name: "Sam", goal: "swim", swimEvent: "5000", raceDate: day(90), hours: 4, swimLevel: "ok", lifts: 1, liftExp: "Some", days: [1, 3, 5], longDay: 5, ...body},
  marathon: {name: "Mara", goal: "marathon", raceDate: day(100), goalSec: 14400, weekly: 30, longest: 12, prDist: "half", prSec: 6600, lifts: 2, liftExp: "Some", days: [0, 1, 3, 4, 6], longDay: 6, ...body},
  // a brand-new walker on day 1 (plan built today, every day a training day so today has a session)
  newWalker: {name: "Dee", goal: "everyday", bodyGoal: "lose", fitLevel: "new", cardio: "walk", lifts: 2, liftExp: "New", days: [0, 1, 2, 3, 4, 5, 6], longDay: 5, ...body, start: mon(0), built: day(0)},
};
const acts = [{id: "a1", date: day(-1), type: "lift", name: "Weight Training", minutes: 50, source: "garmin"}, {id: "a2", date: day(-3), type: "run", name: "Run", mi: 3.1, minutes: 30, source: "garmin"}];
const ME = prof => ({user: {id: "u1", name: prof.name, email: "x@x.test", terms_at: "2026-11-01T00:00:00Z", created: prof.built}, profile: prof, activities: prof.built === day(0) ? [] : acts, done: [], health: [], weights: [],
  features: {}, ai: {on: true, asked: true, needs: false, available: true}, coach: true, garmin: {available: true, connected: false}, strava: {available: true, connected: false}, settings: {tz: "America/New_York"}});
const b = await chromium.launch();
const TAB = (p, x) => p.evaluate(x => { const b = [...document.querySelectorAll("#tabbar button")].find(b => b.dataset.tab === x); if (b) b.click(); }, x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; (document.querySelector(".view") || document.body).appendChild(b); b.click(); }, x);
async function texts(who, screens){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: new URL(r.request().url()).pathname === "/api/me" ? ME(P[who]) : {}}));
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", JSON.stringify(["a1", "a2"])); });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(2000);
  const out = {};
  for (const s of screens){ if (["today", "training"].includes(s)) await TAB(p, s); else await GO(p, s); await p.waitForTimeout(350);
    out[s] = await p.evaluate(() => { const bk = [...document.querySelectorAll("#app .ibar-back")]; bk.forEach(e => e.style.setProperty("display", "none", "important")); const t = document.querySelector("#app").innerText.replace(/\s+/g, " "); bk.forEach(e => e.style.removeProperty("display")); return t; }); }   // build 11: the bar's Back label names the screen before; the title comes first after it
  t(!errs.length, who + ": no page errors", errs.join(" | "));
  await ctx.close(); return out;
}
const SCR = ["today", "training", "t-setup", "t-miles", "settings", "set-train", "set-run", "weather"];
const has = (x, s) => x.includes(s);
// a lose-weight member who walks and lifts: no running in the plan
const w = await texts("walker", SCR);
t(!has(w.training, "Race prediction") && !has(w.training, "5K to marathon"), "walker: Progress shows no race prediction", w.training.slice(0, 300));
t(!has(w.training, "Training paces"), "walker: Plan details has no run paces");
t(!has(w["t-setup"], "Running now") && has(w["t-setup"], "Cardio Walking") && !has(w["t-setup"], "– h/week"), "walker: Your setup names the cardio, no 0 mi a week", w["t-setup"]);
t(has(w.today, "best time to train") && !has(w.today, "best time to run"), "walker: Today's weather line says best time to train");
t(has(w.weather, "best time to train outside"), "walker: Weather screen says train");
t(has(w["set-train"], "Workout time") && !has(w["set-train"], "By pace"), "walker: Coaching and training shows Workout time, not run settings", w["set-train"]);
t(has(w["set-run"], "Usual workout time") && !has(w["set-run"], "Where you usually run"), "walker: Workout time screen has only the time", w["set-run"]);
t(/^Weekly hours/.test(w["t-miles"].trim()), "walker: the weekly chart screen is titled Weekly hours", w["t-miles"].slice(0, 60));
t(has(w.settings, "Coaching and training Get fitter") && !has(w.settings, "run time") && !has(w["set-run"], "run time"), "walker: Settings names the goal, and nothing asks for a run time", w.settings);
// a 5K swim: a race date, no running
const s = await texts("swimmer", SCR.concat("t-races"));
t(has(s.training, "Race day") && has(s.training, "5K swim") && !has(s.training, "Training paces"), "swimmer: Progress shows race day, no run paces");
t(/^Race day/.test(s["t-races"].trim()) && !has(s["t-races"], "Race predictions"), "swimmer: race screen is titled Race day", s["t-races"].slice(0, 80));
t(/^Weekly hours/.test(s["t-miles"].trim()), "swimmer: Weekly hours title");
t(!has(s["t-setup"], "Running now"), "swimmer: no Running now in Your setup");
// the marathon runner keeps every running part
const m = await texts("marathon", SCR.concat("t-races"));
t(has(m.training, "Race prediction") && has(m.training, "Training paces"), "marathon: Progress keeps the race prediction and paces");
t(has(m.today, "best time to run"), "marathon: Today still says best time to run");
t(has(m["set-train"], "Training paces Running") && has(m["set-run"], "Run by Pace Heart rate Feel") && has(m["set-run"], "Usual run time"), "marathon: keeps every run setting", m["set-run"]);
t(/^Weekly miles/.test(m["t-miles"].trim()) && /^Race predictions/.test(m["t-races"].trim()), "marathon: Weekly miles and Race predictions titles");
t(has(m["t-setup"], "Running now 30 mi/week") && !has(m["t-setup"], "Cardio"), "marathon: Your setup keeps Running now");
// day 1 of a brand-new walker: the Day 1 card doesn't say only runs check off
const n = await texts("newWalker", ["today"]);
t(has(n.today, "Day 1") && has(n.today, "check off on their own") && !has(n.today, "Runs from Strava"), "new walker: Day 1 card says workouts check off", n.today.slice(0, 600));
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all journey persona checks passed"); process.exit(bad ? 1 : 0);
