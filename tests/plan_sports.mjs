// Every sport at app quality (Dec 21, 2026, Build 11; launch/plan-grid-dec21.md "Every sport"). New plans (p.pv 4) only.
//   2 HYROX: a half race simulation about 5 weeks out and a full one about 3 weeks out (beginners and short plans: the half one,
//     3 weeks out); never in a lighter week, the taper or race week; that week has no threshold run, and the day after is not hard
//   + pv 3 plans: no simulation (unchanged)
// Run: node tests/plan_sports.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0, n = 0;
const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 300))); if (!ok) bad++; };
const mon = "2026-12-21", add = HP.addDays;
const LV = {new: {weekly: 0, longest: 0, days: [1, 3, 5, 6], longDay: 5, lifts: 1, liftExp: "New", hours: 4, fitLevel: "new", swimLevel: "new", longRide: 5},
  some: {weekly: 15, longest: 6, days: [0, 1, 2, 4, 5, 6], longDay: 5, lifts: 2, liftExp: "Some", hours: 8, fitLevel: "some", swimLevel: "ok", longRide: 25},
  regular: {weekly: 30, longest: 13, days: [0, 1, 2, 3, 4, 5, 6], longDay: 5, lifts: 2, liftExp: "Regular", hours: 13, fitLevel: "regular", swimLevel: "strong", longRide: 60}};
const prof = (goal, lv, wk, o) => ({name: "T", goal, ...LV[lv], age: 35, sex: "f", weight: 150, height: 66, start: mon, built: mon, pv: 4, raceDate: add(mon, wk * 7 - 2), ...o});
const sessions = w => w.days.flatMap(d => d.sessions);

// 2 HYROX race simulations
for (const lv of Object.keys(LV)) for (const wk of [6, 8, 10, 16, 24]){
  const pl = HP.buildPlan(prof("hyrox", lv, wk), mon), N = pl.weeks.length, tag = "2 hyrox · " + lv + " · " + wk + " wk: ";
  const sims = pl.weeks.map((w, i) => ({i, w, s: sessions(w).find(s => /race simulation/.test(s.title))})).filter(x => x.s);
  const full = sims.filter(x => /full/.test(x.s.title)), half = sims.filter(x => /half/.test(x.s.title));
  if (lv === "new" || wk < 8){ t(half.length === 1 && !full.length, tag + "one half simulation", sims.map(x => x.i + ":" + x.s.title).join(", "));
    if (half[0]) t(N - 1 - half[0].i >= 3 && N - 1 - half[0].i <= 4, tag + "about 3 weeks out", N - 1 - half[0].i); }
  else { t(full.length === 1 && half.length === 1, tag + "a half and a full simulation", sims.map(x => x.i + ":" + x.s.title).join(", "));
    if (full[0] && half[0]){ t(N - 1 - full[0].i >= 3 && N - 1 - full[0].i <= 4, tag + "full about 3 weeks out", N - 1 - full[0].i);
      t(half[0].i < full[0].i && N - 1 - half[0].i >= 5 && N - 1 - half[0].i <= 6, tag + "half about 5 weeks out, before the full", N - 1 - half[0].i); } }
  t(sims.every(x => !/lighter|Taper|Race week/.test(x.w.phase)), tag + "never in a lighter, taper or race week", sims.map(x => x.w.phase).join(", "));
  t(sims.every(x => !sessions(x.w).some(s => s.type === "workout" && !s.base)), tag + "no threshold run in a simulation week");
  const days = pl.weeks.flatMap(w => w.days);
  const after = days.map((d, j) => d.sessions.some(s => /race simulation/.test(s.title)) ? days[j + 1] : null).filter(Boolean);
  t(after.every(d => !d.sessions.some(s => HP.isHard(s))), tag + "the day after a simulation is not hard", after.map(d => d.sessions.map(s => s.title).join("+")).join(" | "));
  const st = sims.flatMap(x => x.s.steps.map(z => z[0])).join(" ");
  t(!sims.length || /SkiErg/.test(st) && /wall balls/.test(st) && /No sled/.test(st), tag + "every station named, with a no-sled option");
}
{ const pl = HP.buildPlan(prof("hyrox", "some", 16, {pv: 3}), mon);
  t(!pl.weeks.some(w => sessions(w).some(s => /simulation/.test(s.title))), "2 pv 3: no simulation (plan unchanged)"); }
t(HP.isProFeature({}, "hyroxSims") && HP.isProFeature({}, "strengthProgression") && HP.PRO_PLAN.includes("hyroxSims"), "Pro-bound plan features ask isProFeature, on for everyone until the Pro switch");

console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
