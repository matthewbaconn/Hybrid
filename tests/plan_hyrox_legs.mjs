// HYROX plans keep leg days off the day before a hard session (Dec 30, 2026). The multisport rule read lift titles, so it never saw
// "HYROX strength" (squats, deadlifts, sandbag lunges) as legs or HYROX intervals as hard: most weeks had it the day before 800s.
//   node tests/plan_hyrox_legs.mjs
await import("../plan.js"); const HP = globalThis.HP;
const bad = [], ok = (c, m) => { if (!c) bad.push(m); }, mon = HP.mondayOf("2027-01-06");
const leg = s => s.type === "lift" && /^HYROX strength|lower|full body/i.test(s.title), hard = s => s.type === "long" || s.type === "race" || (s.type === "workout" && !s.base) || (s.type === "hyrox" && !/^Station skills/.test(s.title));
const days = pl => pl.weeks.flatMap(w => w.days), key = s => JSON.stringify({...s, o: 0});
const near = (pl, f, g) => { const a = days(pl); return a.filter((d, i) => a[i + 1] && d.sessions.some(f) && a[i + 1].sessions.some(g)).length; };
let n = 0, before = 0, after = 0;
for (const ds of [[0, 1, 3, 5], [0, 2, 4, 6], [0, 1, 2, 5], [0, 1, 3, 5, 6], [0, 1, 2, 4, 5], [0, 1, 2, 3, 5, 6], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]]) for (const lifts of [1, 2, 3]) for (const longDay of ds.slice(-2)) for (const wks of [6, 12, 20]) for (const liftExp of ["New", "Some"]){
  const p = {name: "T", goal: "hyrox", raceDate: HP.addDays(mon, (wks - 1) * 7 + 5), days: ds, longDay, weekly: 15, longest: 6, prDist: "none", lifts, liftExp, weight: 165, age: 30, start: mon, built: mon, rwFit: 1};
  const a = HP.buildPlan({...p, pv: 6}, mon), b = HP.buildPlan({...p, pv: 7}, mon), at = ds.join("") + " lifts " + lifts + " long " + longDay + " wks " + wks; n++;
  const x = near(a, leg, hard), y = near(b, leg, hard); before += x; after += y;
  ok(y <= x, at + ": more leg days before hard ones (" + x + " to " + y + ")");
  ok(near(b, hard, hard) <= near(a, hard, hard), at + ": more hard days in a row");
  a.weeks.forEach((w, i) => { const v = b.weeks[i], all = z => z.days.flatMap(d => d.sessions.map(key)).sort().join();
    ok(all(w) === all(v), at + " week " + w.n + ": a session was dropped or changed");
    ok(v.days.filter(d => !d.sessions.length).length >= w.days.filter(d => !d.sessions.length).length, at + " week " + w.n + ": a rest day was lost");
    ok(v.days.every(d => d.sessions.length <= 2 && d.sessions.filter(s => s.type === "lift").length <= 1), at + " week " + w.n + ": a crowded day");
    ok(w.days.every((d, k) => d.sessions.some(s => s.type === "long") === v.days[k].sessions.some(s => s.type === "long")), at + " week " + w.n + ": the long run moved"); });
  // days the member picked for lifting stay theirs
  const q = {...p, liftDays: [ds[0], ds[2]]}, day = pl => JSON.stringify(days(pl).map(d => d.sessions.filter(s => s.type === "lift").map(s => s.title)));
  ok(day(HP.buildPlan({...q, pv: 7}, mon)) === day(HP.buildPlan({...q, pv: 6}, mon)), at + ": picked lifting days changed");
}
// four or more days with the usual two lifts: none left at all
for (const ds of [[0, 1, 3, 5], [0, 1, 3, 5, 6], [0, 1, 2, 3, 5, 6], [0, 1, 2, 3, 4, 5]]) for (const longDay of ds.slice(-1)){
  const b = HP.buildPlan({name: "T", goal: "hyrox", raceDate: HP.addDays(mon, 15 * 7 + 5), days: ds, longDay, weekly: 15, longest: 6, prDist: "none", lifts: 2, liftExp: "Some", weight: 165, age: 30, start: mon, built: mon, rwFit: 1, pv: 7}, mon);
  ok(near(b, leg, hard) === 0, ds.join("") + ": " + near(b, leg, hard) + " leg days still sit before a hard day"); }
// every other kind of plan is exactly what version 6 made
for (const goal of ["5k", "half", "marathon", "tri_half", "tri_sprint", "bike", "swim", "everyday", "fitness"]){
  const p = {name: "T", goal, raceDate: ["everyday", "fitness"].includes(goal) ? null : HP.addDays(mon, 15 * 7 + 5), days: [0, 1, 2, 3, 5, 6], longDay: 6, weekly: 20, longest: 7, prDist: "none", lifts: 2, liftExp: "Some", weight: 165, age: 30, start: mon, built: mon, rwFit: 1, hours: 7};
  const w = pv => JSON.stringify(HP.buildPlan({...p, pv}, mon).weeks); ok(w(6) === w(7), goal + ": changed"); }
console.log(n + " HYROX plans: leg days before a hard session " + before + " to " + after + (bad.length ? "\n" + bad.slice(0, 20).join("\n") + "\n" + bad.length + " problems" : ", all good"));
if (bad.length) process.exit(1);
