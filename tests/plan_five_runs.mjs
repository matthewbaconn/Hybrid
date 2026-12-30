// A runner who picks 5 run days on a tiny weekly number still gets 5 runs (Dec 30, task 126: a member got 2 runs of
// 2.4 km and 3 rest days). Plans built before Dec 30, the day this went live, keep their shape.
//   node tests/plan_five_runs.mjs     (also run from tests/plan_features.mjs)
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const runs = w => w.days.flatMap(d => d.sessions).filter(s => s.type !== "lift" && s.mi);
const runDays = w => w.days.filter(d => d.sessions.some(s => s.type !== "lift" && s.mi)).length;
const base = {goal: "fitness", raceDate: null, longest: 3, days: [0, 1, 3, 4, 6], longDay: 6, lifts: 0, pv: 4, built: "2026-12-30"};
for (const weekly of [3, 5, 6]){
  const W = HP.buildPlan({...base, weekly}, "2026-12-30").weeks;
  const early = W.slice(0, 2);
  t(early.every(w => runDays(w) === 5), weekly + " mi a week, 5 run days: first two weeks have 5 runs (" + early.map(runDays).join(",") + ")");
  t(early.every(w => runs(w).every(s => s.mi >= 1)), weekly + " mi a week: no run under 1 mi");
  t(early.every(w => { const L = w.days.flatMap(d => d.sessions).find(s => s.type === "long"); return !L || runs(w).every(s => s.mi <= L.mi); }), weekly + " mi a week: the long run stays the longest");
  t(W[0].miles <= 7, weekly + " mi a week: the lifted first week stays small (" + W[0].miles + " mi)");
}
// a bigger week is not touched
const a = HP.buildPlan({...base, weekly: 20}, "2026-12-30").weeks.map(w => w.miles).join(","), b = HP.buildPlan({...base, weekly: 20, built: "2026-12-01", pv: 3}, "2026-12-30").weeks.map(w => w.miles).join(",");
t(a === b, "20 mi a week is the same on old and new plans (" + a.split(",").slice(0, 4) + ")");
// an older saved plan keeps its week exactly (the app rebuilds from the saved profile on every load)
const old = HP.buildPlan({...base, weekly: 3, built: "2026-12-01", pv: 3}, "2026-12-30").weeks[0];
t(runDays(old) === 2, "a plan built before Dec 21 keeps its old shape (" + runDays(old) + " runs)");
// so does one built the day before this went live (Dec 30: it reshaped every plan built since Dec 21)
for (const built of ["2026-12-21", "2026-12-29"]) for (const rw of [{}, {rwFit: 1}]){ const w = HP.buildPlan({...base, ...rw, weekly: 3, built}, "2026-12-30").weeks[0]; t(runDays(w) === 2 && w.miles === 3, "a plan built " + built + " keeps its old shape (" + runDays(w) + " runs, " + w.miles + " mi)"); }
// a race plan's race week keeps its own shape
const race = HP.buildPlan({...base, goal: "5k", raceDate: "2027-01-10", weekly: 3}, "2026-12-30").weeks;
t(race.some(w => w.days.some(d => d.sessions.some(s => s.type === "race"))), "a race week still has the race");
console.log(bad ? bad + " FAILED" : "ALL PASS");
export default bad;
if (process.argv[1] && process.argv[1].endsWith("plan_five_runs.mjs")) process.exit(bad ? 1 : 0);
