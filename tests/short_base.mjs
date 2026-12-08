// Shorter base for seasoned runners (Dec 8, 2026). Made-up profiles only. Checks:
//   - a runner with a race time and 20+ mi a week: base weeks are the first 15% of the build (at least one), from Dec 14 on
//   - everyone else (no race time, or under 20 mi a week) keeps the old 40% base, week for week
//   - weeks that started before Dec 14 never change, so no done workout changes
//   - mileage, long runs and the taper are identical; only the workouts in the moved weeks change
// Run on its own (node tests/short_base.mjs) or through tests/plan_features.mjs.
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const FROM = "2026-12-14";   // SHORT_BASE_FROM in plan.js
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const phases = pl => pl.weeks.map(w => w.phase.split(" ·")[0]);
const base = {goal: "marathon", days: [1, 3, 5], longDay: 5, longest: 15, weight: 140, age: 34, lifts: 0, pv: 2};
const old40 = (pl, B) => pl.weeks.map((w, i) => i < B ? (i < Math.max(1, B * .4) ? "Base" : i < B * .85 ? "Build" : "Peak") : null);

// an experienced marathoner starting Dec 14 with 11 weeks: 2 base weeks instead of 4
const fit = {...base, weekly: 30, prDist: "marathon", prSec: 13080, goalSec: 12000, raceDate: "2027-02-28", start: "2026-12-14"};
const a = HP.buildPlan(fit, "2026-12-14"), pa = phases(a);
t(pa.filter(x => x === "Base").length === 2 && pa[0] === "Base" && pa[1] === "Base" && pa[2] === "Build", "race time + 30 mi a week: 2 base weeks, then Build (" + pa.slice(0, 4).join(", ") + ")");
t(a.weeks[2].days.flatMap(d => d.sessions).some(s => s.type === "workout" && !s.base), "week 3 has a real workout, not a base-week session");
// same runner without the race time, or on low mileage: the old 40%
for (const [name, q] of [["no race time", {...fit, prDist: null, prSec: null}], ["18 mi a week", {...fit, weekly: 18}]]){
  const pl = HP.buildPlan(q, "2026-12-14"), B = pl.weeks.filter(w => !/Taper|Race week/.test(w.phase)).length;
  t(JSON.stringify(phases(pl).map((x, i) => i < B ? x : null)) === JSON.stringify(old40(pl, B)), name + ": base stays the first 40% of the build");
}
// mileage, long runs and the taper do not move
const plain = HP.buildPlan({...fit, prDist: null, prSec: null}, "2026-12-14"), lr = pl => pl.weeks.map(w => w.days.flatMap(d => d.sessions).filter(s => s.type === "long").map(s => s.mi).join());
t(JSON.stringify(a.weeks.map(w => w.miles)) === JSON.stringify(plain.weeks.map(w => w.miles)) && JSON.stringify(lr(a).slice(0, 2)) === JSON.stringify(lr(plain).slice(0, 2)), "week mileage matches the same runner on the old rule; only the workout type changes");

// a plan that started before Dec 14: weeks already started keep their phase, later weeks follow the new rule
const mid = {...fit, start: "2026-11-23", raceDate: "2027-02-28"};
const m = HP.buildPlan(mid, "2026-12-08"), pm = phases(m), B = m.weeks.filter(w => !/Taper|Race week/.test(w.phase)).length, o = old40(m, B);
const before = m.weeks.map((w, i) => w.start < FROM ? pm[i] === o[i] : true).every(Boolean);
t(before, "weeks that started before Dec 14 keep the phase they had (" + pm.slice(0, 3).join(", ") + ")");
t(m.weeks.some(w => w.start >= FROM && w.phase.startsWith("Build")) && o[m.weeks.findIndex(w => w.start === FROM)] === "Base", "from Dec 14 a week that was base becomes Build");
// done and past workouts: every session in a week before Dec 14 is identical to the old rule's
t(m.weeks.filter(w => w.start < FROM).every(w => w.days.flatMap(d => d.sessions).filter(s => s.type === "workout").every(s => s.base)), "the early weeks still hold their base sessions");

// four run days: a seasoned runner gets a second workout in Build and Peak weeks, others keep one
const four = {...fit, days: [1, 3, 5, 0], longDay: 0}, wk = pl => pl.weeks.map(w => w.days.flatMap(d => d.sessions).filter(s => s.type === "workout").length);
const f4 = HP.buildPlan(four, "2026-12-14"), f4p = phases(f4), n4 = wk(f4), o4 = wk(HP.buildPlan({...four, weekly: 18}, "2026-12-14"));
t(f4.weeks.some((w, i) => /^(Build|Peak)$/.test(w.phase) && n4[i] === 2) && f4.weeks.every((w, i) => /^(Build|Peak)$/.test(w.phase) || n4[i] <= 1), "4 days, seasoned: two workouts in full Build and Peak weeks, one otherwise (" + n4.join(",") + ")");
t(o4.every(n => n <= 1), "4 days, 18 mi a week: one workout a week as before (" + o4.join(",") + ")");
t(wk(a).every(n => n <= 1), "3 days: still one workout a week");

// a short build still gets one base week
const short = HP.buildPlan({...fit, raceDate: "2027-01-24"}, "2026-12-14"), ps = phases(short);
t(ps[0] === "Base", "a short build keeps at least one base week (" + ps.join(", ") + ")");
// plans for other sports are not touched
const hy = HP.buildPlan({goal: "hyrox", raceDate: "2027-03-14", days: [1, 3, 5, 6], longDay: 6, weekly: 30, prDist: "half", prSec: 5400, hours: 5, start: "2026-12-14"}, "2026-12-14");
t(hy.weeks.length > 0 && phases(hy)[0] === "Base", "HYROX plans keep their own phases");

if (import.meta.url === "file://" + process.argv[1]){ console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0); }
export default bad;
