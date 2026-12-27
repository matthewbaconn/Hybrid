// The four plan fixes in Build 13 (plans stamped pv 6 only; Boss, Dec 26, 2026): 1. a first marathon's long run grows until the taper;
// 2. a gentle HYROX and triathlon start for someone who barely runs; 3. 5K and 10K plans on 3 or 4 days start at today's miles and never
// jump; 4. a lighter week before race week for 5K, 10K, HYROX, swim, sprint and Olympic. Checks injury risk across start miles, run
// days, race dates and ages, against the same plan at pv 5. Made-up athletes only. Run: node tests/plan_four_fixes.mjs   (V=1 lists every fail)
import {createRequire} from "node:module"; const req = createRequire(import.meta.url); req("../units.js"); req("../plan.js");
const HP = globalThis.HP, T = "2026-12-28"; let n = 0, bad = 0, plans = 0; const seen = {};
const t = (ok, what, who) => { n++; if (!ok){ bad++; seen[what] = (seen[what] || 0) + 1; if (process.env.V || seen[what] <= 3) console.log("FAIL " + what + " · " + who); } };
const hidden = s => { const m = /^HYROX intervals · (\d+) rounds/.exec(s.title); return m ? m[1] * .62 : /simulation · full/.test(s.title) ? 5 : /simulation · half/.test(s.title) ? 2.5 : 0; };   // HYROX kilometres the title doesn't count
const sum = (a, f) => a.reduce((z, x) => z + f(x), 0), mx = a => Math.max(0, ...a);
function weeks(p){ const pl = HP.buildPlan(p, T); plans++;
  return pl.weeks.map(w => { const s = w.days.flatMap(d => d.sessions).filter(x => x.type !== "race"), run = s.filter(x => x.mi > 0);
    return {ph: w.phase, mi: sum(s, x => (x.mi || 0) + hidden(x)), long: mx(run.filter(x => x.type === "long").map(x => x.mi)), other: mx(run.filter(x => x.type !== "long").map(x => x.mi)), easy: mx(run.filter(x => x.type === "easy").map(x => x.mi)), min: sum(s, x => x.min || HP.sessionMinutes(pl, x) || 0),
      yd: mx(s.map(x => x.yd || 0)), race: w.days.some(d => d.sessions.some(x => x.type === "race")), hard: s.filter(x => x.type === "workout" && !x.base && !/^(Hill|Fartlek)/.test(x.title) || /^HYROX (intervals|race)/.test(x.title)).length}; }); }
