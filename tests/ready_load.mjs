// Dec 21, 2026: recent training in the readiness score, never from Strava. Run: node tests/ready_load.mjs
import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), HP = createRequire(import.meta.url)("../plan.js");
const H = HP.trainLoad ? HP : globalThis.HP;
let bad = 0, n = 0; const ok = (c, m, d) => { n++; if (!c){ bad++; console.log("FAIL " + m + (d !== undefined ? " " + JSON.stringify(d) : "")); } };
const T = "2027-02-10", add = H.addDays, A = (k, min, o = {}) => ({date: add(T, -k), type: "run", source: "garmin", minutes: min, rpe: 4, ...o});
const steady = (o = {}) => Array.from({length: 40}, (_, i) => i + 1).filter(k => k % 2).map(k => A(k, 45, o));
const spike = (extra, o) => steady(o).map(a => a.date >= add(T, -7) ? {...a, minutes: a.minutes * extra} : a);
const L = (acts, d = T) => H.trainLoad(acts, d, 190), C = {sleep_h: 7.5, sleep_q: 4, soreness: 2, energy: 4, stress: 2};
ok(H.maxHrFor(null) === 0 && H.maxHrFor({age: 30}) === 187, "maxHrFor is there for the app and the server");
// the steps
ok(L(steady()) && L(steady()).pen === 0, "steady training takes nothing off", L(steady()));
ok(L(spike(1.5)).pen === 4 && L(spike(3)).pen === 8, "a jump takes 4, a big jump 8", [L(spike(1.5)), L(spike(3))]);
ok(L(steady().filter(a => a.date >= add(T, -20))) === null, "under 4 weeks of history: nothing");
ok(L([]) === null && L(null) === null && L(steady().slice(0, 4)) === null, "no or few workouts: nothing");
ok(L(steady().map(a => a.date >= add(T, -7) ? {...a, minutes: 10} : a)) === null, "a light week never takes points off");
ok(JSON.stringify(L(steady().concat({...A(0, 300), rpe: 9}))) === JSON.stringify(L(steady())), "today's own workout doesn't move this morning's score");
ok(L(spike(3).map(a => ({...a, date: add(a.date, -60)})), add(T, -60)) === null, "scores before LOAD_FROM don't change");
// Strava never counts
ok(L(spike(3, {source: "strava"})) === null, "Strava-only: not counted");
ok(JSON.stringify(L(steady().concat(steady({source: "strava", minutes: 300}).map(a => ({...a, date: add(T, -2)}))))) === JSON.stringify(L(steady())), "Strava workouts beside a watch's change nothing");
const wear = JSON.stringify({src: "apple", type: "run", minutes: 45, avg_hr: 140});
{ const mk = extra => steady().map(a => ({date: a.date, type: "run", source: "strava", minutes: extra, avg_hr: 199, rpe: 4, wear}));
  ok(L(mk(45)) && JSON.stringify(L(mk(45))) === JSON.stringify(L(mk(500))), "a Strava row with the wearable's own copy counts by the wearable's numbers only");
  ok(H.ownActs(mk(45)).every(a => a.source === "apple" && a.minutes === 45), "the copy counted is never the Strava one");
  for (const w of ["{", "x", "null", 5, JSON.stringify({src: "strava", minutes: 45})]) ok(H.ownActs([{...mk(45)[0], wear: w}]).length === 0, "bad or Strava wear is not counted: " + w); }
ok(H.ownActs([A(1, 45, {source: "apple", wear: "x"})]).length === 0, "a workout Strava wrote into Apple Health isn't counted");
ok(H.ownActs([A(1, 45, {source: "manual"}), A(1, 47)]).length === 1 && H.ownActs([A(1, 45, {source: "manual"}), A(1, 47)])[0].source === "garmin", "typed in and from the watch: once, the watch's");
ok(H.ownActs([A(1, 45, {source: "manual"}), A(1, 45, {source: "manual", type: "lift"})]).length === 2, "two different workouts logged by hand both count");
for (const s of ["garmin", "apple", "oura", "whoop", "coros", "manual"]) ok(L(spike(3, {source: s})).pen === 8, s + " counts");
// the score: exactly the old one minus the points, for every check-in and watch combination
for (const sleep_h of [3, 5, 6.5, 8]) for (const q of [1, 3, 5]) for (const sore of [1, 3, 5]) for (const en of [1, 3, 5]) for (const sig of [null, {pen: 0, notes: []}, {pen: 14, notes: ["HRV 20% below your normal"]}]){
  const c = {sleep_h, sleep_q: q, soreness: sore, energy: en, stress: 3}, r0 = H.readiness(c, sig);
  ok(JSON.stringify(H.readiness(c, sig, null)) === JSON.stringify(r0) && JSON.stringify(H.readiness(c, sig, L(steady()))) === JSON.stringify(r0), "no jump: same score as before");
  for (const x of [1.5, 3]){ const l = L(spike(x)), r = H.readiness(c, sig, l); ok(r.score === Math.max(0, r0.score - l.pen) && r.level >= r0.level && r.watch.includes(l.note), "a jump: exactly " + l.pen + " off", [r0, r]); } }
{ const sig = {sleep_h: 7.5, sleep_score: 80, pen: 0, notes: []}, l = L(spike(3)), a = H.readiness(null, sig), b = H.readiness(null, sig, l);
  ok(b.score === a.score - 8 && b.watchOnly, "watch only: the same 8 off"); ok(H.readiness(null, null, l) === null, "no sleep and no check-in: still no score"); }
// the coach's copy
const w = fs.readFileSync(path.join(ROOT, "api/worker.js"), "utf8");
ok(!/HP\.readiness\(/.test(w.replace(/const readyOf = .*/, "")), "the server works every score out through readyOf");
ok(/own: \(U\.own \|\| \[\]\)\.filter\(a => !NO_AI\.has\(a\.source\)\)/.test(w), "the coach's copy drops every source the AI may not read");
console.log(bad ? bad + " of " + n + " failed" : "ok: " + n + " checks"); process.exit(bad ? 1 : 0);
