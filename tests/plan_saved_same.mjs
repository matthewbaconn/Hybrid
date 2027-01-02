// Members' saved plans must not change when the app is updated (Dec 23, 2026, Build 13). The app rebuilds every plan from the saved
// profile each time it opens, so a change in plan.js can quietly reshape plans people are already training on.
// This builds plans the way they were saved at every stage of the app (each plan version, with and without the newer stamps, with moved,
// skipped and added workouts, time off, hurt, other races, easy weeks), on three days of the plan, with this plan.js and with
// main's, and wants them identical: the plan, the day's food, the watch workouts, the readiness numbers. Made-up profiles only.
// Run: OLD=<another plan.js> NEW=<the newer one, this folder's plan.js by default> node tests/plan_saved_same.mjs   (no OLD: main's copy, read with git)
import {createRequire} from "node:module"; import {execFileSync, spawn} from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const req = createRequire(import.meta.url), root = new URL("..", import.meta.url).pathname;
let old = process.env.OLD; const NEW = path.resolve(process.env.NEW || root + "plan.js");   // NEW=api/next/plan.js: the server's copy
if (!old){ old = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "oldplan-")), "plan.js");
  let src; for (const ref of ["origin/main", "FETCH_HEAD"]) try { src = execFileSync("git", ["show", ref + ":plan.js"], {cwd: root, maxBuffer: 64e6, stdio: ["ignore", "pipe", "ignore"]}); break; } catch(e){}
  if (!src){ console.log("FAIL main's plan.js can't be read here: set OLD"); process.exit(1); } fs.writeFileSync(old, src); }
const [PART, PARTS] = (process.env.ONLY || "").split("/").map(Number);
if (!PARTS){ const N = Math.max(1, os.cpus().length);
  const c = await Promise.all(Array.from({length: N}, (_, i) => new Promise(r => spawn(process.execPath, [new URL(import.meta.url).pathname], {stdio: "inherit", env: {...process.env, OLD: old, ONLY: i + "/" + N}}).on("exit", r))));
  console.log(c.every(x => x === 0) ? "ALL PASS" : "PROBLEMS"); process.exit(c.every(x => x === 0) ? 0 : 1); }
