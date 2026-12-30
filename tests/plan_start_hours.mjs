// The first week of a triathlon, HYROX, bike or swim plan (Dec 25, 2026): someone who trains more hours a week now never starts lower than
// someone who trains fewer. A 70.3 member at 12 h started at 8.7 h, one at 10 h at 9.2 h. Plans made before STEP_FROM stay exactly as they
// were. Run: node tests/plan_start_hours.mjs
import "../units.js"; import "../plan.js";
const HP = globalThis.HP; let bad = 0; const t = (ok, m, x) => { console.log((ok ? "ok   " : "FAIL ") + m + (ok || !x ? "" : "\n     " + x)); if (!ok) bad++; };
const G = {tri_sprint: {}, tri_olympic: {}, tri_half: {}, tri_full: {}, hyrox: {}, bike: {bikeEvent: "62"}, swim: {swimEvent: "1500"}}, D = {4: [1, 3, 5, 6], 5: [1, 2, 3, 5, 6], 6: [0, 1, 2, 3, 5, 6]}, NEW = "2027-02-01", OLD = "2027-01-25";
const mk = (goal, hours, d, wk, from, o = {}) => HP.buildPlan({goal, ...G[goal], hours, days: D[d], longDay: 6, raceDate: HP.addDays(from, wk * 7 - 1), built: from, start: from, pv: HP.PLAN_V, rwFit: 1, weight: 165, age: 30, prDist: "10k", prSec: 3000, liftExp: "Some", noLift: true, weekly: 18, longest: 8, swimLevel: "ok", longRide: 50, ...o}, from).weeks;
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
// plan version 6: someone who barely runs keeps the gentle start, and the lighter weeks before a race stay as light as they were
{ const J = JSON.stringify, soft = [], tap = [], date = w => J(w.map(x => [x.phase, x.days.map(d => d.sessions.map(s => ({...s, o: 0})))])); let g = 0, tn = 0;
  for (const goal of Object.keys(G)) for (const d of [4, 5, 6]) for (const wk of [6, 8, 12, 17, 24]) for (const h of [3, 5, 8, 10, 12, 14, 18]) for (const weekly of [0, 3, 5, 7.5, 8, 18, 35]){
    const o = {weekly, longest: weekly / 2.5}, a = mk(goal, h, d, wk, OLD, o), b = mk(goal, h, d, wk, NEW, o), id = goal + " " + d + " days " + wk + " weeks " + h + " h " + weekly + " mi";
    if (weekly < 8 && /^tri|hyrox/.test(goal)){ g++; if (date(a) !== date(b)) soft.push(id); }
    b.forEach((w, i) => { if (/Taper|Race/.test(w.phase)){ tn++; if (w.hours > a[i].hours + .3) tap.push(id + " week " + w.n + ": " + a[i].hours + " to " + w.hours); } }); }
  t(!soft.length, g + " triathlon and HYROX plans under 8 miles a week: the gentle start is exactly the plan it was", soft.slice(0, 5).join("\n     ") + " (" + soft.length + ")"); t(!tap.length, tn + " lighter weeks before a race: none gets heavier", tap.slice(0, 5).join("\n     ") + " (" + tap.length + ")"); }
// Dec 30: nor does the higher start make the running step up faster than it did (or more than about 2.5 mi or 15% over the
// biggest week so far). On three days a 70.3 already steps up more than that at 10 h: at 12 h it may match the 10 h plan, never pass it
{ const up = [], mi = w => w.filter(x => !/Race/.test(x.phase)).map(x => x.days.flatMap(d => d.sessions).reduce((z, s) => z + (s.mi || 0), 0)), most = a => a.map((m, i) => i ? m - Math.max(...a.slice(0, i)) : 0); let n2 = 0;
  for (const goal of ["tri_sprint", "tri_olympic", "tri_half", "tri_full", "hyrox"]) for (const days of [[1, 3, 5], [1, 3, 5, 6], [1, 2, 3, 5, 6], [0, 1, 2, 3, 5, 6]]) for (const wk of [8, 10, 12, 16, 20, 24]) for (const h of [5, 8, 10, 12, 15]) for (const [weekly, longest] of [[8, 3], [9, 4.5], [15, 6], [22, 8], [35, 12]]) for (const lifts of [0, 2]){
    const o = {weekly, longest, days, longDay: days.at(-1), ...(lifts ? {lifts, noLift: undefined} : {})}, a = mi(mk(goal, h, 6, wk, OLD, o)), b = mi(mk(goal, h, 6, wk, NEW, o)), was = Math.max(...most(a), goal === "tri_half" && days.length === 3 && h > 10 ? Math.max(...most(mi(mk(goal, 10, 6, wk, OLD, o)))) : 0); n2++;
    most(b).forEach((x, i) => { const top = i ? Math.max(...b.slice(0, i)) : 0; if (i && x > Math.max(2.6, top * .15, was) + .01) up.push(goal + " " + days + " " + wk + " weeks " + h + " h " + weekly + "/" + longest + " lifts " + lifts + " week " + (i + 1) + ": " + top + " to " + b[i]); }); }
  t(!up.length, n2 + " plans: the higher start never makes the running step up faster", up.slice(0, 5).join("\n     ") + " (" + up.length + ")"); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
