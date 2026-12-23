// "Would a real runner trust this plan?" (Boss, Dec 22, 2026). Ten realistic runners, new to sub 3 hour marathon, each
// held to what well-known coaching plans do for that kind of runner: weekly miles, longest run, hard days, taper, race week.
// Read from the plans' own pages on Dec 22 (miles; Higdon totals are his daily runs added up):
//   Higdon 10K Novice      3 days, 7.5 to 10.5 a week, longest 5.5, no speed, race week 5
//   Higdon 10K Intermediate 5 days, about 13 to 21 + tempo, longest 8, 1 speed day, race week 7 to 9
//   Higdon 5K Intermediate 5 days, about 14 to 18 + speed, longest 7, 1 to 2 hard days, race week 5 + tempo
//   Higdon Half Novice 1   4 days, 12 to 23, longest 10, no speed, race week 9
//   Higdon Half Intermediate 1  5 days, 17 to 34, longest 12, 1 to 2 pace days, race week 10
//   Higdon Marathon Intermediate 1  5 days, 24 to 44, longest 20 (twice), race week 9
//   Higdon Marathon Novice 1  4 days, 15 to 40, long run 6 to 20, race week 9
//   Pfitzinger 18/70       54 to 70, longest 21
//   Pfitzinger 18/55       4 to 5 days, about 33 to 55, 20 miles three times, 3 week taper
// The other limits (10% a week, long run size, 5K at 40 miles a week, the sub 3 runner) are common coaching rules.
// node tests/plan_real_runners.mjs   (PRINT=1 shows every plan)
await import(new URL("../plan.js", import.meta.url));
const HP = globalThis.HP, T = "2026-12-28";
let bad = 0, n = 0; const t = (ok, m) => { n++; if (!ok){ bad++; console.log("FAIL", m); } };
// name, goal, miles a week, longest, days, weeks, goal time, profile; peak week [min, max], longest [min, max], hard days at most, race week at most
const R = [
  ["New runner, first 5K", "5k", 0, 2, [1,3,5], 10, null, {}, [6, 14], [3, 5], 1, 8],
  ["Beginner 5K", "5k", 8, 2.4, [1,3,5,6], 8, null, {prDist: "5k", prSec: 2100}, [10, 18], [4, 7], 2, 9],
  ["10K at 55 years old", "10k", 15, 5, [1,3,5,6], 10, 3600, {prDist: "5k", prSec: 1680, age: 55}, [18, 26], [6, 9], 2, 10],
  ["Fast 5K", "5k", 40, 10, [0,1,2,3,5,6], 10, 1080, {prDist: "5k", prSec: 1140}, [42, 56], [8, 14], 2, 20],
  ["First half", "half", 12, 4, [1,3,5,6], 14, null, {prDist: "5k", prSec: 1860}, [18, 28], [9, 12], 2, 10],
  ["1:45 half", "half", 25, 9, [0,1,3,5,6], 12, 6300, {prDist: "10k", prSec: 2880}, [30, 42], [10, 14], 2, 15],
  ["1:25 half", "half", 45, 13, [0,1,2,3,5,6], 12, 5100, {prDist: "10k", prSec: 2310}, [50, 68], [13, 17], 2, 22],
  ["First marathon", "marathon", 15, 6, [1,3,5,6], 18, null, {prDist: "half", prSec: 8100}, [30, 45], [16, 20], 2, 12],
  ["40 miles a week, 3:15 marathon", "marathon", 40, 16, [0,1,3,4,5], 10, 11700, {prDist: "half", prSec: 5160, peak: 55, longDay: 5}, [44, 57], [20, 22], 2, 18],
  ["Sub 3 marathon", "marathon", 55, 18, [0,1,2,3,5,6], 16, 10500, {prDist: "half", prSec: 4980}, [64, 75], [20, 22], 2, 25]];
