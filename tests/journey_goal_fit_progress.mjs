// Every screen works toward what the member signed up for (Dec 7, 2026; Matthew: "fix anything else like this, make it personalized
// to each person. everything should be working towards what they signed up for"). Part 2, Progress: made-up members, API mocked,
// no live data. Checks that:
//   - members who don't run (lifter, lose weight, maintain, soccer, CrossFit, cyclist, swimmer) see no Easy vs hard, no Running
//     focus and no "Log or sync runs"; they see Your mix (their own sport by name) and bests from their own sport
//   - a lose-weight or build-muscle member sees their weight against their goal weight
//   - every runner keeps Running focus, pace vs heart rate and run records
//   - Today's Fuel ahead calls the workout what it is: only a run is "the run" (Dec 24: a soccer player ate "for the run")
// Dec 24: updated for the Build 11 Progress page (Personal records, Body weight with To goal and Weekly pace).
// Run: node tests/journey_goal_fit_progress.mjs  (serves this folder itself)
const PORT = 8162;
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + String(extra).slice(0, 400))); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const dw = n => (new Date(Date.now() + n * 864e5).getDay() + 6) % 7, mon = n => day(n - dw(n));
// made-up members, one per kind of goal (no live data; the API is mocked)
const body = {heightIn: 68, age: 30, weight: 185, sex: "m", daily: "some", start: mon(-14), built: day(-14), pv: 2};
const P = {
  soccer: {name: "Sol", goal: "everyday", bodyGoal: "maintain", fitLevel: "regular", cardio: "own", otherSport: "Soccer", cardioDays: [1, 3], lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 5], longDay: 5, ...body},
  lifter: {name: "Leo", goal: "everyday", bodyGoal: "gain", fitLevel: "regular", cardio: "walk", lifts: 4, liftExp: "Experienced", days: [0, 1, 3, 4, 5], longDay: 5, ...body, goalWeight: 195},
  lose: {name: "Lena", goal: "everyday", bodyGoal: "lose", fitLevel: "new", cardio: "walk", lifts: 2, liftExp: "New", days: [0, 2, 4, 5], longDay: 5, ...body, sex: "f", weight: 190, goalWeight: 165},
  maintain: {name: "Mo", goal: "everyday", bodyGoal: "maintain", fitLevel: "some", cardio: "mix", lifts: 2, liftExp: "Some", days: [0, 2, 4, 6], longDay: 6, ...body},
  cyclist: {name: "Cy", goal: "bike", bikeEvent: "100", raceDate: day(100), hours: 7, longRide: 40, lifts: 1, liftExp: "Some", days: [1, 3, 5, 6], longDay: 5, ...body},
  swimmer: {name: "Sam", goal: "swim", swimEvent: "5000", raceDate: day(90), hours: 4, swimLevel: "ok", lifts: 1, liftExp: "Some", days: [1, 3, 5], longDay: 5, ...body},
  tri: {name: "Tri", goal: "tri_olympic", raceDate: day(100), hours: 7, swimLevel: "ok", longRide: 25, weekly: 15, longest: 6, prDist: "none", lifts: 1, liftExp: "Some", days: [0, 1, 2, 3, 5, 6], longDay: 5, ...body},
  hyrox: {name: "Hal", goal: "hyrox", raceDate: day(60), hours: 6, weekly: 15, longest: 6, prDist: "none", lifts: 2, liftExp: "Some", days: [0, 1, 3, 4, 5], longDay: 5, ...body},
  crossfit: {name: "Cris", goal: "everyday", bodyGoal: "maintain", fitLevel: "regular", cardio: "own", otherSport: "CrossFit", cardioDays: [0, 2, 4], lifts: 1, liftExp: "Some", days: [0, 2, 4, 5], longDay: 5, ...body},
  ultra: {name: "Uma", goal: "50k", raceDate: day(120), weekly: 35, longest: 14, prDist: "marathon", prSec: 15000, lifts: 1, liftExp: "Some", days: [0, 1, 3, 4, 5, 6], longDay: 5, ...body},
  beg5k: {name: "Bea", goal: "5k", raceDate: day(70), weekly: 3, longest: 2, prDist: "none", lifts: 1, liftExp: "New", days: [1, 3, 5], longDay: 5, ...body},
  marathon: {name: "Mara", goal: "marathon", raceDate: day(100), goalSec: 14400, weekly: 30, longest: 12, prDist: "half", prSec: 6600, lifts: 2, liftExp: "Some", days: [0, 1, 3, 4, 6], longDay: 6, ...body},
};
const A = (id, n, type, name, x) => ({id, date: day(n), type, name, minutes: 45, source: "garmin", ...x});
const ACTS = {
  soccer: [A("s1", -1, "other", "Soccer"), A("s2", -2, "lift", "Strength")], lifter: [A("l1", -1, "lift", "Strength"), A("l2", -2, "walk", "Walk", {mi: 2})],
  lose: [A("w1", -1, "walk", "Walk", {mi: 2.5}), A("w2", -2, "lift", "Strength")], maintain: [A("m1", -1, "bike", "Ride", {mi: 12}), A("m2", -3, "walk", "Walk", {mi: 2})],
  cyclist: [A("c1", -1, "bike", "Ride", {mi: 30, minutes: 110}), A("c2", -3, "bike", "Ride", {mi: 18})], swimmer: [A("w1", -1, "swim", "Pool Swim", {mi: 1.2}), A("w2", -3, "swim", "Pool Swim", {mi: 1})],
  tri: [A("t1", -1, "swim", "Pool Swim", {mi: 1}), A("t2", -2, "bike", "Ride", {mi: 20}), A("t3", -3, "run", "Run", {mi: 4})], hyrox: [A("h1", -1, "run", "Run", {mi: 4}), A("h2", -2, "lift", "Strength")],
  crossfit: [A("x1", -1, "other", "CrossFit"), A("x2", -3, "other", "CrossFit")], ultra: [A("u1", -1, "run", "Trail Run", {mi: 10}), A("u2", -3, "run", "Run", {mi: 6})],
  beg5k: [A("b1", -2, "run", "Run", {mi: 1.5})], marathon: [A("r1", -1, "run", "Run", {mi: 8}), A("r2", -3, "run", "Run", {mi: 5})],
};
const ME = (k, prof, x) => ({user: {id: "u1", name: prof.name, email: "x@x.test", terms_at: "2026-11-01T00:00:00Z", created: prof.built}, profile: prof, activities: ACTS[k] || [], done: [], health: [], weights: [],
  features: {}, ai: {on: true, asked: true, needs: false, available: true}, coach: true, garmin: {available: true, connected: false}, strava: {available: true, connected: false}, settings: {tz: "America/New_York"}, ...(x || {})});