const D = {3: [[1, 3, 5], [0, 2, 6]], 4: [[1, 3, 5, 6], [0, 2, 3, 5]], 5: [[0, 1, 3, 4, 5]], 6: [[0, 1, 2, 3, 4, 5]]};
const mk = (goal, N, o, off) => ({name: "T", goal, lifts: 2, liftExp: "Some", sex: "f", weight: 150, height: 66, age: 35, easyPace: 600, hours: 5, swimLevel: "ok", longRide: 15, start: T, built: T, rwFit: 1, longDay: o.days.at(-1), raceDate: HP.addDays(T, (N - 1) * 7 + off), ...o});
const EASE = ["5k", "10k", "hyrox", "swim", "tri_sprint", "tri_olympic"], RUN = ["5k", "10k", "marathon"], MULTI = ["hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full"];
const starts = [[0, 0], [5, 2], [9, 3], [9, 4.5], [15, 6], [22, 8], [30, 11], [45, 15]];
for (const goal of [...RUN, ...MULTI, "swim"]) for (const N of [6, 8, 10, 12, 16, 20, 24]) for (const nd of [3, 4, 5, 6]) for (const days of D[nd]) for (const [weekly, longest] of starts) for (const age of [22, 58]) for (const off of [5, 6]){
  if (goal === "marathon" && N < 10 || goal === "swim" && weekly) continue;
  const p = mk(goal, N, {weekly, longest, days, age}, off), who = [goal, N + "wk", nd + " days " + days, weekly + " mi/wk long " + longest, "age " + age, "race day " + off].join(", ");
  const a = weeks({...p, pv: 5}), b = weeks({...p, pv: 6}), nb = b.filter(w => !w.race), na = a.filter(w => !w.race), gentle = MULTI.includes(goal) && weekly < 8;
  t(b.length === a.length && nb.every(w => w.min > 0), "every week has training", who);
  let best = 0, bestL = 0, bestA = 0, bestLA = 0, upA = 0, upLA = 0;
  na.forEach((w, i) => { if (i){ upA = Math.max(upA, w.mi - bestA); upLA = Math.max(upLA, w.long - bestLA); } bestA = Math.max(bestA, w.mi); bestLA = Math.max(bestLA, w.long); });
  nb.forEach((w, i) => {
    if (goal !== "swim" && (RUN.includes(goal) || gentle)){
      if (i) t(w.mi === (na[i] || {}).mi && best === mx(na.slice(0, i).map(x => x.mi)) || w.mi - best <= Math.max(2.6, best * .15, RUN.includes(goal) && nd > 4 ? upA : 0), "a week grows at most about 2 mi or 15% over the biggest so far", who + ", week " + (i + 1) + ": " + best.toFixed(1) + " to " + w.mi.toFixed(1));
      if (i) t(w.long - bestL <= Math.max(1.01, goal === "marathon" ? 2 : 0, gentle ? 0 : upLA), "the long run grows at most 1 mi (2 in a marathon plan after a flat week)", who + ", week " + (i + 1) + ": " + bestL + " to " + w.long);
      if (w.long > 3 && (gentle && !(nd === 3 && goal.startsWith("tri")) || goal === "marathon")) t(w.long <= w.mi * (goal.startsWith("tri") ? .68 : .5) + .75, "the long run is at most half the week (two thirds in a triathlon plan)", who + ", week " + (i + 1) + ": " + w.long + " of " + w.mi.toFixed(1));
      if (gentle || RUN.includes(goal) && nd <= 4 && w.long >= 2.5) t(w.other <= w.long + .01 || w.other <= (na[i] || {}).other, "no other run is longer than the long run", who + ", week " + (i + 1) + ": " + w.other + " vs " + w.long);
      if (RUN.includes(goal) && nd <= 4 && w.long >= 3) t(w.easy < w.long || w.easy <= (na[i] || {}).easy, "easy runs stay shorter than the long run", who + ", week " + (i + 1) + ": " + w.easy + " vs " + w.long);
    }
    best = Math.max(best, w.mi); bestL = Math.max(bestL, w.long);
  });
  if (gentle){ t(b[0].mi <= Math.max(3.6, weekly + .6), "someone who barely runs starts at about 3 mi or what they run now", who + ": " + b[0].mi); t(b[0].hard === 0, "no hard session in week 1 for them", who); t(bestL >= Math.min(3, bestLA), "and still builds a long run", who); }
  if (["5k", "10k"].includes(goal) && nd <= 4 && weekly >= 5 && weekly <= 15) t(b[0].mi >= weekly - 1.5 - (longest < weekly * .3 ? 1 : 0), "week 1 is close to the miles run now", who + ": " + b[0].mi);
  if (EASE.includes(goal) && N >= 8){ const k = b.length - 2, w = b[k], pk = goal === "swim" ? mx(nb.slice(0, k).map(x => x.min)) : ["5k", "10k"].includes(goal) ? mx(nb.slice(0, k).map(x => x.mi)) : mx(nb.slice(0, k).map(x => x.min)), v = ["5k", "10k"].includes(goal) ? w.mi : w.min;
    t(v <= pk * .92 + .3 || gentle && w.mi <= mx(nb.slice(0, k).map(x => x.mi)) * .8, "the week before race week is lighter", who + ": " + v.toFixed(1) + " of " + pk.toFixed(1)); if (goal === "swim") t(w.yd <= mx(b.slice(0, k).map(x => x.yd)) * .85, "and its longest swim is shorter", who); }
  if (goal === "marathon") t(bestL >= bestLA - 1, "the marathon long run is no shorter than before", who + ": " + bestLA + " to " + bestL);
}
// Dec 27: no other run is longer than that week's long run, at any training time (3 to 12 hours a week), and what a shortened run says adds up
{ const mi = s => sum(s.steps, x => x[1] || 0);
  for (const goal of ["5k", "10k", "half", "marathon", "50k", ...MULTI]) for (const N of [6, 8, 10, 12, 16, 20, 24]) for (const nd of [3, 4, 5, 6]) for (const [weekly, longest] of starts) for (const hours of MULTI.includes(goal) ? [3, 5, 6, 8, 10, 12] : [5]) for (const lifts of [0, 2]){
    if (goal === "marathon" && N < 10) continue;
    const p = mk(goal, N, {weekly, longest, days: D[nd][0], hours, lifts, pv: 6}, 5), pl = HP.buildPlan(p, T), old = HP.buildPlan({...p, pv: 5}, T); plans += 2;
    if (MULTI.includes(goal) && weekly >= 8){ const run = P => P.weeks.filter(w => !w.days.some(d => d.sessions.some(x => x.type === "race"))).map(w => sum(w.days.flatMap(d => d.sessions), x => x.mi || 0)), was = run(old), up = mx(was.slice(1).map((m, i) => m - mx(was.slice(0, i + 1)))), now = run(pl);
      now.slice(1).forEach((m, i) => { const top = mx(now.slice(0, i + 1)); t(m - top <= Math.max(2.6, top * .15, up) + .01, "running never steps up more than it did before", [goal, N + "wk", nd + " days", weekly + "/" + longest, hours + " h", "week " + (i + 2)].join(", ") + ": " + top + " to " + m); }); }
    pl.weeks.forEach((w, i) => { const s = w.days.flatMap(d => d.sessions), who = [goal, N + "wk", nd + " days", weekly + "/" + longest, hours + " h", "week " + (i + 1)].join(", "); if (s.some(x => x.type === "race")) return;
      const L = mx(s.filter(x => x.type === "long").map(x => x.mi || 0)), run = s.filter(x => x.mi > 0 && x.type !== "long"); if (!L) return;
      run.forEach(x => { t(x.mi <= L + .01, "no run is longer than the long run, at any hours", who + ": " + x.title + " vs " + L);
        if (MULTI.includes(goal)) t(x.min > 0 && Math.abs(mi(x) - x.mi) <= .51, "the run's steps add up to its miles", who + ": " + x.title + " steps " + mi(x));
        t(!/undefined|NaN/.test(JSON.stringify(x)), "the run reads right", who + ": " + x.title); });
    }); } }
