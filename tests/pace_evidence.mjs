// Paces that follow runs with no heart rate (Dec 8, 2026). Made-up members only. Checks:
//   - runs of 4+ mi that keep coming in well under the easy range, with no HR and no effort typed, make paces faster
//   - at most 1.5% a week, and never from one quick run in a week, a run that felt hard, a treadmill or a hilly run
//   - base-week sessions count by how hard they felt
//   - paces from a mileage guess may come down 15%; paces from a race time stop at 8%
// Run on its own (node tests/pace_evidence.mjs) or through tests/plan_features.mjs.
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2027-01-11", start = "2026-11-16";
const prof = {name: "Sam", goal: "marathon", raceDate: "2027-04-25", days: [1, 3, 5, 6], longDay: 6, weekly: 30, longest: 14, prDist: "marathon", prSec: 13080, start, built: start, fitAt: start, pv: 2, lifts: 0};
// every easy and long run in the plan up to today, at pace(P, s); extra(a, s) can change a run
function runs(p, pace, extra){
  const pl = HP.buildPlan(p, today), out = []; let n = 0;
  for (const w of pl.weeks) for (const d of w.days){ if (d.date >= today) continue; d.sessions.forEach(s => {
    if (s.type !== "easy" && s.type !== "long" && !(s.type === "workout" && s.base)) return;
    const mi = Math.max(4, s.mi || 5), pc = pace(pl.P, s); if (!pc) return;
    const a = {id: "r" + n++, source: "strava", date: d.date, type: "run", name: "Morning Run", mi, minutes: Math.round(mi * pc / 60), avg_hr: 0};
    const b = extra ? extra(a, s) : a; if (b) out.push(b);
  }); }
  return out;
}
const auto = (p, acts) => HP.applyAuto(HP.buildPlan(p, today), acts, today);
const base = auto(prof, []), M0 = base.P.M;

const quick = runs(prof, P => P.E[0] - 45), q = auto(prof, quick);
t(q.P.M < M0 - 5 && q.auto.changes.some(c => /quicker than your easy range/.test(c.why)), "easy runs 45 s/mi under the easy range, no HR: paces get faster (M " + HP.fmtPace(M0) + " → " + HP.fmtPace(q.P.M) + ")");
const weeks = HP.daysBetween(start, today) / 7;
t(q.auto.changes.every(c => c.to >= c.from * (1 - .0151)) && q.P.M >= M0 * Math.pow(.985, weeks) - .5, "never more than 1.5% faster a week");
t(auto(prof, runs(prof, P => P.E[0] + 10)).P.M === M0, "runs inside the easy range: paces stay");
let k = 0; const one = runs(prof, P => P.E[0] - 45, a => (k++ % 4 === 0 ? a : {...a, minutes: Math.round(a.mi * (base.P.E[0] + 10) / 60)}));
t(auto(prof, one).P.M >= M0 - 1, "one quick run a week, the rest easy: paces stay");
t(auto(prof, runs(prof, P => P.E[0] - 45, a => ({...a, rpe: 8}))).P.M >= M0, "quick runs that felt hard (8/10): never faster");
t(auto(prof, runs(prof, P => P.E[0] - 45, a => ({...a, name: "Treadmill run"}))).P.M === M0, "treadmill runs are left out");
t(auto(prof, runs(prof, P => P.E[0] - 45, a => ({...a, elev_ft: a.mi * 80}))).P.M === M0, "hilly runs are left out");
t(auto(prof, runs(prof, P => P.E[0] - 45, a => ({...a, mi: 3, minutes: Math.round(3 * (base.P.E[0] - 45) / 60)}))).P.M === M0, "3 mi runs are too short to count");
const mod = auto(prof, runs(prof, P => P.E[0] - 45, a => ({...a, rpe: 6})));
t(mod.P.M < M0 - 5, "quick runs at a moderate 6/10 count too");

// base weeks: a session that felt 3/10 alongside quick runs moves paces; one that felt 10/10 pulls them back
const feel = r => runs(prof, (P, s) => s.type === "workout" ? P.E[0] : P.E[0] - 45, (a, s) => s.type === "workout" ? {...a, rpe: r} : a);
const e3 = auto(prof, feel(3)), e10 = auto(prof, feel(10));
t(e3.P.M <= q.P.M && e10.P.M > e3.P.M, "base sessions count by feel: 3/10 helps paces come down, 10/10 holds them back (" + HP.fmtPace(e3.P.M) + " vs " + HP.fmtPace(e10.P.M) + ")");

// the cap: a race time stops at 8%, a mileage guess can come down 15%
const long = {...prof, start: "2026-06-01", built: "2026-06-01", fitAt: "2026-06-01"}, today2 = "2026-12-28";
const mk = (p, pc) => { const acts = []; let n = 0;
  for (let d = p.start; d < today2; d = HP.addDays(d, 1)) if ([1, 3, 5, 6].includes(HP.dow(d))) acts.push({id: "x" + n++, source: "strava", date: d, type: "run", name: "Run", mi: 6, minutes: Math.round(6 * pc / 60), avg_hr: 0});
  return HP.applyAuto(HP.buildPlan(p, today2), acts, today2); };
const guess = {...long, prDist: "none", prSec: null}, g0 = HP.buildPlan(guess, today2).P.M;
const raceP = mk(long, M0 - 15), guessP = mk(guess, g0 - 15);   // steady runs well under the easy range, week after week
t(raceP.P.M >= raceP.P0.M * .92 - .5, "a race time: at most 8% faster from runs (" + HP.fmtPace(raceP.P0.M) + " → " + HP.fmtPace(raceP.P.M) + ")");
t(guessP.P.M < g0 * .92 && guessP.P.M >= g0 * .85 - .5 && raceP.P.M >= M0 * .92 - .5, "a mileage guess: can come down past 8%, at most 15% (" + HP.fmtPace(g0) + " → " + HP.fmtPace(guessP.P.M) + ")");

if (import.meta.url === "file://" + process.argv[1]){ console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0); }
export default bad;
