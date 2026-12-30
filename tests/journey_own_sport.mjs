// Member journey sweep, part 2 (Dec 6, 2026; Matthew: "go through literally everything and fix little things like this and make sure
// everything runs orderly and personalized"). Made-up members, API mocked, no live data:
//   - a member whose own sport is CrossFit sees "Your sport" and "By feel", not "Circuit" and "Easy", no "Conversational pace" line and
//     no voice coach for the class
//   - a HYROX member on a station day isn't told "Easy today. Conversational pace"
//   - the sample runner's Today counts the sample workouts that Activities shows (no "Your first workout is today", no
//     "Not checked off" for a run the sample did)
//   - More offers the HYROX calculator to runners and HYROX members, not to a lose-weight walker
// Run: node tests/journey_own_sport.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8144;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const dw = n => (new Date(Date.now() + n * 864e5).getDay() + 6) % 7, mon = n => day(n - dw(n)), today = day(0), td = dw(0);
const body = {heightIn: 68, age: 30, weight: 185, sex: "m", daily: "some", pv: 2};
// CrossFit on today's weekday, plan built today (Day 1). Two or more sport days a week make the first one support work for the sport
// (Easy cardio + mobility), so today is the only one here: that makes it the class itself.
const crossfit = {name: "Cris", goal: "everyday", bodyGoal: "maintain", fitLevel: "regular", cardio: "own", otherSport: "CrossFit", cardioDays: [td], lifts: 2, liftExp: "Some",
  days: [td, (td + 1) % 7, (td + 3) % 7, (td + 4) % 7], longDay: (td + 5) % 7, ...body, start: mon(0), built: today};
// a HYROX plan in its build weeks whose session today is station work (searched, so the test runs on any weekday)
let hyrox = null;
for (const ld of [0, 1, 2, 3, 4, 5, 6]) for (const n of [3, 4, 5]) { if (hyrox) break;
  const days = [...new Set([td, ...[1, 2, 3, 4, 5, 6].map(k => (td + k) % 7)])].slice(0, n + 1), prof = {name: "Hal", goal: "hyrox", raceDate: day(60), hours: 6, weekly: 15, longest: 6, prDist: "none", lifts: 2, liftExp: "Some", days, longDay: ld, ...body, start: mon(-28), built: day(-28)};
  const d = HP.dayOf(HP.buildPlan(prof, today), today); if (d && d.sessions.length && d.sessions.every(s => s.type === "hyrox" || s.type === "lift") && d.sessions.some(s => s.type === "hyrox")) hyrox = prof; }
const walker = {name: "Lena", goal: "everyday", bodyGoal: "lose", fitLevel: "new", cardio: "walk", lifts: 2, liftExp: "New", days: [0, 2, 4, 5], longDay: 5, ...body, start: mon(-14), built: day(-14)};
const half = {name: "Hana", goal: "half", raceDate: day(70), weekly: 20, longest: 8, prDist: "none", lifts: 2, liftExp: "Some", days: [0, 2, 4, 6], longDay: 6, ...body, start: mon(-14), built: day(-14)};
const ME = prof => ({user: {id: "u1", name: prof.name, email: "x@x.test", terms_at: "2026-11-01T00:00:00Z", created: prof.built}, profile: prof, activities: [], done: [], health: [], weights: [],
  features: {}, ai: {on: true, asked: true, needs: false, available: true}, coach: true, garmin: {available: true, connected: false}, strava: {available: true, connected: false}, settings: {tz: "America/New_York"}});
const b = await chromium.launch();
const TAB = (p, x) => p.evaluate(x => { const b = [...document.querySelectorAll("#tabbar button")].find(b => b.dataset.tab === x); if (b) b.click(); }, x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; (document.querySelector(".view") || document.body).appendChild(b); b.click(); }, x);
const read = p => p.evaluate(() => document.querySelector("#app").innerText.replace(/\s+/g, " "));
async function member(name, prof, screens){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: new URL(r.request().url()).pathname === "/api/me" ? ME(prof) : {}}));
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(2000);
  const out = {};
  for (const s of screens){ if (["today", "plan"].includes(s)) await TAB(p, s); else await GO(p, s); await p.waitForTimeout(350); out[s] = await read(p); }
  out.chip = await p.evaluate(() => [...document.querySelectorAll(".sess .chip")].map(e => e.textContent).join("|"));
  out.play = await p.evaluate(() => !!document.querySelector('[data-act="play"]'));
  t(!errs.length, name + ": no page errors", errs.join(" | "));
  await ctx.close(); return out;
}
const c = await member("crossfit", crossfit, ["today", "session"]);
t(c.today.includes("CrossFit") && !c.today.includes("Conversational pace") && !c.today.includes("talks you through it"), "crossfit: Today's line fits the class, no voice coach promise", c.today.slice(0, 500));
t(c.chip === "Your sport" && c.session.includes("By feel") && !c.session.includes("Circuit"), "crossfit: the session says Your sport and By feel (chip: " + c.chip + ")", c.session.slice(0, 400));
t(!c.play, "crossfit: no Start with my phone for the class");
t(!!hyrox, "found a HYROX station day for today's weekday");
if (hyrox){ const h = await member("hyrox", hyrox, ["today"]);
  t(!h.today.includes("Conversational pace") && /Station day|the skill HYROX tests/.test(h.today), "hyrox: a station day isn't called easy, and says what it's for", h.today.slice(0, 400)); }
const w = await member("walker", walker, ["plan"]), r = await member("half", half, ["plan"]);
t(!w.plan.includes("HYROX calculator"), "walker: Plan has no HYROX calculator");
t(r.plan.includes("HYROX calculator"), "half marathon: Plan keeps the HYROX calculator");
// the sample runner (signed out, "Look around with a sample runner")
{ const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  // Dec 7: the sample's 3 workouts sit in the days just before "now", so on a Monday they all land in last week. Pin this
  // browser to the Friday of the current week (noon) so "this week" always holds them, whatever day the test runs.
  { const n = new Date(), fri = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + 4, 12); await p.clock.setFixedTime(fri); }
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: {left: 80}}));
  await ctx.addInitScript(() => { localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hp-intro-seen", "1"); });
  await p.goto("http://localhost:" + PORT + "/?fr=current"); await p.waitForSelector('[data-act="sample"]', {timeout: 15000});
  await p.evaluate(() => document.querySelector('[data-act="sample"]').click()); await p.waitForTimeout(1200);
  const td_ = await read(p); await TAB(p, "activities"); await p.waitForTimeout(400); const ac = await read(p);
  t(!errs.length, "sample: no page errors", errs.join(" | "));
  t(/This week · .*3 workouts/.test(ac) || /Morning easy run .*Upper body strength .*Tempo by the beach/.test(ac), "sample: Activities shows the 3 sample workouts", ac.slice(0, 200));
  t(!td_.includes("Your first workout is today") && !td_.includes("Not checked off"), "sample: Today doesn't say the sample runner never trained", td_.slice(0, 900));
  t(/\b[1-9]\d?\/\d+ This week sessions done/.test(td_), "sample: Today's This week counts the sample workouts", td_.slice(0, 900));
  await ctx.close(); }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all journey checks passed"); process.exit(bad ? 1 : 0);
