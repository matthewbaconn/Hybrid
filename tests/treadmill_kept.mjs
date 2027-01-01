// A run the plan makes shorter (a missed week, time off, an easy week, a low score) keeps the member's Treadmill or Outside choice.
// Until Jan 1, 2027 a run made shorter after a low week lost it: tapping Treadmill did nothing.   node tests/treadmill_kept.mjs
import "../units.js"; import "../plan.js";
const HP = globalThis.HP, built = "2026-11-02", today = "2026-11-30"; let bad = 0;
const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x).slice(0, 400))); if (!c) bad++; };
const RUN = s => ["easy", "long", "workout"].includes(s.type) && s.mi > 0;
for (const goal of ["half", "fitness", "marathon"]){
  const prof = {name: "C", goal, raceDate: goal === "fitness" ? null : goal === "marathon" ? "2027-04-04" : "2027-03-07", weekly: 25, longest: 9, lifts: 1, days: [0, 1, 3, 5, 6], longDay: 6, weight: 170, start: built, built, pv: 4, rwFit: 1};
  const runs = p => p.weeks.flatMap(w => w.days.flatMap(d => d.sessions.map((s, i) => ({s, key: d.date + "-" + i, date: d.date})))).filter(x => RUN(x.s) && x.date >= today);
  const shape = p => JSON.stringify(p.weeks.map(w => w.days.map(d => d.sessions.map(({venue, ...s}) => s))));
  const plain = HP.applyAuto(HP.buildPlan(prof, built), [], today), cut = runs(plain).filter(x => x.s.adapt);
  t(cut.length > 0, goal + ": nothing ran for weeks, so the plan makes runs shorter (" + cut.length + ")");
  const mill = HP.applyAuto(HP.buildPlan({...prof, venue: "treadmill"}, built), [], today), lost = runs(mill).filter(x => x.s.venue !== "treadmill");
  t(!lost.length, goal + ": with treadmill as the usual place, every run is on it", lost.slice(0, 2));
  t(shape(mill) === shape(plain), goal + ": nothing else about the plan is different");
  if (cut.length){ const one = HP.applyAuto(HP.buildPlan({...prof, venues: {[cut[0].key]: "treadmill"}}, built), [], today), on = runs(one).filter(x => x.s.venue);
    t(on.length === 1 && on[0].key === cut[0].key, goal + ": Treadmill picked for one shortened run stays on that run", on.map(x => x.key)); }
}
console.log(bad ? bad + " failed" : "treadmill kept: all checks pass"); process.exit(bad ? 1 : 0);
