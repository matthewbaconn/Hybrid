// Your own training paces (Dec 8, 2026). Tests the plan logic in plan.js:
//   - the VDOT-style zones from a race match Daniels' published tables within a few seconds, and get slower in order
//   - cleaning: absurd values clamp to 3:00-20:00/mi, junk is dropped, no zones means no override
//   - validation: easy slower than steady, steady than threshold, threshold than interval, interval than repetition
//   - a set zone flows into plan.P, the workout steps, the Garmin pace targets and (through applyAuto) the server's plan
//   - blank zones keep following the runs, and are nudged to stay in order around a set one
//   - past and completed workouts keep their old paces (paceOn), feedback grades them against the old paces, and
//     earlier feedback nudges to a zone the member set are dropped from the day it was set
//   - readiness, heat and feedback still ease on top of a set zone by the same amount as on an auto one
// Run: node tests/pace_zones.mjs   (also run from tests/plan_features.mjs, so the PR checks run it)
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const f = HP.fmtPace, near = (a, b, d) => Math.abs(a - b) <= d;

// --- zone math against Daniels' Running Formula tables (VDOT 50: 5K 19:57, marathon 3:10:49 = 7:17/mi, T 6:51, I 6:15 (1:34/400);
//     VDOT 40: 5K 24:08, marathon 3:49:45 = 8:46/mi, T 8:12, I 7:29 (1:52/400). R = 6 s per 400 m under I)
const z50 = HP.zonesFromRace("5k", 19 * 60 + 57), z40 = HP.zonesFromRace("5k", 24 * 60 + 8);
t(near(z50.vdot, 50, .3) && near(z40.vdot, 40, .3), "a 19:57 5K is VDOT 50 and a 24:08 5K is VDOT 40 (" + z50.vdot + ", " + z40.vdot + ")");
t(near(z50.M, 437, 3) && near(z50.T, 411, 4) && near(z50.I, 375, 4), "VDOT 50 marathon, threshold and interval paces match the table (" + f(z50.M) + " " + f(z50.T) + " " + f(z50.I) + ")");
t(near(z40.M, 526, 3) && near(z40.T, 492, 4) && near(z40.I, 449, 4), "VDOT 40 paces match the table (" + f(z40.M) + " " + f(z40.T) + " " + f(z40.I) + ")");
t(z50.E >= 495 && z50.E <= 545, "VDOT 50 easy sits inside the table's easy range (" + f(z50.E) + ")");
for (const [d, s] of [["5k", 1500], ["10k", 3000], ["half", 6600], ["marathon", 14400]]){
  const z = HP.zonesFromRace(d, s); t(z && z.E > z.M && z.M > z.T && z.T > z.I && z.I > z.R && z.I - z.R === 24, d + " in " + HP.fmtTime(s) + " gives zones in order, slowest to fastest");
}
const zh = HP.zonesFromRace("half", 3600 + 45 * 60), z10 = HP.zonesFromRace("10k", HP.riegel(3600 + 45 * 60, 13.109, 6.214));
t(near(zh.vdot, z10.vdot, 1.2), "a half and its equivalent 10K give about the same VDOT");
t(HP.zonesFromRace("5k", 300) === null && HP.zonesFromRace("marathon", 0) === null && HP.zonesFromRace("ultra", 9000) === null, "impossible times and unknown distances give null");
t(HP.zonesFromRace("marathon", 210) && near(HP.zonesFromRace("marathon", 210).M * 26.219, 3.5 * 3600, 90), "a marathon typed 3:30 (read as 3 min 30 s) is taken as 3:30:00, like the setup screen");

