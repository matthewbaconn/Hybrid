// Every sport at app quality (Dec 21, 2026, Build 11; launch/plan-grid-dec21.md "Every sport"). New plans (p.pv 4) only.
//   2 HYROX: a half race simulation about 5 weeks out and a full one about 3 weeks out (beginners and short plans: the half one,
//     3 weeks out); never in a lighter week, the taper or race week; that week has no threshold run, and the day after is not hard
//     and never in a week with an added race (or right next to one)
//   3 long rides: 70.3 reaches 3 h 45, full distance about 4 h 45 by 16 weeks (5 h 30 by 24; rides grow about 15% a week), a metric century 3 h 30, a century 5 h 30,
//     for anyone past beginner; a lighter or taper week never rides longer than the build did; the week before a bike event rides shorter;
//     no week of these plans grows more than +30% (or +60 min) on the week before
//   4 swim events, sprint and Olympic tri, the 31 mi ride: the week builds from week 1 to the peak even when the member's hours are
//     already at the top of the event's range (it was the same week for 24 weeks; at least +8% by the peak); the 10K swim's long swim reaches 7,000 yd
//   5 a 70.3 or full-distance plan whose longest ride, run or swim falls well short of the race says so in plain words (plan.note),
//     naming only what falls short; plans that reach it, and other goals, have no note
//   + pv 3 plans: unchanged (no simulation, rides as before)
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
{ const pl = HP.buildPlan(prof("hyrox", "some", 16, {events: [{date: add(mon, 12 * 7 + 6), name: "Half marathon"}, {date: add(mon, 10 * 7 + 6), name: "10K"}]}), mon);
  const simWeeks = pl.weeks.filter(w => sessions(w).some(s => /simulation/.test(s.title)));
  const evDates = [add(mon, 12 * 7 + 6), add(mon, 10 * 7 + 6)];
  const clash = simWeeks.filter(w => evDates.some(d => d >= add(w.start, -3) && d <= add(w.start, 9)));
  t(simWeeks.length >= 1 && !clash.length, "2 hyrox with added races: simulations stay clear of race weeks", simWeeks.map(w => w.n).join(","));
}

// 3 long rides
const ride = w => Math.max(0, ...sessions(w).filter(s => s.type === "bike" && /^Long ride/.test(s.title)).map(s => s.min));
const wkMin = (pl, w) => sessions(w).reduce((a, s) => a + (s.type === "race" ? 0 : s.min || HP.sessionMinutes(pl, s) || 0), 0);
for (const [g, x, want16, want24] of [["tri_half", {}, 225, 225], ["tri_full", {}, 285, 330], ["bike", {bikeEvent: "62"}, 210, 210], ["bike", {bikeEvent: "100"}, 330, 330]])
  for (const lv of ["some", "regular"]) for (const wk of [16, 24]){
    const pl = HP.buildPlan(prof(g, lv, wk, x), mon), tag = "3 " + g + (x.bikeEvent ? " " + x.bikeEvent + " mi" : "") + " · " + lv + " · " + wk + " wk: ";
    const pre = pl.weeks.filter(w => !/Taper|Race week/.test(w.phase)), top = Math.max(...pre.map(ride));
    t(top >= (wk === 16 ? want16 : want24), tag + "longest ride " + top + " min reaches " + (wk === 16 ? want16 : want24));
    const lt = pl.weeks.map((w, i) => ({w, i})).filter(({w}) => /lighter|Taper/.test(w.phase) && ride(w)).filter(({w, i}) => ride(w) > Math.max(...pl.weeks.slice(0, i).filter(y => !/lighter/.test(y.phase)).map(ride)));
    t(!lt.length, tag + "lighter and taper weeks ride no longer than the build", lt.map(({w}) => w.n + ":" + ride(w)).join(", "));
    const jumps = pl.weeks.map((w, i) => i && !sessions(w).some(s => s.type === "race") ? [wkMin(pl, pl.weeks[i - 1]), wkMin(pl, w), w.n] : null).filter(Boolean).filter(([a, b]) => b > Math.max(a * 1.3, a + 60) + 1);
    t(!jumps.length, tag + "no week jumps over +30%", jumps.map(([a, b, n]) => n + ": " + a + "->" + b).join(", "));
    // Dec 21 plan check: the long ride grows about 15% a week (never more than a fifth or 20 min over the longest full week before it)
    let hi = 0; const fast = []; pre.forEach(w => { const r = ride(w); if (hi && !/lighter/.test(w.phase) && r > Math.max(hi * 1.2, hi + 20) + 1) fast.push(w.n + ": " + hi + "->" + r); if (!/lighter/.test(w.phase)) hi = Math.max(hi, r); });
    t(!fast.length, tag + "the long ride grows gently week to week", fast.join(", "));
    if (g === "bike"){ const N = pl.weeks.length; t(ride(pl.weeks[N - 2]) <= top * .65, tag + "the week before the event rides shorter (" + ride(pl.weeks[N - 2]) + " min)"); }
  }
{ const a = HP.buildPlan(prof("tri_full", "new", 16), mon), b = HP.buildPlan(prof("tri_full", "new", 16, {pv: 3}), mon);
  t(Math.max(...a.weeks.map(ride)) === Math.max(...b.weeks.map(ride)), "3 beginners keep the longest ride they had (they get the plain note instead)", Math.max(...a.weeks.map(ride)) + " vs " + Math.max(...b.weeks.map(ride))); }
