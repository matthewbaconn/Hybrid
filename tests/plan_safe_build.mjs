// Every kind of plan starts at a sensible level and builds safely (Matthew, Dec 21, 2026: "fixes like Colin's and Ryan's
// must hold for literally everyone, every age, every sport and level"). Plan logic only: no server, no network, no member data.
// For every goal (5K to 50K, run fitter, everyday strength, HYROX, every triathlon, swim, bike) x beginner / some / experienced
// x ages 18, 40 and 68 x both sexes x race in 8/16/24/36 weeks, checks:
//   - a far-off race (36 weeks) from a small base still climbs in the first 8 weeks
//   - the plan builds, and the first week from Day 1 has a workout
//   - every full week keeps at least one rest day
//   - week 1 is not harder than the member's level: a runner's first week is at most what they run now (+3 mi, or 5 mi from zero)
//   - no week jumps more than +30% or +60 min (whichever is more) in planned time over the week before, outside race week
//   - a race plan's longest run before race day is long enough to finish safely for the level it allows (it says so when short)
//   - food targets on a training day and a rest day: calories at least 1,200, protein 0.6-1.2 g per lb, carbs higher or equal on a hard day
// Run: node tests/plan_safe_build.mjs [YYYY-MM-DD]
import "../plan.js";
const HP = globalThis.HP, PV = +process.env.PV || HP.PLAN_V; /* the plan version new plans get; PV=3 checks plans built before Build 11 */ let bad = 0, n = 0; const fails = []; const kinds = {}; const fail = m => { bad++; const k = m.replace(/age \d+ [mf] /, "").replace(/race in \d+ wk/, "").replace(/week \d+/, "week N").replace(/[\d.]+ -> [\d.]+/, "x->y").replace(/\d[\d.]*/g, "#"); kinds[k] = (kinds[k] || 0) + 1; if (!kinds[k + "!"]) { kinds[k + "!"] = m; } };
const today = process.argv[2] && /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2]) ? process.argv[2] : "2026-12-21";
const mon = HP.mondayOf(today);
const goals = ["5k", "10k", "half", "marathon", "50k", "fitness", "everyday", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike"];
const RUN = new Set(["5k", "10k", "half", "marathon", "50k", "fitness"]);
const levels = {
  beginner: {weekly: 0, longest: 0, prDist: "none", days: [1, 3, 5], longDay: 5, lifts: 2, liftExp: "New", hours: 3, daily: "low"},
  some: {weekly: 15, longest: 5, prDist: "none", days: [0, 2, 3, 5], longDay: 5, lifts: 2, liftExp: "Some", hours: 6, daily: "some"},
  experienced: {weekly: 40, longest: 14, prDist: "half", prSec: 5700, days: [0, 1, 2, 3, 4, 5], longDay: 5, lifts: 3, liftExp: "Regular", hours: 10, daily: "some"}};
const minsOf = (pl, w) => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : HP.sessionMinutes(pl, s) || 0), 0), 0);
for (const goal of goals) for (const [lv, L] of Object.entries(levels)) for (const age of [18, 40, 68]) for (const sex of ["m", "f"]) for (const wk of [8, 16, 24, 36]){
  const raceDate = RUN.has(goal) && goal === "fitness" || goal === "everyday" ? null : HP.addDays(mon, wk * 7 - 2);
  const p = {name: "T", goal, raceDate, ...L, age, sex, weight: sex === "m" ? 180 : 140, height: sex === "m" ? 70 : 64, start: mon, built: today, pv: PV};
  const tag = goal + " " + lv + " age " + age + " " + sex + (raceDate ? " race in " + wk + " wk" : "");
  let pl; try { pl = HP.buildPlan(p, today); } catch(e){ fail(tag + ": build threw " + e.message); continue; }
  n++;
  const weeks = pl.weeks.filter(w => w.days.every(d => !d.pre));
  if (!weeks.length || !weeks[0].days.some(d => d.sessions.length)){ fail(tag + ": empty first week"); continue; }
  weeks.forEach(w => { if (w.days.every(d => d.sessions.length)) fail(tag + ": week " + w.n + " has no rest day"); });
  if (RUN.has(goal)){ const w1 = weeks[0].days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0), cap = L.weekly ? L.weekly + 3 : 5;
    if (w1 > cap + .5) fail(tag + ": week 1 is " + w1 + " mi for someone running " + L.weekly); }
  for (let i = 1; i < weeks.length; i++){
    const raceWk = weeks[i].days.some(d => d.sessions.some(s => s.type === "race"));
    if (raceWk) continue;
    const a = minsOf(pl, weeks[i - 1]), b = minsOf(pl, weeks[i]);
    if (b > Math.max(a * 1.3, a + 60) + 1) fail(tag + ": week " + weeks[i].n + " jumps " + a + " -> " + b + " min");
  }
  // a race far away (36 weeks) still climbs from a small base in the first 8 weeks (Dec 21: weeks before the last 24 were flat at the start level)
  if (RUN.has(goal) && raceDate && L.weekly < 20 && weeks.length >= 9 && !(Math.max(...weeks.slice(4, 8).map(w => w.miles)) > weeks[0].miles + 1)) fail(tag + ": weeks 1-8 stay at " + weeks[0].miles + " mi");
  if ((goal === "half" || goal === "marathon") && raceDate){
    const longest = Math.max(0, ...weeks.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0))));
    const want = goal === "marathon" ? 16 : 9, noted = !!(pl.v3 && pl.v3.note);
    if (longest < want && !noted) fail(tag + ": longest run " + longest + " mi before a " + goal + " and no note saying the plan tops out");
  }
  const w2 = weeks[Math.min(1, weeks.length - 1)], hardD = w2.days.find(d => d.sessions.some(s => ["long", "workout", "hyrox"].includes(s.type) || s.long)), restD = w2.days.find(d => !d.sessions.length);
  for (const d of [hardD, restD].filter(Boolean)){
    const f = HP.fuel(pl, [], [], d.date); if (!f) { fail(tag + ": no food targets on " + d.date); continue; }
    const W = p.weight; if (!(f.cal >= 1200)) fail(tag + ": " + f.cal + " cal on " + d.date);
    if (!(f.pro >= W * .6 && f.pro <= W * 1.2)) fail(tag + ": protein " + f.pro + " g at " + W + " lb");
  }
  if (hardD && restD){ const h = HP.fuel(pl, [], [], hardD.date), r = HP.fuel(pl, [], [], restD.date); if (h && r && h.carb < r.carb) fail(tag + ": fewer carbs on a hard day (" + h.carb + ") than a rest day (" + r.carb + ")"); }
}
Object.keys(kinds).filter(k => !k.endsWith("!")).forEach(k => console.log("FAIL x" + kinds[k] + "  e.g. " + kinds[k + "!"]));
console.log(bad ? bad + " problems in " + n + " plans" : "ALL PASS (" + n + " plans, " + today + ")");
process.exit(bad ? 1 : 0);
