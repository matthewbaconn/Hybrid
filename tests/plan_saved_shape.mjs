// A saved plan never changes when the app is updated (Dec 30, 2026). The app rebuilds every plan from its saved profile on each load,
// so a plan.js change that isn't limited to newer plans quietly reshapes plans people are already on. #1028 did that to plans built Dec 21
// to 29: its own test only tried a plan from before Dec 21. This compares made-up plans saved at each stage of the app with the shape
// they had when they were saved (tests/fixtures/plan-saved-shape.json, made with plan.js from before #1028): miles and session types, every day.
// A failure means: limit your change to plans built from its release day on (see SAFE21 and DAYS30 in plan.js). Do NOT refresh the file to get green.
//   node tests/plan_saved_shape.mjs                       (also run from tests/plan_features.mjs)
//   MAKE=<file> PLAN=<plan.js> node tests/plan_saved_shape.mjs   writes a new file; add rows for a new stamp, never change old ones
import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module"; import {createHash} from "node:crypto";
if (process.env.PLAN) createRequire(import.meta.url)(path.resolve(process.env.PLAN)); else await import("../plan.js");
const HP = globalThis.HP, file = new URL("./fixtures/plan-saved-shape.json", import.meta.url);
const stamps = {nov: {built: "2026-11-28"}, v3: {built: "2026-12-15", pv: 3}, v4: {built: "2026-12-21", pv: 4}, v12: {built: "2026-12-29", pv: 4, rwFit: 1}};
const dayPicks = [[1, 3, 5], [0, 2, 4, 6], [0, 1, 3, 4, 6], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]];
const start = "2026-12-28", today = "2026-12-30", now = {};
for (const [s, S] of Object.entries(stamps)) for (const goal of ["5k", "10k", "half", "marathon", "50k", "fitness"]) for (const weekly of [0, 3, 4, 6, 8, 10, 15, 25]) for (const days of dayPicks){
  const p = {goal, raceDate: goal === "fitness" ? null : HP.addDays(start, 14 * 7 - 2), weekly, longest: Math.max(1, Math.round(weekly * .35)), prDist: "none", prSec: null, days, longDay: days[days.length - 1],
    lifts: 2, liftExp: "Some", age: 34, sex: "m", start, ...S};
  let shape; try { shape = HP.buildPlan(p, today).weeks.map(w => w.start + ":" + w.days.map(d => d.sessions.map(x => x.type + (x.mi || 0)).join("+")).join(",")).join(";"); } catch(e){ shape = "threw " + e.message; }
  now[[s, goal, weekly, days.length].join(" ")] = createHash("sha256").update(shape).digest("hex").slice(0, 8);
}
let bad = 0;
if (process.env.MAKE){ fs.writeFileSync(process.env.MAKE, "{\n" + Object.entries(now).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n"); console.log(Object.keys(now).length + " written"); }
else {
  const was = JSON.parse(fs.readFileSync(file, "utf8")), keys = Object.keys(was), off = keys.filter(k => was[k] !== now[k]);
  if (keys.length !== Object.keys(now).length) off.push("the list of plans changed: " + keys.length + " saved, " + Object.keys(now).length + " now");
  bad = off.length ? 1 : 0;
  console.log((bad ? "FAIL " : "ok   ") + "saved plans keep their shape: " + (keys.length - off.length) + " of " + keys.length + " the same" + (bad ? " · changed (saved in, goal, miles a week, run days): " + off.slice(0, 6).join(" | ") : ""));
}
export default bad;
if (process.argv[1] && process.argv[1].endsWith("plan_saved_shape.mjs")) process.exit(bad);
