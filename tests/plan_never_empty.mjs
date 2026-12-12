// Nightly guard (Dec 11, 2026; Matthew: "Make sure nobody gets blank plan on the future like Joao again"): for today's date,
// every kind of plan, every start choice the app offers (today, tomorrow, next Monday, a few weeks out) and races from 1 to
// 104 weeks away, the plan starts on the member's start week and the first 7 days from Day 1 have at least one workout.
// A member who signed up Dec 7 for a race 9 months out saw "Your plan starts Monday, Mar 22" and nothing to do; this would
// have caught it. No server, no network, no member data. Runs nightly (nightly.yml) and in the PR checks (plan_features.mjs).
//   node tests/plan_never_empty.mjs [YYYY-MM-DD]   (default: today)
import "../plan.js";
const HP = globalThis.HP; let bad = 0, n = 0; const fails = [];
const today = process.argv[2] && /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2]) ? process.argv[2] : HP.isoLocal(new Date());
const goals = ["5k", "10k", "half", "marathon", "50k", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike"];
const nextMon = HP.addDays(HP.mondayOf(today), 7);
const starts = [today, HP.addDays(today, 1), nextMon, HP.addDays(nextMon, 21)];
const shapes = [{weekly: 0, longest: 0, days: [1, 4], longDay: 4, lifts: 0}, {weekly: 15, longest: 5, days: [1, 3, 5, 6], longDay: 6, lifts: 2, liftExp: "Some"},
  {weekly: 35, longest: 12, prDist: "half", prSec: 6300, days: [0, 1, 2, 3, 4, 6], longDay: 6, lifts: 3, liftExp: "Regular"}];
for (const goal of goals) for (const sh of shapes) for (const so of starts) for (const wk of [2, 6, 16, 24, 25, 30, 40, 52, 78, 104]) for (const pv of [2, 3]){
  const raceDate = HP.addDays(so, wk * 7 - 2);
  const p = {goal, raceDate, hours: 6, ...sh, start: HP.mondayOf(so), built: today, pv, ...(so > today ? {startOn: so} : {})};
  let pl; try { pl = HP.buildPlan(p, today); } catch(e){ bad++; fails.push(goal + " " + wk + "wk: build threw " + e.message); continue; }
  n++;
  const day1 = so, got = Array.from({length: 7}, (_, k) => HP.dayOf(pl, HP.addDays(day1, k))).filter(d => d && d.sessions.length).length;
  if (pl.start > HP.mondayOf(so) || !got){ bad++; if (fails.length < 15) fails.push(goal + " pv" + pv + " " + sh.weekly + "mi/wk, Day 1 " + so + ", race in " + wk + " wk: plan starts " + pl.start + ", workout days in first week " + got); }
}
fails.forEach(f => console.log("FAIL " + f));
console.log(bad ? bad + " of " + n + " plans FAILED (empty first week from Day 1)" : "ALL PASS (" + n + " plans, " + today + ")");
export default bad;
if (process.argv[1] && process.argv[1].endsWith("plan_never_empty.mjs")) process.exit(bad ? 1 : 0);