// --- cleaning and validation
const c = HP.cleanPaces({E: 99999, M: 1, T: "abc", I: 400.4, R: null, at: "2026-12-08", x: 5});
t(c.E === 1200 && c.M === 180 && c.T === undefined && c.I === 400 && c.R === undefined && c.at === "2026-12-08" && !("x" in c), "absurd paces clamp to 3:00-20:00/mi, junk is dropped, extra keys go");
t(HP.cleanPaces({}) === null && HP.cleanPaces(null) === null && HP.cleanPaces([1]) === null && HP.cleanPaces({E: 500, at: "Monday"}).at === null, "no zones means no override; a bad date is dropped");
const auto = {E: 584, M: 499, T: 468, I: 434, R: 414};
t(HP.paceCheck(auto, {E: null, M: null, T: null, I: 425, R: null}) === null, "one zone set, the rest auto: fine");
t(/Repetition \/ mile is on auto at 6:54: set it too/.test(HP.paceCheck(auto, {I: 405})), "a set zone that passes an auto one says which auto zone to set too");
t(/Easy has to be slower than steady/.test(HP.paceCheck(auto, {E: 480, M: 490})), "easy faster than steady is refused");
t(/Easy has to be slower than steady/.test(HP.paceCheck(auto, {E: 420})), "easy typed faster than the auto steady pace is refused, not quietly pushing the other zones faster");
t(/Steady \/ marathon has to be slower than threshold/.test(HP.paceCheck(auto, {M: 440, T: 450})), "steady faster than threshold is refused");
t(/Threshold \/ tempo has to be slower than interval/.test(HP.paceCheck(auto, {T: 400, I: 400})), "threshold equal to interval is refused");
t(/Interval \/ 5K has to be slower than repetition/.test(HP.paceCheck(auto, {I: 380, R: 390})), "interval faster than repetition is refused");
t(/between 3:00 and 20:00/.test(HP.paceCheck(auto, {R: 120})) && /between 3:00 and 20:00/.test(HP.paceCheck(auto, {E: 1500})), "a pace under 3:00 or over 20:00 is refused before saving");
const ez = HP.effZones(auto, {I: 360});
t(ez.R < ez.I && ez.T > ez.I && ez.R === 357, "a blank zone that would cross a set one is nudged past it (repetition " + f(ez.R) + ")");

// --- the override flows into the plan, its steps and the watch
const today = "2026-12-08";
const prof = {name: "Test", goal: "marathon", raceDate: "2027-02-21", goalSec: 12600, weekly: 30, longest: 15, prDist: "marathon", prSec: 13080, weight: 140,
  lifts: 3, liftExp: "Lots", days: [1, 3, 5], longDay: 5, age: 34, liftDays: [0, 2, 4], built: "2026-12-02", pv: 2, start: "2026-11-30"};
const base = HP.buildPlan(prof, today), zones = HP.zonesFromRace("5k", 1300);
const ov = {E: zones.E, M: zones.M, T: zones.T, I: zones.I, R: zones.R, at: today};
const pl = HP.buildPlan({...prof, paces: ov}, today);
t(pl.P.I === zones.I && pl.P.T === zones.T && pl.P.M === zones.M && pl.P.R === zones.R, "set zones replace interval, threshold, marathon and repetition paces (" + f(base.P.I) + " -> " + f(pl.P.I) + ")");
t(pl.P.E[0] === zones.E - 25 && pl.P.E[1] === zones.E + 25 && pl.P.L[0] < pl.P.E[0], "easy is a 50 s range around the set pace, long runs a little quicker at the fast end");
t(pl.P.H < pl.P.M && pl.P.H > pl.P.T, "half pace is re-derived between threshold and marathon");
t(pl.P.G === base.P.G, "race-day goal pace stays the member's goal time");
t(JSON.stringify(pl.Pauto) === JSON.stringify(base.P) && JSON.stringify(pl.P0) === JSON.stringify(base.P), "Pauto and P0 keep the paces without the override (what Settings shows as auto)");
const only = HP.buildPlan({...prof, paces: {I: 400, at: today}}, today);
t(only.P.I === 400 && only.P.T === base.P.T && only.P.E[0] === base.P.E[0], "a single set zone changes only that zone");
// a future interval workout: the Garmin pace target is centred on the set interval pace
const days = pl.weeks.flatMap(w => w.days).filter(d => d.date >= today);
const wd = days.find(d => d.sessions.some(s => s.type === "workout" && !s.base && s.k === "T" || s.k === "I" || s.k === "M"));
const ws = wd && wd.sessions.find(s => s.type === "workout");
if (ws){
  const gw = HP.garminWorkout(pl, ws, {}, false, wd.date), steps = JSON.stringify(gw);
  const mps = sec => Math.round(1609.344 / sec * 1000) / 1000;
  t(steps.includes(String(mps(pl.P[ws.k] - 5))) && !steps.includes(String(mps(base.P[ws.k] - 5))), "the Garmin workout's target speed comes from the set " + ws.k + " pace (" + ws.title + ")");
} else t(false, "found a future workout to export");
// the server's plan (applyAuto with runs) keeps the override on top of the auto paces
const runs = [{id: "r1", source: "strava", date: "2026-12-03", type: "run", mi: 5.5, minutes: 59, rpe: 3}];
const srv = HP.applyAuto(HP.buildPlan({...prof, paces: ov}, today), runs, today);
t(srv.P.I === zones.I && srv.Pauto && srv.Pauto.I === HP.applyAuto(HP.buildPlan(prof, today), runs, today).P.I, "applyAuto (the server and app path) re-applies the override after the auto paces");
const twice = HP.applyAuto(HP.applyAuto(HP.buildPlan({...prof, paces: ov}, today), runs, today), runs, today);
t(twice.P.I === zones.I && twice.Pauto.I === srv.Pauto.I, "applying twice is stable (no override stacked on an override)");
const off = HP.applyAuto(HP.buildPlan({...prof, autoPace: false, paces: ov}, today), runs, today);
t(off.P.I === zones.I, "the override holds with auto paces switched off");

