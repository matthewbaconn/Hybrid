// Every kind of plan starts at a sensible level and builds safely (Matthew, Dec 21, 2026: "fixes like Colin's and Ryan's
// must hold for literally everyone, every age, every sport and level"). Plan logic only: no server, no network, no member data.
// For every goal (5K to 50K, run fitter, everyday strength, HYROX, every triathlon, swim, bike) x beginner / some / experienced
// x ages 18, 40 and 68 x both sexes x race in 8/16/24/36 weeks, plus member-shaped setups from the Dec 21 audit and every
// hybrid mix (everyday strength with each cardio and body goal, strength only, HYROX/tri/bike/swim with own lift days), checks:
//   - a far-off race (36 weeks) from a small base still climbs in the first 8 weeks
//   - running race plans: a lighter week at least every 5th week, a real taper, the longest run not in the last 2 weeks, hard
//     running at most 25% of a week, the long run at most 55% of a 20+ mi week, no hard running days back to back
//   - the plan builds, and the first week from Day 1 has a workout
//   - every full week keeps at least one rest day
//   - week 1 is not harder than the member's level: a runner's first week is at most what they run now (+3 mi, or 5 mi from zero)
//   - no week jumps more than +30% or +60 min (whichever is more) in planned time over the week before, outside race week
//   - a race plan's longest run before race day is long enough to finish safely for the level it allows (it says so when short)
//   - food targets on a training day and a rest day: calories at least 1,200, protein 0.6-1.2 g per lb, carbs higher or equal on a hard day
// Run: node tests/plan_safe_build.mjs [YYYY-MM-DD]
import "../plan.js";
const HP = globalThis.HP; let bad = 0, n = 0; const fails = []; const kinds = {}; const fail = m => { bad++; const k = m.replace(/age \d+ [mf] /, "").replace(/race in \d+ wk/, "").replace(/week \d+/, "week N").replace(/[\d.]+ -> [\d.]+/, "x->y").replace(/\d[\d.]*/g, "#"); kinds[k] = (kinds[k] || 0) + 1; if (!kinds[k + "!"]) { kinds[k + "!"] = m; } };
const today = process.argv[2] && /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2]) ? process.argv[2] : "2026-12-21";
const mon = HP.mondayOf(today);
const goals = ["5k", "10k", "half", "marathon", "50k", "fitness", "everyday", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike"];
const RUN = new Set(["5k", "10k", "half", "marathon", "50k", "fitness"]);
const levels = {
  beginner: {weekly: 0, longest: 0, prDist: "none", days: [1, 3, 5], longDay: 5, lifts: 2, liftExp: "New", hours: 3, daily: "low"},
  some: {weekly: 15, longest: 5, prDist: "none", days: [0, 2, 3, 5], longDay: 5, lifts: 2, liftExp: "Some", hours: 6, daily: "some"},
  experienced: {weekly: 40, longest: 14, prDist: "half", prSec: 5700, days: [0, 1, 2, 3, 4, 5], longDay: 5, lifts: 3, liftExp: "Regular", hours: 10, daily: "some"}};
const minsOf = (pl, w) => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : HP.sessionMinutes(pl, s) || 0), 0), 0);
const cases = [];
for (const goal of goals) for (const [lv, L] of Object.entries(levels)) for (const age of [18, 40, 68]) for (const sex of ["m", "f"]) for (const wk of [8, 16, 24, 36]){
  cases.push({goal, lv, L, age, sex, wk, raceDate: RUN.has(goal) && goal === "fitness" || goal === "everyday" ? null : HP.addDays(mon, wk * 7 - 2)});
}
// member-shaped setups the grid above missed (Dec 21 member audit: 24 of 66 live plans failed a check; shapes only, no member data)
const L0 = levels.some;
const rd = (wk, back) => HP.addDays(mon, wk * 7 - back);   // back 1 = a Sunday race, 7 = a Monday race
// a race almost a year off from 2 mi a week, 62, five run days and two lift days of their own (7 days picked), or one lift day
for (const liftDays of [[1, 3], [1]]) cases.push({goal: "half", lv: "2 mi/wk, " + (liftDays.length === 2 ? "all 7 days picked" : "6 days picked"), L: {...L0, weekly: 2, longest: 1, days: [0, 2, 4, 5, 6], longDay: 6, liftDays, lifts: liftDays.length, ownWeek: 1}, age: 62, sex: "m", wk: 48, raceDate: rd(48, 1)});
// runners whose saved profile has no run days (it happened to 6 members): short days, a long-run day and their own lift days
for (const [goal, weekly, wk] of [["10k", 45, 11], ["half", 15, 19], ["marathon", 13, 17], ["fitness", 70, 0], ["fitness", 15, 0]])
  cases.push({goal, lv: weekly + " mi/wk, no run days saved", L: {...L0, weekly, longest: Math.min(14, weekly / 3), days: [], longDay: 5, shortDays: [{d: 1, mi: 6}], liftDays: [0, 3], lifts: 2, ownWeek: 1}, age: 37, sex: "m", wk, raceDate: goal === "fitness" ? null : rd(wk, 1)});