// 4 swim events and short races build
for (const [g, x] of [["swim", {swimEvent: "1500"}], ["swim", {swimEvent: "5000"}], ["swim", {swimEvent: "10000"}], ["tri_sprint", {}], ["tri_olympic", {}], ["bike", {bikeEvent: "31"}]])
  for (const lv of Object.keys(LV)) for (const wk of [10, 16, 24]){
    const pl = HP.buildPlan(prof(g, lv, wk, x), mon), tag = "4 " + g + (x.swimEvent ? " " + x.swimEvent + " m" : x.bikeEvent ? " " + x.bikeEvent + " mi" : "") + " · " + lv + " · " + wk + " wk: ";
    const pre = pl.weeks.filter(w => !/Taper|Race week/.test(w.phase)), w1 = wkMin(pl, pre[0]), top = Math.max(...pre.map(w => wkMin(pl, w)));
    t(top >= w1 * (wk < 16 ? 1.05 : 1.08), tag + "builds from " + Math.round(w1) + " to " + Math.round(top) + " min");
    const jumps = pl.weeks.map((w, i) => i && !sessions(w).some(s => s.type === "race") ? [wkMin(pl, pl.weeks[i - 1]), wkMin(pl, w), w.n] : null).filter(Boolean).filter(([a, b]) => b > Math.max(a * 1.3, a + 60) + 1);
    t(!jumps.length, tag + "no week jumps over +30%", jumps.map(([a, b, n]) => n + ": " + a + "->" + b).join(", "));
    if (x.swimEvent === "10000" && lv !== "new" && wk >= 16){ const y = Math.max(...pre.flatMap(w => sessions(w).filter(s => s.type === "swim").map(s => s.yd || 0)));
      t(y >= 7000, tag + "long swim reaches 7,000 yd (" + y + ")"); }
  }
// 5 honest note
for (const g of ["tri_half", "tri_full"]) for (const lv of Object.keys(LV)) for (const wk of [10, 16, 24]){
  const pl = HP.buildPlan(prof(g, lv, wk), mon), tag = "5 " + g + " · " + lv + " · " + wk + " wk: ";
  const pre = pl.weeks.filter(w => !/Taper|Race week/.test(w.phase)).flatMap(sessions), need = g === "tri_full" ? [300, 16, 3500] : [180, 11, 2100];
  const r = Math.max(...pre.filter(s => s.type === "bike").map(s => s.min)), y = Math.max(...pre.filter(s => s.type === "swim").map(s => s.yd || 0)), m = Math.max(...pre.filter(s => s.mi > 0).map(s => s.mi));
  const shortOf = r < need[0] * .75 || m < need[1] * .75 || y < need[2] * .75;
  t(!!pl.note === shortOf, tag + (shortOf ? "short of the race, says so" : "reaches the race, no note"), pl.note || "(no note)");
  if (pl.note){ t(/^At the hours you have now, your longest /.test(pl.note) && !/undefined|NaN/.test(pl.note) && pl.note.length < 320, tag + "the note reads plainly", pl.note);
    t((r < need[0] * .75) === /ride/.test(pl.note) && (y < need[2] * .75) === /swim/.test(pl.note), tag + "names only what falls short", pl.note); }
}
t(!HP.buildPlan(prof("tri_olympic", "new", 16), mon).note && !HP.buildPlan(prof("tri_full", "new", 16, {pv: 3}), mon).note, "5 no note for an Olympic plan or a pv 3 plan");
{ const pl = HP.buildPlan(prof("hyrox", "some", 16, {pv: 3}), mon);
  t(!pl.weeks.some(w => sessions(w).some(s => /simulation/.test(s.title))), "2 pv 3: no simulation (plan unchanged)"); }
// 6 (Dec 21 plan check) long rides start from the member's own longest ride and the week stays near their hours
for (const [g, x] of [["bike", {bikeEvent: "62"}], ["bike", {bikeEvent: "100"}], ["bike", {bikeEvent: "31"}], ["tri_half", {}], ["tri_full", {}]])
  for (const lv of ["new", "some", "regular"]) for (const wk of [6, 8, 16]){
    const pf = prof(g, lv, wk, x), pl = HP.buildPlan(pf, mon), tag = "6 " + g + (x.bikeEvent ? " " + x.bikeEvent + " mi" : "") + " · " + lv + " · " + wk + " wk: ";
    const have = pf.longRide * 4, w1 = pl.weeks[0], all = sessions(w1).filter(s => s.type === "bike").map(s => s.min);
    t(Math.max(...all) <= Math.max(30, have * 1.25, have + 20), tag + "no week-1 ride well over the member's longest (" + Math.max(...all) + " vs " + have + ")");
  }
{ const pf = prof("bike", "some", 6, {bikeEvent: "62", hours: 3, days: [1, 3, 5, 6], lifts: 0, noLift: true}), pl = HP.buildPlan(pf, mon);
  const w1 = wkMin(pl, pl.weeks[0]), rides = pl.weeks.filter(w => !/Taper|Race week|lighter/.test(w.phase)).map(ride);
  t(w1 <= 3 * 60 * 1.15, "6 metric century, 3 h a week: week 1 stays near 3 h (" + w1 + " min)");
  t(rides.every((r, i) => !i || r <= Math.max(rides[i - 1] * 1.2, rides[i - 1] + 20)), "6 metric century, 3 h a week: the long ride grows gently (" + rides.join(", ") + ")"); }
t(HP.isProFeature({}, "hyroxSims") && HP.isProFeature({}, "strengthProgression") && HP.PRO_PLAN.includes("hyroxSims"), "Pro-bound plan features ask isProFeature, on for everyone until the Pro switch");

console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