const b = await chromium.launch();
const TAB = (p, x) => p.evaluate(x => { const b = [...document.querySelectorAll("#tabbar button")].find(b => b.dataset.tab === x); if (b) b.click(); }, x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; (document.querySelector(".view") || document.body).appendChild(b); b.click(); }, x);
// opens the app as member k and returns the text of each screen (tabs by name, other screens by id; "act:<a>" clicks a data-act button)
async function texts(k, screens, extra){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: new URL(r.request().url()).pathname === "/api/me" ? ME(k, P[k], extra) : {}}));
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", "[]"); });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(1800);
  const out = {};
  for (const s of screens){
    if (s.startsWith("act:")) await p.evaluate(x => { const e = document.querySelector('[data-act="' + x + '"]'); if (e) e.click(); }, s.slice(4));
    else if (["today", "plan", "training", "activities"].includes(s)) await TAB(p, s); else await GO(p, s);
    await p.waitForTimeout(350);
    out[s] = await p.evaluate(() => (document.querySelector(".sheet.asks") && document.querySelector(".sheet.asks").offsetParent ? document.querySelector(".sheet.asks").innerText + " " : "") + document.querySelector("#app").innerText.replace(/\s+/g, " "));
  }
  t(!errs.length, k + ": no page errors", errs.join(" | "));
  await ctx.close(); return out;
}
const runners = ["tri", "hyrox", "ultra", "beg5k", "marathon"];
const W = n => Array.from({length: n}, (_, i) => ({date: day(-i), lb: 190 - (n - i) * .1}));   // a slow drop over n days
for (const k of Object.keys(P)){
  const x = (await texts(k, ["training"], k === "lose" ? {weights: W(35)} : k === "lifter" ? {weights: W(35)} : null)).training.replace(/Plan details.*/, "");
  if (runners.includes(k)){ t(x.includes("Running focus") && x.includes("Pace vs heart rate") && /Personal records Longest run /.test(x), k + ": runner keeps Running focus, pace vs heart rate and run records", x.slice(0, 300)); continue; }
  t(!x.includes("Run miles") && !x.includes("Easy vs hard") && !x.includes("Pace vs heart rate") && !x.includes("Longest run") && !x.includes("Running focus") && !x.includes("No runs in") && !x.includes("sync runs") && x.includes("Your mix"), k + ": no running stats, Your mix instead", x.slice(0, 400));
  if (k === "soccer") t(/Your mix .*Soccer 45m/.test(x), "soccer: Your mix names Soccer");
  if (k === "crossfit") t(/Your mix .*CrossFit 1h 30m/.test(x), "crossfit: Your mix names CrossFit");
  if (k === "cyclist") t(x.includes("Longest ride") && x.includes("30 mi"), "cyclist: longest ride in Your bests", x.slice(-500));
  if (k === "swimmer") t(x.includes("Longest swim") && x.includes("2,112 yd"), "swimmer: longest swim in yards", x.slice(-500));
  if (k === "lose") t(/Body weight 18\d\.\d ?lb, 7-day average Goal 165 lb/.test(x) && /2\d\.\d lb To goal/.test(x) && /-0\.\d lb Weekly pace/.test(x), "lose: weight against the 165 lb goal", x.slice(0, 600));
  if (k === "lifter") t(/Body weight 18\d\.\d ?lb, 7-day average Goal 195 lb/.test(x) && /\d\.\d lb To goal/.test(x), "lifter (gain): Body weight card toward the goal", x.slice(600, 1300));
  if (k === "maintain" || k === "soccer") t(!x.includes("Body weight"), k + ": no weight goal card without a weight goal");
}
// Fuel ahead on Today: the word for the workout, or "today's training" when the number covers two of them. Today's own workout is put there by picking today as a training day.
const td = (new Date().getDay() + 6) % 7, only = {days: [td, (td + 2) % 7, (td + 4) % 7], cardioDays: [td, (td + 2) % 7], longDay: (td + 2) % 7, lifts: 0, liftDays: []};
for (const [k, word, not] of [["soccer", "workout", /for the run|After the run/], ["cyclist", "ride", /for the run|After the run/], ["swimmer", "swim", /for the run|After the run/], ["marathon", "run", /for the (ride|swim|workout)/]]){
  const keep = P[k]; P[k] = {...keep, ...only};
  const x = (await texts(k, ["today"])).today, f = (x.match(/Fuel ahead.*/) || [""])[0].slice(0, 500); P[k] = keep;
  t(new RegExp("(for|After) the " + word + "\\b|for today's training").test(f) && !not.test(f), k + ": Fuel ahead says the " + word, f || x.slice(0, 500));
}
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all goal-fit progress checks passed"); process.exit(bad ? 1 : 0);