// --- past and completed workouts keep their paces
t(HP.paceOn(pl, "2026-12-07") === pl.Pauto && HP.paceOn(pl, today) === pl.P && HP.paceOn(pl, "2026-12-20") === pl.P, "before the day zones were set: old paces; from that day: the new ones");
t(HP.paceOn(pl, today, true) === pl.Pauto && HP.paceOn(pl, "2026-12-09", true) === pl.P, "a workout already done on the day of the change keeps its old paces");
t(HP.paceOn(base, "2026-12-01") === base.P, "no override: every date uses the plan's paces");
// a second change keeps the first override for workouts done under it
const ov2 = HP.nextPaces(ov, {I: 395}, "2026-12-15");
const pl2 = HP.buildPlan({...prof, paces: ov2}, "2026-12-15");
t(ov2.prev && ov2.prev.I === zones.I && ov2.prev.at === today && !ov2.prev.prev, "changing paces again keeps the zones it replaces (one level)");
t(HP.paceOn(pl2, "2026-12-10").I === zones.I && HP.paceOn(pl2, "2026-12-05").I === base.P.I && HP.paceOn(pl2, "2026-12-16").I === 395, "dates under the first override keep it, earlier dates keep auto, later ones get the new zone");
const rs = HP.nextPaces(ov, {}, "2026-12-15"), plR = HP.buildPlan({...prof, paces: rs}, "2026-12-15");
t(!HP.hasZones(rs) && rs.prev && plR.P.I === base.P.I && HP.paceOn(plR, "2026-12-10").I === zones.I, "Reset all to auto: future runs go back to auto, workouts done under the override keep it");
t(HP.nextPaces(null, {}, today) === null, "resetting with nothing set stores nothing");

// --- feedback: old workouts graded against old paces; old nudges to a set zone dropped
const later = "2027-01-12", plL = HP.buildPlan({...prof, paces: {...ov, at: later}}, later), baseL = HP.buildPlan(prof, later);
const past = plL.weeks.flatMap(w => w.days).filter(d => d.date < later).reverse().find(d => d.sessions.some(s => s.type === "workout" && !s.base && HP.PACE_KEYS.includes(s.k) && s.k !== "G"));
if (past){
  const i = past.sessions.findIndex(s => s.type === "workout"), s = past.sessions[i], tg = baseL.P[s.k];
  // reps 5% faster than the old target: graded "easy" against the old paces and the plan nudges that pace faster
  const fast = {id: "w", source: "garmin", date: past.date, type: "run", name: s.title, mi: 4, minutes: 34, laps: JSON.stringify([[1609.34, 560], [1609.34, Math.round(tg * .95)], [1609.34, Math.round(tg * .95)], [1609.34, 560]])};
  const F0 = HP.feedback(baseL, [fast], later), F1 = HP.feedback(plL, [fast], later);
  const k0 = past.date + "-" + i;
  t(F0.assess[k0] && F1.assess[k0] && F0.assess[k0].verdict === F1.assess[k0].verdict && F0.assess[k0].target === F1.assess[k0].target, "a workout done before the change is graded against the paces it had (" + (F1.assess[k0] || {}).verdict + ")");
  t(F0.offs[s.k] < 0 && !F1.offs[s.k], "a nudge from before the change no longer moves a zone the member set");
} else t(false, "found a past workout to grade");
// readiness and heat still ease on top of the set zone by the same amount
t(HP.ADJ[1].workout === "Easier today: do one rep fewer and run the reps at the slow end of the range." && HP.pace(pl.P, "I") === f(pl.P.I - 5) + "–" + f(pl.P.I + 5), "a low-readiness day eases to the slow end of the same ±5 s range around the set zone, no further");
const hot = .03, eased = k => (P => P[k] + P[k] * hot)(pl.P) - pl.P[k], easedA = k => (P => P[k] + P[k] * hot)(base.P) - base.P[k];
t(Math.abs(eased("I") - easedA("I")) < 2, "a hot day slows a set zone by the same share as an auto one");

console.log(bad ? bad + " failed" : "ALL PASS"); if (process.argv[1] && process.argv[1].endsWith("pace_zones.mjs")) process.exit(bad ? 1 : 0);
export default bad;