// a Sunday race and a Monday race after six run days
for (const goal of ["10k", "half", "marathon"]) for (const back of [1, 7]) cases.push({goal, lv: "6 days, " + (back === 1 ? "Sunday" : "Monday") + " race", L: {...levels.experienced, weekly: 55, longest: 15, days: [0, 1, 2, 3, 4, 5], longDay: 5, liftDays: [1, 3], lifts: 2, ownWeek: 1}, age: 25, sex: "m", wk: 10, raceDate: rd(10, back)});
// four lifts and four run days, no lift days picked; three run days and four lifts
for (const days of [[0, 2, 4, 6], [0, 2, 4]]) for (const goal of ["fitness", "half"]) cases.push({goal, lv: days.length + " runs + 4 lifts", L: {...L0, weekly: days.length === 3 ? 1 : 0, longest: 2, days, longDay: days[days.length - 1], lifts: 4, liftExp: "Lots"}, age: 21, sex: "m", wk: 9, raceDate: goal === "fitness" ? null : rd(9, 1)});
// a marathon with a 45-minute short day and own lift days on the others
cases.push({goal: "marathon", lv: "short day + own lifts", L: {...L0, weekly: 15, longest: 3.7, days: [0, 2, 4, 5], longDay: 5, shortDays: [{d: 2, min: 45}], liftDays: [0, 1, 3, 6], lifts: 4, ownWeek: 1}, age: 40, sex: "m", wk: 22, raceDate: rd(22, 1)});
// every hybrid mix (Matthew, Dec 21: "all future plans will be good and smooth like endorphins and runna but for anything, because
// we are hybrid"): everyday strength with each kind of cardio and body goal, HYROX, triathlon, cycling and swimming with their
// own lifting days, and strength only, from 2 to 5 lifts
for (const cardio of ["walk", "run", "bike", "mix", "own"]) for (const bodyGoal of ["lose", "maintain", "gain"]) for (const lifts of [2, 3, 5]) for (const fitLevel of ["some", "regular"])
  cases.push({goal: "everyday", lv: cardio + " + " + lifts + " lifts, " + bodyGoal + ", " + fitLevel, L: {...L0, cardio, bodyGoal, fitLevel, otherSport: cardio === "own" ? "Climbing" : undefined, lifts, liftExp: "Some", days: [0, 1, 2, 3, 4, 5].slice(0, Math.max(3, lifts + 1)), longDay: 5}, age: 30, sex: bodyGoal === "gain" ? "m" : "f", wk: 0, raceDate: null});
