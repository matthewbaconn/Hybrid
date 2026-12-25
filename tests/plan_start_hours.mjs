// The first week of a triathlon, HYROX, bike or swim plan (Dec 25, 2026): someone who trains more hours a week now never starts lower than
// someone who trains fewer. A 70.3 member at 12 h started at 8.7 h, one at 10 h at 9.2 h. Plans made before STEP_FROM stay exactly as they
// were. Run: node tests/plan_start_hours.mjs
import "../units.js"; import "../plan.js";
const HP = globalThis.HP; let bad = 0; const t = (ok, m, x) => { console.log((ok ? "ok   " : "FAIL ") + m + (ok || !x ? "" : "\n     " + x)); if (!ok) bad++; };
const G = {tri_sprint: {}, tri_olympic: {}, tri_half: {}, tri_full: {}, hyrox: {}, bike: {bikeEvent: "62"}, swim: {swimEvent: "1500"}}, D = {4: [1, 3, 5, 6], 5: [1, 2, 3, 5, 6], 6: [0, 1, 2, 3, 5, 6]}, NEW = "2027-02-01", OLD = "2027-01-25";
const mk = (goal, hours, d, wk, from) => HP.buildPlan({goal, ...G[goal], hours, days: D[d], longDay: 6, raceDate: HP.addDays(from, wk * 7 - 1), built: from, start: from, pv: 4, rwFit: 1, weight: 165, age: 30, prDist: "10k", prSec: 3000, liftExp: "Some", noLift: true, weekly: 18, longest: 8, swimLevel: "ok", longRide: 50}, from).weeks;
const HRS = []; for (let h = 2; h <= 20; h += .5) HRS.push(h); const top = w => Math.max(...w.filter(x => !/Taper|Race/.test(x.phase)).map(x => x.hours));
const low = [], flat = [], jump = [], old = [], peak = []; let n = 0;
for (const goal of Object.keys(G)) for (const d of [4, 5, 6]) for (const wk of [8, 12, 17, 24]){ let best = 0, bh = 0, seen = false;
  for (const h of HRS){ const w = mk(goal, h, d, wk, NEW), o = mk(goal, h, d, wk, OLD), id = goal + " " + d + " days " + wk + " weeks " + h + " h"; n++;
    if (w[0].hours < best - .35) low.push(id + ": starts at " + w[0].hours + " h, " + bh + " h a week starts at " + best); if (w[0].hours > best){ best = w[0].hours; bh = h; }
    if (o[0].hours < w[0].hours - .3) seen = true; if (Math.abs(top(w) - top(o)) > .6) peak.push(id + ": " + top(o) + " to " + top(w)); if (w[0].hours > o[0].hours + 1.8) old.push(id + ": " + o[0].hours + " to " + w[0].hours);
    if (wk >= 12 && top(w) < w[0].hours * 1.05) flat.push(id + ": " + w[0].hours + " to " + top(w));
    for (let i = 1; i < w.length; i++) if (!/Taper|Race/.test(w[i].phase) && !/lighter/.test(w[i - 1].phase) && w[i].hours > w[i - 1].hours * 1.27 + .15) jump.push(id + " week " + w[i].n + ": " + w[i - 1].hours + " to " + w[i].hours); }
  if (goal === "tri_half" && d === 6 && wk === 17) t(seen, "the old start is still there for plans made before the date"); }
t(!low.length, n + " plans: more hours a week never means a smaller first week", low.slice(0, 5).join("\n     ") + " (" + low.length + ")"); t(!flat.length, "every plan still builds from its first week", flat.slice(0, 5).join("\n     ") + " (" + flat.length + ")");
t(!jump.length, "no week jumps from the one before", jump.slice(0, 5).join("\n     ") + " (" + jump.length + ")"); t(!peak.length, "the biggest week stays where it was", peak.slice(0, 5).join("\n     ") + " (" + peak.length + ")"); t(!old.length, "no first week grows by more than two hours", old.slice(0, 5).join("\n     ") + " (" + old.length + ")");
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
