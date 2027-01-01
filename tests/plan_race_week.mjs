// Race week never asks a low-mileage runner for a big jump (Dec 22, 2026). Race week used fixed 3 and 4 mi easy runs on every picked
// day, so someone running 0 to 8 miles a week with 5 or 6 days went from about 4.5 mi to 14.5 mi in the days before the race.
// For 5K to marathon, 0 to 60 miles a week, 3 to 6 days, a race 1 to 36 weeks out: the runs before the race add up to at most the
// week before it or what they run now, whichever is more, and at least 3 miles. A saved plan without the rwFit stamp stays exactly as it was.
// Run: node tests/plan_race_week.mjs
import fs from "node:fs";
import "../plan.js";
const HP = globalThis.HP; let n = 0; const bad = [];
const mi = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0);
const DAYS = {3: [1, 3, 5], 4: [1, 3, 5, 6], 5: [0, 1, 3, 4, 5], 6: [0, 1, 2, 3, 4, 5]};
const mk = (today, goal, weekly, days, wk, old) => HP.buildPlan(Object.assign(HP.frProfile({kind: "race", goal, days, date: HP.addDays(HP.mondayOf(today), wk * 7 - 1)}, today), {weekly, longest: Math.max(2, Math.round(weekly * .3)), lifts: 2}, old ? {rwFit: undefined} : {}), today);
for (const today of ["2026-12-23", "2026-12-28"]) for (const goal of ["5k", "10k", "half", "marathon"]) for (const weekly of [0, 3, 5, 8, 10, 12, 15, 20, 30, 45, 60]) for (const d in DAYS) for (const wk of [1, 2, 3, 4, 6, 8, 12, 16, 24, 36]){
  const tag = goal + " " + weekly + " mi, " + d + " days, race in " + wk + " wk from " + today, ws = mk(today, goal, weekly, DAYS[d], wk).weeks, last = ws[ws.length - 1]; n++;
  const before = ws.length > 1 ? mi(ws[ws.length - 2]) : 0, cap = Math.max(before, weekly, 3), got = mi(last);
  if (got > cap + .01) bad.push(tag + ": " + before + " mi, then " + got + " mi before the race");
  if (!last.days.some(x => x.sessions.some(s => s.type === "race"))) bad.push(tag + ": no race");
  if (last.days.some(x => x.sessions.some(s => s.type !== "race" && ["easy", "long", "workout"].includes(s.type) && !(s.mi >= 1)))) bad.push(tag + ": a run under a mile");
}
// the second runs that fill a big week come in gradually: no week is more than 20% over the biggest week so far (or what they run now).
// On 3 days at 30 to 35 miles a week, one week went from 35.5 to 46.5 mi.
for (const goal of ["5k", "10k", "half", "marathon"]) for (const weekly of [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 80]) for (const d in DAYS) for (let wk = 2; wk <= 30; wk++){
  let top = weekly; n++; const all = mk("2026-12-23", goal, weekly, DAYS[d], wk).weeks.map(mi);
  all.forEach((m, i) => { if (m > top * 1.2 + .5) bad.push(goal + " " + weekly + " mi, " + d + " days, race in " + wk + " wk: week " + (i + 1) + " is " + m + " mi after a biggest week of " + top); top = Math.max(top, m); });
}
// a plan saved before this fix keeps its race week
const old = mk("2026-12-23", "5k", 0, DAYS[5], 4, 1), w = old.weeks[old.weeks.length - 1];
if (mi(w) !== 14.5) bad.push("a saved plan changed: " + mi(w) + " mi in race week, was 14.5");
// every place the app makes a plan stamps it  (s: the next plan, built for its first day)
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8"), made = (html.match(/built: (?:TODAY|s), pv: HP\.PLAN_V/g) || []).length, st = (html.match(/pv: HP\.PLAN_V, rwFit: 1/g) || []).length;
if (!made || made !== st) bad.push("index.html makes plans in " + made + " places, " + st + " stamped");
bad.slice(0, 8).forEach(x => console.log("FAIL " + x));
console.log(bad.length ? bad.length + " problems in " + n + " plans" : "ALL PASS (" + n + " plans)"); process.exit(bad.length ? 1 : 0);