for (const [who, goal, weekly, longest, days, wk, goalSec, o, peak, lng, hard, rw] of R) for (const tier of [0, 1]){
  const p = {goal, raceDate: HP.addDays(T, wk * 7 - 1), goalSec, weekly, longest, prDist: "none", prSec: null, lifts: 2, liftExp: "Some",
    days, longDay: days.at(-1), age: 32, start: T, built: T, pv: HP.PLAN_V, rwFit: 1, pro: !!tier, ...o};
  const pl = HP.buildPlan(p, T), W = pl.weeks.map(w => {
    const s = w.days.flatMap(d => d.sessions), mi = f => s.filter(f).reduce((a, x) => a + (x.mi || 0), 0);
    return {mi: mi(x => x.type !== "race"), long: mi(x => x.type === "long"), hard: s.filter(x => x.type === "workout").length, race: s.some(x => x.type === "race"),
      runs: w.days.filter(d => d.sessions.some(x => x.mi)).length, hardDays: w.days.map((d, i) => d.sessions.some(x => x.type === "workout" || x.type === "long") ? i : -1).filter(i => i >= 0), days: w.days};
  });
  const race = W.at(-1), B = W.slice(0, -1), M = B.map(w => w.mi), L = B.map(w => w.long), top = Math.max(...M), far = Math.max(...L), g = who + (tier ? " (Pro)" : "");
  if (process.env.PRINT && !tier) console.log(who + "\n  miles " + W.map(w => w.mi).join(" ") + "\n  long  " + W.map(w => w.long).join(" ") + "\n  hard  " + W.map(w => w.hard).join(" "));
  t(race.race && W.length === wk, g + ": the race isn't in the last week");
  t(top >= peak[0] && top <= peak[1], g + ": biggest week " + top + ", coaches give " + peak.join(" to "));
  t(far >= lng[0] && far <= lng[1], g + ": longest run " + far + ", coaches give " + lng.join(" to "));
  t(M[0] <= Math.max(weekly * 1.1, 4), g + ": week 1 is " + M[0] + " for someone running " + weekly);
  let best = Math.max(weekly, M[0]); M.forEach((m, i) => { t(m <= Math.max(best * 1.2, best + 3), g + ": week " + (i + 1) + " jumps from " + best + " to " + m); best = Math.max(best, m); });
  let bl = Math.max(longest, L[0]); L.forEach((m, i) => { t(m <= bl + 2, g + ": long run jumps from " + bl + " to " + m + " in week " + (i + 1)); bl = Math.max(bl, m); });
  W.forEach((w, i) => {
    t(w.hard <= hard, g + ": " + w.hard + " hard days in week " + (i + 1));
    t(w.runs <= days.length + (w.race ? 1 : 0), g + ": more running days than asked in week " + (i + 1));
    if (!w.race) t(w.long <= w.mi * .55, g + ": the long run is " + w.long + " of " + w.mi + " miles in week " + (i + 1));
    if (!w.race) t(w.long === Math.max(...w.days.flatMap(d => d.sessions.map(s => s.type === "race" ? 0 : s.mi || 0))) || w.mi < 8, g + ": something is longer than the long run in week " + (i + 1));
  });
  t(M.some((m, i) => i > 0 && i < wk - 3 && m < M[i - 1]), g + ": no lighter week before the taper");
  const taper = goal === "marathon" ? 2 : goal === "half" ? 1 : 0;
  for (let i = 1; i <= taper; i++) t(M.at(-i) <= top * .85 && L.at(-i) <= far * .8, g + ": week " + (wk - i) + " isn't a taper: " + M.at(-i) + " miles, long " + L.at(-i));
  if (goal === "marathon" && lng[0] >= 20) t(L[wk - 4] === far, g + ": the longest run isn't about 3 weeks out: " + L.join(" "));
  t(race.mi <= rw && race.mi <= top * .8 && !race.long, g + ": race week has " + race.mi + " miles before the race");
  const rd = race.days.findIndex(d => d.sessions.some(s => s.type === "race"));
  t(!race.days.slice(rd - 2, rd).some(d => d.sessions.some(s => s.type === "workout")), g + ": hard running in the 2 days before the race");
}
console.log(bad ? bad + " of " + n + " FAILED" : "ALL PASS (" + R.length + " runners, " + n + " checks)"); process.exit(bad ? 1 : 0);