for (const liftDays of [[0], [0, 3], [0, 2, 4]]) cases.push({goal: "everyday", lv: "strength only, " + liftDays.length + " days", L: {...L0, cardio: "walk", bodyGoal: "gain", fitLevel: "some", days: liftDays, liftDays, lifts: liftDays.length, ownWeek: 1, longDay: liftDays[liftDays.length - 1]}, age: 45, sex: "m", wk: 0, raceDate: null});
for (const goal of ["hyrox", "tri_sprint", "tri_olympic", "tri_half", "bike", "swim"]) for (const liftDays of [[1], [1, 3], [1, 3, 5]]) for (const wk of [12, 24])
  cases.push({goal, lv: liftDays.length + " own lift days", L: {...L0, days: [0, 1, 2, 3, 5], longDay: 5, liftDays, lifts: liftDays.length, ownWeek: 1, hours: 7}, age: 35, sex: "f", wk, raceDate: rd(wk, 1)});
for (const c of cases) one(c);
function one({goal, lv, L, age, sex, wk, raceDate}){
  const p = {name: "T", goal, raceDate, ...L, age, sex, weight: sex === "m" ? 180 : 140, height: sex === "m" ? 70 : 64, start: mon, built: today, pv: 3};
  const tag = goal + " " + lv + " age " + age + " " + sex + (raceDate ? " race in " + wk + " wk" : "");
  let pl; try { pl = HP.buildPlan(p, today); } catch(e){ fail(tag + ": build threw " + e.message); return; }
  n++;
  const weeks = pl.weeks.filter(w => w.days.every(d => !d.pre));
  if (!weeks.length || !weeks[0].days.some(d => d.sessions.length)){ fail(tag + ": empty first week"); return; }
  const all7 = new Set([...(p.days || []), ...(p.ownWeek ? p.liftDays || [] : [])]).size >= 7;
  weeks.forEach(w => { const race = w.days.some(d => d.sessions.some(s => s.type === "race")); if ((race || !all7) && w.days.every(d => d.sessions.length)) fail(tag + ": week " + w.n + (race ? " (race week)" : "") + " has no rest day"); });
  // a running plan has runs: every full week before race week has at least two (Dec 21: 6 saved profiles with no run days had none)
  if (RUN.has(goal)) weeks.forEach(w => { if (w.days.some(d => d.sessions.some(s => s.type === "race"))) return; const r = w.days.filter(d => d.sessions.some(s => ["easy", "long", "workout"].includes(s.type) && s.mi > 0)).length; if (r < 2) fail(tag + ": week " + w.n + " has " + r + " runs"); });
  if (RUN.has(goal)){ const w1 = weeks[0].days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0), cap = L.weekly ? L.weekly + 3 : 5;
    if (w1 > cap + .5) fail(tag + ": week 1 is " + w1 + " mi for someone running " + L.weekly); }
  for (let i = 1; i < weeks.length; i++){
    const raceWk = weeks[i].days.some(d => d.sessions.some(s => s.type === "race"));
    if (raceWk) return;
    // coming back from a lighter week, compare with the full week before it (the build picks up where it left off)
    const a = /lighter/.test(weeks[i - 1].phase) && i >= 2 ? Math.max(minsOf(pl, weeks[i - 1]), minsOf(pl, weeks[i - 2])) : minsOf(pl, weeks[i - 1]), b = minsOf(pl, weeks[i]);
    if (b > Math.max(a * 1.3, a + 60) + 1) fail(tag + ": week " + weeks[i].n + " jumps " + a + " -> " + b + " min");
  }
  // a race far away (36 weeks) still climbs from a small base in the first 8 weeks (Dec 21: weeks before the last 24 were flat at the start level)
  if (RUN.has(goal) && raceDate && L.weekly < 20 && weeks.length >= 9 && !(Math.max(...weeks.slice(4, 8).map(w => w.miles)) > weeks[0].miles + 1)) fail(tag + ": weeks 1-8 stay at " + weeks[0].miles + " mi");
  // how the best plans build and taper (Dec 21, Matthew: "We should be as good as endorphins and runna"); running race plans:
  if (RUN.has(goal) && raceDate && weeks.length >= 6){
    const miW = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0);
    const longW = w => Math.max(0, ...w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0)));
    const mi = weeks.map(miW), peak = Math.max(...mi), n = weeks.length, longs = weeks.map(longW), Lmax = Math.max(...longs);
    //   - a lighter week at least every 5th week while building (no more than 4 full weeks in a row before the taper)
    for (let i = 1, run = 0; i < n - 2; i++){ run = mi[i] >= mi[i - 1] - .01 ? run + 1 : 0; if (run >= 4 && mi[i] > mi[0] + 3){ fail(tag + ": week " + weeks[i].n + " is the 5th full week in a row with no lighter week"); break; } }
    //   - a taper: the week before race week under 80% of the peak for a marathon or 50K, 85% for a half; race week under the peak
    const want = goal === "marathon" || goal === "50k" ? .8 : goal === "half" ? .85 : 1;
    if (mi[n - 2] > peak * want + .01) fail(tag + ": no taper, the week before race week is " + mi[n - 2] + " of a " + peak + " mi peak");
    //   - the longest run isn't in the last 2 weeks (half, marathon, 50K)
    if (goal !== "5k" && goal !== "10k" && Lmax >= 8 && longs.indexOf(Lmax) >= n - 2) fail(tag + ": the longest run is in the last 2 weeks");
    weeks.forEach((w, i) => { if (/Taper|Race/.test(w.phase) || mi[i] <= 10) return;
      //   - hard running (threshold, intervals, race pace) at most 25% of the week's miles: most running stays easy
      const q = w.days.reduce((a, d) => a + d.sessions.filter(x => x.type === "workout" && !x.base).reduce((b, x) => b + x.steps.filter(st => Array.isArray(st) && ["T", "I", "R", "M", "H", "G"].includes(st[2])).reduce((c, st) => c + (st[1] || 0), 0), 0), 0);
      if (q > mi[i] * .25 + .01) fail(tag + ": week " + w.n + " has " + Math.round(q * 10) / 10 + " of " + mi[i] + " mi hard");
      //   - the long run at most 55% of a week of 20 mi or more
      if (mi[i] >= 20 && longs[i] > mi[i] * .55 + .01) fail(tag + ": week " + w.n + " long run " + longs[i] + " of " + mi[i] + " mi");
      //   - never two hard running days back to back (long run, workout, race)
      const h = w.days.map(d => d.sessions.some(x => x.type === "long" || (x.type === "workout" && !x.base)));
      if (h.some((x, k) => k && x && h[k - 1])) fail(tag + ": week " + w.n + " has two hard running days back to back"); });
  }
  if ((goal === "half" || goal === "marathon") && raceDate){
    const longest = Math.max(0, ...weeks.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0))));
    const want = goal === "marathon" ? 16 : 9, noted = !!(pl.v3 && pl.v3.note);
    if (longest < want && !noted) fail(tag + ": longest run " + longest + " mi before a " + goal + " and no note saying the plan tops out");
  }
  const w2 = weeks[Math.min(1, weeks.length - 1)], hardD = w2.days.find(d => d.sessions.some(s => ["long", "workout", "hyrox"].includes(s.type) || s.long)), restD = w2.days.find(d => !d.sessions.length);
  for (const d of [hardD, restD].filter(Boolean)){
    const f = HP.fuel(pl, [], [], d.date); if (!f) { fail(tag + ": no food targets on " + d.date); return; }
    const W = p.weight; if (!(f.cal >= 1200)) fail(tag + ": " + f.cal + " cal on " + d.date);
    if (!(f.pro >= W * .6 && f.pro <= W * 1.2)) fail(tag + ": protein " + f.pro + " g at " + W + " lb");
  }
  if (hardD && restD){ const h = HP.fuel(pl, [], [], hardD.date), r = HP.fuel(pl, [], [], restD.date); if (h && r && h.carb < r.carb) fail(tag + ": fewer carbs on a hard day (" + h.carb + ") than a rest day (" + r.carb + ")"); }
}
Object.keys(kinds).filter(k => !k.endsWith("!")).forEach(k => console.log("FAIL x" + kinds[k] + "  e.g. " + kinds[k + "!"]));
console.log(bad ? bad + " problems in " + n + " plans" : "ALL PASS (" + n + " plans, " + today + ")");
process.exit(bad ? 1 : 0);