if (!globalThis.HYU) try { req("../units.js"); } catch(e){}
req(path.resolve(old)); const A = globalThis.HP; delete globalThis.HP; req(NEW); const B = globalThis.HP;
const J = JSON.stringify, start = "2026-11-30", add = B.addDays;
const goals = ["5k", "10k", "half", "marathon", "50k", "fitness", "everyday", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike"];
const who = {new: {weekly: 0, longest: 0, prDist: "none", days: [1, 3, 5], longDay: 5, lifts: 2, liftExp: "New", hours: 3, daily: "low"},
  some: {weekly: 18, longest: 6, prDist: "5k", prSec: 1620, days: [0, 2, 3, 5], longDay: 5, lifts: 2, liftExp: "Some", hours: 6, daily: "some"},
  strong: {weekly: 45, longest: 16, prDist: "half", prSec: 5400, days: [0, 1, 2, 3, 4, 5], longDay: 6, lifts: 3, liftExp: "Regular", hours: 11, daily: "some"},
  nodays: {weekly: 12, longest: 4, prDist: "none", days: [], longDay: 5, lifts: 0, liftExp: "New", hours: 4}};
const stamp = {none: {}, nov: {built: "2026-11-28"}, v2: {built: "2026-12-05", pv: 2}, v3: {built: "2026-12-15", pv: 3}, v4: {built: "2026-12-21", pv: 4}, v12: {built: "2026-12-23", pv: 4, rwFit: 1}, v12long: {built: "2026-12-23", pv: 4, rwFit: 1, longPeak: 18, longGoal: "marathon"}};
const did = {plain: {}, moved: {swaps: [[add(start, 8), add(start, 10)], [add(start, 27), add(start, 28)]], skips: [add(start, 9) + "-0", add(start, 24) + "-0"], autoMv: [add(start, 22)]},
  added: {adds: [{id: "x1", date: add(start, 26), kind: "walk", title: "Walk", min: 30}], events: [{date: add(start, 33), name: "Town 5K", mi: 3.1}], busy: [add(start, 25)]},
  off: {pauses: [{from: add(start, 14), to: add(start, 20), why: "sick"}]}, hurt: {hurt: {kind: "easy", from: add(start, 21), to: add(start, 27)}}, sore: {hurt: {part: "knee", kind: "sore", from: add(start, 23)}}};
const sizeOf = f => (fs.readFileSync(f, "utf8").match(/const SIZE_FROM = "([\d-]+)"/) || [])[1], SIZED = sizeOf(path.resolve(old)) ? null : sizeOf(NEW);   // null once both copies have it
let sized = 0, n = 0, bad = 0, at = 0, both = 0; const seen = {};
const run = f => { try { return J(f()); } catch(e){ return "threw " + e.message; } };
const same = (what, f, tag) => { n++; const a = run(() => f(A)), b = run(() => f(B)); if (a === b){ if (a && a.startsWith("threw")){ if (!both++) console.log("both refuse: " + what + " " + tag + " " + a.slice(0, 120)); } return; } bad++; if ((seen[what] = (seen[what] || 0) + 1) < 4) console.log("FAIL " + what + ": " + tag + (/threw/.test(a + "" + b) ? " " + String(a).slice(0, 80) + " / " + String(b).slice(0, 80) : "")); };
for (const goal of goals) for (const [w, L] of Object.entries(who)) for (const [s, S] of Object.entries(stamp)) for (const [d, D] of Object.entries(did)) for (const wk of [6, 14, 22]){
  if (at++ % PARTS !== PART) continue;
  const race = !["fitness", "everyday"].includes(goal), p = {name: "T", goal, raceDate: race ? add(start, wk * 7 - 2) : null, age: 34, sex: wk === 14 ? "f" : "m", weight: 165, height: 68, start, ...L, ...S, ...D};
  if (!race && wk > 6) continue;
  for (const today of ["2026-12-14", "2026-12-23", "2027-01-05"]){ const tag = [goal, w, s, d, wk, today].join(" ");
    same("plan", H => H.buildPlan(structuredClone(p), today), tag);
    const food = when => H => { const pl = H.buildPlan(structuredClone(p), today); return [0, 3, 6].map(k => add(today, k)).filter(when).map(x => H.fuel(pl, {}, [], x)); };
    same("food", food(x => !SIZED || x < SIZED), tag);
    // from SIZED on, short workouts add less food on purpose (#890): the target may only go down, protein stays, nothing goes missing
    if (SIZED){ const [x, y] = [A, B].map(H => food(z => z >= SIZED)(H)); n++; x.forEach((o, i) => { const v = y[i], ok = J(o) === J(v) || (v.cal < o.cal && v.cal >= 1200 && v.pro === o.pro && v.carb <= o.carb && v.carb >= 100 && v.fat >= 45);
      if (J(o) !== J(v)) sized++; if (!ok){ bad++; if ((seen.sized = (seen.sized || 0) + 1) < 4) console.log("FAIL food after " + SIZED + ": " + tag + " " + J([o.cal, o.pro, o.carb, o.fat]) + " / " + J([v.cal, v.pro, v.carb, v.fat])); } }); }
    if (d === "plain" || d === "moved") same("watch", H => { const pl = H.buildPlan(structuredClone(p), today); return pl.weeks.slice(2, 5).flatMap(x => x.days.flatMap(y => y.sessions.map(z => [H.garminWorkout(pl, z), H.appleWorkout(pl, z)]))); }, tag);
  } }
console.log(n + " comparisons" + (both ? ", " + both + " where both copies refuse" : "") + (sized ? ", " + sized + " food days smaller on purpose" : "") + ": " + (bad ? bad + " differ" : "all the same")); process.exit(bad || both > n / 20 ? 1 : 0);   // a check that only ever refuses proves nothing