// nothing else moves: the other goals, and every plan stamped 5 or lower, are the same plan
const strip = pl => JSON.stringify(pl.weeks);
for (const goal of ["half", "50k", "fitness", "everyday", "bike"]) for (const [weekly, longest] of starts) for (const nd of [3, 4, 6]){ const p = mk(goal, 16, {weekly, longest, days: D[nd][0]}, 5); if (goal === "fitness" || goal === "everyday") p.raceDate = null;
  const a5 = HP.buildPlan({...p, pv: 5}, T), a6 = HP.buildPlan({...p, pv: 6}, T);
  // one exception (Dec 27): a half or 50K hard run that was longer than its week's long run is cut to it, and only that run
  if (goal === "half" || goal === "50k") a5.weeks.forEach((w, i) => { const L = mx(w.days.flatMap(d => d.sessions).filter(x => x.type === "long").map(x => x.mi)); w.days.forEach((d, k) => d.sessions.forEach((x, m) => { const y = a6.weeks[i].days[k].sessions[m];
    if (L && x.type === "workout" && x.mi > L && y && y.type === "workout" && y.mi === L){ w.miles = a6.weeks[i].miles; d.sessions[m] = y; } })); });
  t(strip(a5) === strip(a6), goal + " plans are unchanged", weekly + " mi, " + nd + " days"); }
{ const l = N => mx(weeks({...mk("marathon", N, {weekly: 9, longest: 4.5, days: D[3][0]}, 5), pv: 6}).map(w => w.long)); t(l(16) >= 12, "beginner marathon, 16 weeks: a 12 mi long run or more", l(16)); }
// a marathon plan with a short longest run (under 16 mi) says so, the reason it gives is true, and kilometers read right
{ const b = (N, o) => HP.buildPlan({...mk("marathon", N, o, 5), pv: 6, ...o}, T).v3;
  for (const nd of [3, 4, 5, 6]) for (const [weekly, longest] of starts) for (const N of [2, 4, 6, 8, 10, 12, 16, 20, 24, 30]) for (const x of [{}, {easyPace: 840}, {shortDays: [{d: D[nd][0].at(-1), mi: 8}]}, {longPeak: 12, longGoal: "marathon"}, {peak: 20}]){
    const o = {weekly, longest, days: D[nd][0], ...x}, v = b(N, o), m = v.longNote || "", who = N + "wk " + JSON.stringify(o) + " long " + v.far + ": " + m;
    t(v.far >= 16 ? !m : !!(m || v.farNote || /longest run/.test(v.extra)), "a short longest run is said, a long one isn't", who); t(!/undefined|NaN|\u2014/.test(m), "the line reads right", who);
    if (/later race/.test(m)) t([4, 8, 12, 16].some(k => N + k <= 40 && b(N + k, o).far > v.far), "a later race really builds further", who); }
  const v = b(16, {weekly: 9, longest: 4.5, days: D[3][0]}); t(/^Your longest run before race day is 12\.5 mi\./.test(v.longNote) && !/ mi\b/.test(globalThis.HU.text(v.longNote, "metric")), "the beginner's line, in miles and kilometers", v.longNote);
  t(!("longNote" in HP.buildPlan({...mk("marathon", 16, {weekly: 9, longest: 4.5, days: D[3][0]}, 5), pv: 5}, T).v3), "plans made before don't get the line", ""); }
console.log(bad ? "PROBLEMS: " + bad + " of " + n + " checks, " + plans + " plans\n" + Object.entries(seen).map(([k, v]) => v + "  " + k).join("\n") : "ALL PASS, " + n + " checks on " + plans + " plans"); process.exit(bad ? 1 : 0);
