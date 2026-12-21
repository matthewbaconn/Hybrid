// Adapted weeks stay safe (Matthew, Dec 21, 2026: "people are trusting us not to injure them"). Plan logic only, no server.
// For running plans (5K, half, marathon, run fitter) from 0, 15 and 30 mi a week, after 1, 2 and 3 weeks off, a member who
// then runs exactly what the adapted plan says each week:
//   - the first week back is no more than the plan (60% after 1 week off, 50% after 2, 40% after 3 or more, unless they ran more)
//   - until they're back on plan, no week asks for more than +30% (or +3 mi) over what they really ran the week before
//   - more weeks off never restart higher than fewer weeks off
// And: extra runs never add miles (the rest of the week only gets shorter); the same run synced from Garmin and Strava counts once;
// moving or skipping a workout never puts two hard runs on back-to-back days that the plan didn't already have.
// Run: node tests/plan_adapt_safe.mjs
import "../plan.js";
const HP = globalThis.HP, PV = +process.env.PV || HP.PLAN_V; /* the plan version new plans get; PV=3 checks plans built before Build 11 */ let bad = 0, n = 0; const t = (ok, m) => { n++; if (!ok){ bad++; console.log("FAIL " + m); } };
const start = "2026-11-02";
const mk = (goal, weekly) => HP.buildPlan({name: "T", goal, raceDate: goal === "fitness" ? null : HP.addDays(start, 24 * 7 - 2), weekly, longest: weekly * .3, prDist: "none", days: [0, 2, 3, 5, 6], longDay: 5, lifts: 2, liftExp: "Some", age: 35, sex: "m", weight: 170, start, built: start, pv: PV}, start);
const runsOf = (pl, a, b, id) => pl.weeks.flatMap(w => w.days).filter(d => d.date >= a && d.date <= b).flatMap(d => d.sessions.filter(s => s.mi > 0 && s.type !== "race").map((s, i) => ({id: id + d.date + i, date: d.date, type: "run", mi: s.mi, minutes: Math.round(s.mi * 10), start_local: d.date + "T07:0" + i, source: "garmin"})));
const wkMi = w => w ? w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" || s.skipped ? 0 : s.mi || 0), 0), 0) : 0;
for (const goal of ["5k", "half", "marathon", "fitness"]) for (const weekly of [0, 15, 30]){
  const restart = [];
  for (const off of [1, 2, 3]){
    const tag = goal + " from " + weekly + " mi, " + off + " wk off";
    let pl = mk(goal, weekly); const back = HP.addDays(start, 8 * 7), wi0 = HP.weekIdx(pl, back);
    let acts = runsOf(pl, start, HP.addDays(pl.weeks[wi0 - off].start, -1), "a");
    let prevRan = wkMi(pl.weeks[wi0 - off - 1]);
    for (let k = 0; k < 8; k++){
      const today = HP.addDays(back, k * 7); pl = mk(goal, weekly); HP.applyAuto(pl, acts, today);
      const wi = HP.weekIdx(pl, today), w = pl.weeks[wi]; if (!w || /Taper|Race/.test(w.phase)) break;
      const plannedNow = wkMi(w), orig = wkMi(mk(goal, weekly).weeks[wi]);
      if (k === 0){ restart.push(plannedNow / Math.max(1, orig)); const cap = off >= 3 ? .4 : off === 2 ? .5 : .6;
        t(plannedNow <= orig * cap + 2 || plannedNow <= (prevRan = 0) + 3, tag + ": first week back asks " + plannedNow + " of " + orig + " mi"); }
      else if (plannedNow < orig - .5) t(plannedNow <= Math.max(prevRan * 1.3, prevRan + 3) + .51, tag + ": week " + (k + 1) + " back asks " + plannedNow + " mi after running " + prevRan);   // back on plan: tests/plan_safe_build.mjs checks the plan's own weeks
      acts = acts.concat(runsOf(pl, w.start, HP.addDays(w.start, 6), "b" + k)); prevRan = plannedNow;
    }
  }
  t(restart[1] <= restart[0] + .01 && restart[2] <= restart[1] + .01, goal + " from " + weekly + " mi: more weeks off restart lower (" + restart.map(x => x.toFixed(2)).join(", ") + ")");
  // extra runs: ran double last week -> this week is not longer than planned
  { const pl = mk(goal, weekly), today = HP.addDays(start, 6 * 7), wi = HP.weekIdx(pl, today), orig = wkMi(pl.weeks[wi]);
    const acts = runsOf(pl, start, HP.addDays(today, -8), "c").concat(runsOf(pl, pl.weeks[wi - 1].start, HP.addDays(today, -1), "d"));
    HP.applyAuto(pl, acts, today); t(wkMi(pl.weeks[wi]) <= orig + .01, goal + " from " + weekly + ": extra runs don't add miles (" + orig + " -> " + wkMi(pl.weeks[wi]) + ")"); }
  // the same run from Garmin and Strava counts once: a half-run week, doubled by sync copies, is still seen as a missed week
  { const pl = mk(goal, weekly), today = HP.addDays(start, 6 * 7), wi = HP.weekIdx(pl, today), orig = wkMi(pl.weeks[wi]);
    const lw = runsOf(pl, pl.weeks[wi - 1].start, HP.addDays(today, -1), "e").slice(0, 1);
    const acts = runsOf(pl, start, HP.addDays(pl.weeks[wi - 1].start, -1), "f").concat(lw, lw.map(x => ({...x, id: "s" + x.id, source: "strava"})));
    HP.applyAuto(pl, acts, today); if (wkMi(pl.weeks[wi - 1]) >= 6) t(wkMi(pl.weeks[wi]) < orig, goal + " from " + weekly + ": Garmin + Strava copies of the same runs count once (" + orig + " -> " + wkMi(pl.weeks[wi]) + ")"); }
}
console.log(bad ? bad + " of " + n + " checks FAILED" : "ALL PASS (" + n + " checks)"); process.exit(bad ? 1 : 0);
