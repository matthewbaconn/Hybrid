// Marathon plans from a small base and the long run's share (Dec 21, 2026, member report: a marathon plan started from zero
// miles topped out at 11 mi a week with a 4.5 mi longest run, then the race). Plan logic only, no browser. Checks:
//   - from 0 mi a week, 19 weeks out: the plan climbs past 18 mi a week and the long run past 8 mi, still with the "tops out" note
//   - from 45 mi a week: the long run reaches 20 mi (it stopped at 13.5 with the flat 30% share)
//   - never more than +2 mi or 10% a week (whichever is more) outside cut-back weeks; long run never over 50% of its week on a marathon plan, 45% on a half (Dec 21: beginner marathon plans reach 18-20 mi in 35-40 mi weeks)
// Run: node tests/plan_long_share.mjs
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
globalThis.self = globalThis; new Function(fs.readFileSync(path.join(root, "plan.js"), "utf8"))();
const HP = globalThis.HP;
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const start = "2026-12-21", raceIn = w => new Date(Date.parse(start) + w * 7 * 864e5).toISOString().slice(0, 10);
const build = (goal, weekly, w) => HP.buildPlan({name: "T", goal, raceDate: raceIn(w), weekly, longest: 0, prDist: "none", days: [0, 1, 2, 3, 4, 5], longDay: 5, lifts: 0, liftExp: "Some", weight: 170, start, built: start, pv: 3});
const wk = pl => pl.weeks.map(w => { const r = w.days.flatMap(d => d.sessions).filter(s => s.mi > 0 && s.type !== "race"); return {mi: r.reduce((a, s) => a + s.mi, 0), L: Math.max(0, ...r.filter(s => s.type === "long").map(s => s.mi))}; });
const z = build("marathon", 0, 18), zw = wk(z);
t(Math.max(...zw.map(x => x.mi)) >= 18, "zero base: peak week " + Math.max(...zw.map(x => x.mi)) + " mi (was 12)");
t(Math.max(...zw.map(x => x.L)) >= 8, "zero base: longest run " + Math.max(...zw.map(x => x.L)) + " mi (was 4.5)");
t(!!(z.v3 && /tops out/.test(z.v3.note || "")), "zero base: the plan still says it tops out short of the usual peak");
const e = wk(build("marathon", 45, 18));
t(Math.max(...e.map(x => x.L)) >= 20, "45 mi base: long run reaches " + Math.max(...e.map(x => x.L)) + " mi");
for (const [g, b] of [["marathon", 0], ["marathon", 15], ["half", 0], ["half", 20], ["marathon", 45]]){
  const w = wk(build(g, b, 18)); let ok = true, share = true;
  for (let i = 1; i < w.length - 1; i++){ if (w[i].mi > Math.max(w[i - 1].mi * 1.1, w[i - 1].mi + 2) + .51 && w[i - 1].mi >= w[i - 2 >= 0 ? i - 2 : 0].mi * .9) ok = false; if (w[i].mi > 0 && w[i].L > w[i].mi * (g === "marathon" ? .5 : .45) + .51) share = false; }
  t(ok, g + " from " + b + ": no week jumps more than +2 mi or 10%"); t(share, g + " from " + b + ": long run never over " + (g === "marathon" ? 50 : 45) + "% of its week");
}
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
