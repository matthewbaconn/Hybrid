// A running plan always has runs (Dec 21 member audit: 6 saved profiles had no run days, days: [], and their marathon, half,
// 10K and run-fitter plans showed lifts only, week after week). Plan logic only: no server, no member data.
// Run: node tests/plan_no_days.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0; const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const today = "2026-12-21", mon = HP.mondayOf(today);
const base = {name: "T", weekly: 15, longest: 6, prDist: "none", lifts: 2, liftExp: "Some", age: 35, sex: "m", weight: 175, start: mon, built: "2026-12-15", pv: 3};
const shapes = [
  ["10k, 45 mi, short days Mon/Tue, lifts Mon/Thu", {goal: "10k", raceDate: HP.addDays(mon, 74), weekly: 45, longest: 14, longDay: 5, shortDays: [{d: 0, mi: 6}, {d: 1, mi: 6}], liftDays: [0, 3], ownWeek: 1}],
  ["marathon, 13 mi, lifts Tue/Wed/Fri", {goal: "marathon", raceDate: HP.addDays(mon, 119), weekly: 13, longest: 8, longDay: 5, liftDays: [1, 2, 4], ownWeek: 1}],
  ["half, 15 mi, lifts on 5 days", {goal: "half", raceDate: HP.addDays(mon, 132), longest: 13.1, longDay: 4, liftDays: [0, 1, 2, 3, 5], ownWeek: 1}],
  ["run fitter, 70 mi, lifts Mon-Fri", {goal: "fitness", raceDate: null, weekly: 70, longest: 30, longDay: 5, shortDays: [{d: 2, mi: 6}, {d: 4, mi: 6}], liftDays: [0, 1, 2, 3, 4], ownWeek: 1}],
  ["run fitter, 5 mi, no lifts, no long day", {goal: "fitness", raceDate: null, weekly: 5, longest: 12, longDay: null, noLift: true, lifts: 0}]];
for (const [name, x] of shapes){
  const p = {...base, ...x, days: []}, pl = HP.buildPlan(p, today);
  const weeks = pl.weeks.filter(w => w.days.every(d => !d.pre) && !w.days.some(d => d.sessions.some(s => s.type === "race")));
  const runs = w => w.days.filter(d => d.sessions.some(s => ["easy", "long", "workout"].includes(s.type) && s.mi > 0)).length;
  t(weeks.length && weeks.every(w => runs(w) >= 2), name + ": every week has runs (" + weeks.slice(0, 4).map(runs).join(" ") + " ...)");
  t(weeks.every(w => w.days.some(d => !d.sessions.length)), name + ": every week keeps a rest day");
  t(weeks.some(w => w.days.some(d => d.sessions.some(s => s.type === "long"))), name + ": has a long run");
}
// a saved day list is never touched
const kept = HP.daysFallback({goal: "half", days: [1, 3, 5], longDay: 5});
t(JSON.stringify(kept.days) === "[1,3,5]", "a profile with run days keeps them exactly");
t(JSON.stringify(HP.daysFallback({goal: "everyday", days: []}).days) === "[]", "a non-running plan is left to its own day rules");
console.log(bad ? bad + " FAILED" : "ALL PASS");
process.exit(bad ? 1 : 0);
