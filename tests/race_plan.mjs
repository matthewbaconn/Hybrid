// Race day plan (Dec 23, 2026): the pace for every mile or km lands on the goal time, starts slower than it goes on, and carries the
// same fuel as the Race fueling screen, for every running race, ability and unit. No browser. Run: node tests/race_plan.mjs
import {fileURLToPath} from "node:url";
await import("../plan.js"); const HP = globalThis.HP;
let bad = 0, n = 0; const t = (ok, name) => { n++; if (!ok){ bad++; console.log("FAIL " + name); } };
const MI = {"5k": 3.107, "10k": 6.214, half: 13.109, marathon: 26.219, "50k": 31.07};
const base = (o) => ({name: "A", raceDate: "2027-03-14", raceName: "X", days: [0, 2, 4, 6], longDay: 6, weekly: 25, longest: 9, prDist: "10k", prSec: 3000, lifts: 2, weight: 160, start: "2026-12-01", built: "2026-12-01", pv: 4, age: 30, ...o});
// seconds per mile from a 5:20 front runner to a 16:00 walk-runner, by weekly miles
const WHO = [["front", 320, 60], ["quick", 420, 40], ["middle", 540, 25], ["steady", 660, 16], ["first timer", 780, 8], ["walk-run", 960, 5]];
for (const g of Object.keys(MI)) for (const [who, sec, weekly] of WHO) for (const units of ["us", "metric"]) for (const set of [true, false]){
  const tag = [g, who, units, set ? "goal" : "no goal"].join(" "), plan = HP.buildPlan(base({goal: g, weekly, longest: Math.max(2, weekly / 3), prSec: Math.round(sec * 6.214), goalSec: set ? Math.round(sec * MI[g]) : null}));
  const before = JSON.stringify(plan), R = HP.racePlan(plan, units), per = units === "metric" ? 1.609344 : 1;
  t(!!R, tag + ": has a plan"); if (!R) continue;
  t(JSON.stringify(plan) === before, tag + ": the training plan is untouched");
  t(!/null|NaN/.test(JSON.stringify({...R, fuel: 0, reach: 0})), tag + ": every number is real");
  const sp = HP.raceSplits(plan, units); t(R.goal === sp.goal && (!set || R.goal === Math.round(sec * MI[g])), tag + ": same goal as the race page");
  const last = R.rows[R.rows.length - 1]; t(Math.abs(last.time - R.goal) < .01, tag + ": ends on the goal time");
  let prev = 0, prevN = 0, sum = 0; for (const x of R.rows){ const len = Math.min(x.n, MI[g] * per) - prevN; sum += x.pace / per * (x.part ? MI[g] * per - prevN : len); t(x.time > prev, tag + ": the clock only goes up"); prev = x.time; prevN = x.n; }
  t(Math.abs(sum - R.goal) < 1.5, tag + ": the paces add up to the goal (" + (sum - R.goal).toFixed(1) + " s off)");
  t(R.segs[0].pace > R.segs[1].pace && R.segs[0].pace / R.pace < 1.03, tag + ": starts a little slower, never by much");
  t(R.segs[2].pace <= R.segs[1].pace + .01 && R.segs[2].pace / R.segs[1].pace >= .98, tag + ": never a sprint finish");
  if (weekly < 15 || g === "marathon" || g === "50k") t(R.segs[2].pace === R.segs[1].pace, tag + ": holds the pace to the line");
  t(R.segs[0].to + 1 === R.segs[1].from && R.segs[1].to + 1 === R.segs[2].from && R.segs[2].to === last.n, tag + ": the three parts cover the race");
  const rf = HP.raceFuel(plan.profile, R.goal / 60);
  if (!rf.gels) t(!R.fuel, tag + ": under 75 min, no fuel to carry");
  else { t(R.fuel.n === rf.gels && R.fuel.perHour === rf.perHour && R.fuel.stops.length === rf.gels, tag + ": same fuel as the Race fueling screen");
    t(R.rows.reduce((a, x) => a + (x.fuel || 0), 0) === rf.gels, tag + ": every one is on a mile");
    t(R.fuel.stops[0].min === 20 && R.fuel.stops.every(s => s.min <= R.goal / 60 - 14.5), tag + ": first at 20 min, none in the last 15 " + JSON.stringify(R.fuel.stops.map(s => s.min)));
    t(R.fuel.stops.every((s, i, a) => !i || s.min - a[i - 1].min >= 14), tag + ": never closer than 14 min"); }
}
for (const g of ["hyrox", "tri_olympic", "tri_full", "swim", "bike", "fitness", "everyday"]) t(HP.racePlan(HP.buildPlan(base({goal: g})), "us") === null, g + ": no made-up run paces");
const amb = HP.racePlan(HP.buildPlan(base({goal: "half", goalSec: 5400})), "us"), fair = HP.racePlan(HP.buildPlan(base({goal: "half", goalSec: 6600})), "us");
t(amb.reach && amb.reach.time > 5400 && !fair.reach, "a goal well past today's fitness says so, a fair one doesn't");
// no goal, race time or pace: by feel until three of their own runs say how fast they are (Dec 23)
{ const T = "2026-12-21", NEW = {goal: "5k", weekly: 6, longest: 2, prDist: undefined, prSec: undefined, paceUnknown: 1, age: 65}, day = k => new Date(Date.UTC(2026, 11, 21 - k)).toISOString().slice(0, 10);
  const runs = (n, pc, o) => Array.from({length: n}, (_, i) => ({id: "r" + i, date: day(2 + 2 * i), type: "run", name: "Run", mi: 2, minutes: 2 * pc / 60, source: "garmin", ...o})), R = (o, acts) => { const pl = HP.buildPlan(base({...NEW, ...o})), was = JSON.stringify(pl), x = HP.racePlan(pl, "us", acts, T); t(JSON.stringify(pl) === was, "their runs change the page, never the plan"); return x; };
  t(R({}).rough && R({}, runs(2, 800)).rough, "two runs: still by feel"); for (const g of ["5k", "10k", "half", "marathon", "50k"]){ const s = R({goal: g}, runs(3, 800)), f = R({goal: g}, runs(3, 600)); t(!s.rough && s.own && s.goal > f.goal && s.goal / 60 / MI[g] > 9 && s.goal / 60 / MI[g] < 13.4, g + ": three runs at 13:20 give their own time (" + Math.round(s.goal / 60) + " min)"); t(Math.abs(s.rows[s.rows.length - 1].time - s.goal) < .01, g + ": and the miles add up to it"); }
  t(R({}, runs(5, 800, {work_pace: 500})).rough && R({}, runs(5, 1500)).rough && R({}, runs(5, 800, {name: "Trail run"})).rough, "reps, walks and trails don't set it");
  for (const o of [{goalSec: 2100}, {prDist: "5k", prSec: 2000}, {easyPace: 780}]){ const x = R(o); t(!x.rough && !x.own, "a goal, a race time or a typed pace is used as it is"); } }
console.log(bad ? bad + " of " + n + " race plan checks failed" : "all " + n + " race plan checks passed");
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(bad ? 1 : 0);
export default bad;
