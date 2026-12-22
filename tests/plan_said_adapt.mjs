// The plan adapts to what a member says a workout was (Dec 22, 2026; Boss: "correlate the stats and metrics to what they told us it
// was, and then we can plan the adaptiveness off of that"). Made-up members, no member data.
import "../units.js"; import "../plan.js"; const HP = globalThis.HP;
let n = 0, bad = 0; const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) bad++; };
const st = "2026-12-28", D = k => HP.addDays(st, k), J = JSON.stringify, now = D(28);
const prof = o => ({name: "T", age: 34, sex: "f", weight: 150, height: 66, weekly: 24, longest: 8, days: [0, 1, 2, 3, 5, 6], longDay: 5, lifts: 2, hours: 7, fitLevel: "some", swimLevel: "ok", longRide: 25, start: st, built: st, pv: 4, raceDate: o.goal === "everyday" ? null : D(7 * 14 + 6), ...o});
const mins = (pl, i) => pl.weeks[i].days.flatMap(d => d.sessions).reduce((a, s) => a + (HP.sessionMinutes(pl, s) || 0), 0);
const did = (pl, from, to) => pl.weeks.slice(from, to).flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type !== "race").map((s, i) => ({id: "a" + d.date + i, date: d.date, type: s.mi > 0 ? "run" : ["lift", "bike", "swim"].includes(s.type) ? s.type : "other", mi: s.mi || 0, minutes: Math.round(HP.sessionMinutes(pl, s) || 0), source: "garmin"}))));
const go = (goal, extra, from = 3) => { const p = prof({goal}), pl = HP.buildPlan(p, now); HP.applyAuto(pl, did(pl, 0, from).concat(extra(pl)), now); return pl; };
const each = (min, o) => pl => pl.weeks[3].days.map((d, i) => ({id: "x" + i, date: d.date, type: "other", sport: "Workout", name: "Workout", source: "oura", minutes: min, ...o}));

for (const goal of ["bike", "tri_olympic"]){
  const base = mins(HP.buildPlan(prof({goal}), now), 4), k = Math.round(mins(HP.buildPlan(prof({goal}), now), 3) / 7);
  const cls = go(goal, each(k, {said: "class", rpe: 7})), yoga = go(goal, each(k, {said: "yoga"})), chores = go(goal, each(k, {sport: "Housework", name: "Housework"}));
  t(!(cls.adapt && cls.adapt.kind === "missed"), goal + ": a week of hard classes is not a missed week", J(cls.adapt));
  t(yoga.adapt && yoga.adapt.kind === "missed" && mins(yoga, 4) < base, goal + ": the same minutes of yoga don't stand in for the week", J(yoga.adapt));
  t(chores.adapt && chores.adapt.kind === "missed", goal + ": housework from a ring isn't training", J(chores.adapt));
}
{ const thu = D(31), run = a => { const p = prof({goal: "bike"}), o = HP.buildPlan(p, thu), x = HP.buildPlan(p, thu), logs = did(o, 0, 5).filter(q => q.date < thu).concat([0, 1, 2].map(i => ({id: "c" + i, date: D(28 + i), type: "other", sport: "Workout", name: "Workout", source: "oura", minutes: 90, ...a}))); HP.applyAuto(x, logs, thu); return x.adapt; };
  const hard = run({said: "class", rpe: 9}), none = run({}); t(hard && hard.kind === "extra", "ride plan: three hard 90 minute classes on top make the rest of the week's easy rides shorter", J(hard));
  t(!none || none.kind !== "extra", "the same three with no answer change nothing", J(none)); }
{ // running: a watch "run" they said was a class or a walk isn't run miles and doesn't touch run paces
  const p = prof({goal: "half"}), a = HP.buildPlan(p, now), b = HP.buildPlan(p, now), logs = did(a, 0, 4), fake = d => ({id: "f" + d, date: d, type: "run", mi: 6, minutes: 40, source: "garmin", avg_hr: 120});
  const f = [D(15), D(18), D(22), D(25)].map(fake); HP.applyAuto(a, logs, now); HP.applyAuto(b, logs.concat(f.map(x => ({...x, said: "class"}))), now);
  t(J(a.P) === J(b.P) && J(a.weeks.map(w => w.days)) === J(b.weeks.map(w => w.days)), "half marathon: runs they said were classes change neither paces nor miles", J([a.P, b.P])); }
{ // covered or optional sessions are left alone on a low recovery day; the long run never is replaced
  const p = prof({goal: "half"}), pl = HP.buildPlan(p, now), days = pl.weeks[4].days, lift = days.find(d => d.sessions.some(s => s.type === "lift")), long = days.find(d => d.sessions.some(s => s.type === "long"));
  const act = (d, o) => [{id: "z", date: d.date, type: "other", sport: "Workout", name: "Workout", source: "oura", minutes: 60, said: "class", rpe: 8, ...o}], li = lift.sessions.findIndex(s => s.type === "lift");
  t(HP.coveredBy(pl, act(lift), lift.date)[li] === true || !!HP.dayMatches(pl, act(lift), lift.date)[li], "a class makes that day's lift optional, so it's never eased or chased");
  const lo = long.sessions.findIndex(s => s.type === "long"); t(!HP.dayMatches(pl, act(long), long.date)[lo], "a class never checks off the long run in a race plan");
  t(!HP.coveredBy(pl, act(long, {minutes: 20, rpe: 3}), long.date)[lo], "a short easy class doesn't cover the long run either");
  const r = {level: 2, score: 40}, cv = HP.coveredBy(pl, act(long, {minutes: 120, rpe: 9}), long.date), x = HP.autoEase(pl, {date: long.date, r, isOpen: i => !cv[i]});
  t(cv[lo] && !(x && x.list.some(e => e[2] === lo)), "a big enough workout instead: the plan doesn't also shrink the long run", J([cv, x && x.list])); }
console.log("\n" + (n - bad) + "/" + n + " checks pass"); process.exit(bad ? 1 : 0);
