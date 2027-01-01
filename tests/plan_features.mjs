// Plan logic for the Nov 14 batch: short races, every sport counts, treadmill/outside, effort-based feedback, cycle.
//   node tests/plan_features.mjs
import "./device_copies.mjs";   // Dec 29: one workout from two devices counts once
import {fileURLToPath} from "node:url";
import "../plan.js";
import unitsBad from "./units.mjs";   // Dec 7: the units utility tests run with the plan tests (PR checks)
import "./swims.mjs";   // Dec 29: a swim's yards, time and pace per 100
import syntaxBad from "./syntax_all.mjs";   // Dec 7: every test script must parse (a broken // line once stalled #388)
import zonesBad from "./pace_zones.mjs";   // Dec 8: your own training paces
import "./progress_heart.mjs";   // Dec 26: heart rate zones on Progress (throws when one fails)
import moveBad from "./move_skip.mjs";   // Dec 10: move and skip any workout type
import prBad from "./pr_body_check.mjs";   // Dec 10: the PR format checker
import v3Bad from "./plan_v3.mjs";   // Dec 10: plan engine v3 (ramp, cutbacks, taper, short days, paces, re-planning)
import gapBad from "./plan_gap.mjs";   // Dec 11: base weeks before a far-off race (no empty Today)
import emptyBad from "./plan_never_empty.mjs";   // Dec 11: no plan starts with an empty first week (also nightly)
import kmBad from "./km_labels.mjs";   // Dec 15: Calendar and day labels follow the km setting
import b9Bad from "./build9_audit.mjs";   // Dec 15: the build 9 audit fixes
import auditBad from "./build_audit_check.mjs";   // Dec 18: build 11 audit check (static part: spellings, Optional style; the browser part runs in Design checks)
import addFbBad from "./ask_add_fallback.mjs";   // Dec 18: an add request always carries its Add card (build 11)
import fuelBad from "./fuel_days.mjs";   // Dec 21: food targets follow the training day on every plan, carb load, one in-race carb number
import weekRevBad from "./week_review.mjs";   // Dec 23: the week in review
import nextMealBad from "./next_meal.mjs";   // Dec 23: the next meal from what was already eaten
import vo2Bad from "./effort_vo2.mjs";   // Dec 23: VO2 max estimate, never a guess
import racePlanBad from "./race_plan.mjs";   // Dec 23: race day plan, every pace adds up to the goal
import sizeBad from "./fuel_size.mjs";   // Dec 24: extra food follows the size of the session
import driftBad from "./cardiac_drift.mjs";   // Dec 15: cardiac drift on every run
import insteadBad from "./workout_instead.mjs";   // Dec 22: another workout than the planned one, Apple Health clocks, "What was this?"
import shapeBad from "./plan_saved_shape.mjs";   // Dec 30: a saved plan keeps its shape when plan.js changes
import numBad from "./number_rules.mjs";   // Dec 30: numbers nobody can do (3 miles in 3 minutes) are caught
import sameBad from "./plan_saved_same_ci.mjs";   // Dec 30: saved plans come out the same as with main's plan.js
import fiveBad from "./plan_five_runs.mjs";   // Dec 30: 5 chosen run days stay 5 runs on a tiny week (task 126)
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-11-14";
{ // a running plan always has runs, even when the saved profile has no run days (Dec 21 member audit)
  const {spawnSync} = await import("node:child_process"), r = spawnSync(process.execPath, [fileURLToPath(new URL("./plan_no_days.mjs", import.meta.url))], {encoding: "utf8"});
  t(r.status === 0, "no run days saved: " + ((r.stdout || "").trim().split("\n").pop() || r.stderr)); if (r.status !== 0) console.log((r.stdout || "").split("\n").filter(l => /^FAIL/.test(l)).join("\n") + (r.stderr || ""));
}
for (const goal of ["5k", "10k", "half", "marathon", "50k", "hyrox", "tri_sprint", "tri_half", "tri_full", "swim", "bike"]) for (const d of [1, 4, 9, 13]) {
  const pl = HP.buildPlan({goal, raceDate: HP.addDays(today, d), days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 10, hours: 5}, today);
  const race = pl.weeks.flatMap(w => w.days).find(x => x.sessions.some(s => s.type === "race"));
  t(race && race.date === HP.addDays(today, d) && /Race week/.test(pl.weeks[pl.weeks.length - 1].phase), goal + " race in " + d + " days builds a plan ending in race week");
}
const pl = HP.buildPlan({goal: "half", raceDate: "2027-02-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, age: 30}, today);
const ez = pl.weeks[1].days.find(x => x.sessions.some(s => s.type === "easy"));
const pk = {id: "p", date: ez.date, type: "other", sport: "Pickleball", name: "Evening game", minutes: 70};
t(HP.sportOf(pk).label === "Racquet sport", "pickleball is a racquet sport");
t(HP.dayMatches(pl, [pk], ez.date)[0] && HP.dayMatches(pl, [pk], ez.date)[0].sub, "pickleball covers a missed easy run");
t(!HP.dayMatches(pl, [{...pk, minutes: 10}], ez.date)[0], "10 min of pickleball does not");
const run = {id: "r", date: ez.date, type: "run", mi: 4, minutes: 40};
t(HP.dayMatches(pl, [pk, run], ez.date)[0].id === "r", "a real run still takes the easy session first");
const sm = HP.actSummary(pl, [pk], pk, ez.date);
t(sm.name === "Pickleball" && /Counted as today's easy run/.test(sm.lines.join(" ")), "summary names the sport and how it counted");
{ // Dec 22: a hard session never fills an easy day, on plans built with the new rules; an older plan keeps what it ticked
  const nw = HP.buildPlan({...pl.profile, pv: 4, built: "2026-12-22"}, today), old = HP.buildPlan({...pl.profile, pv: 3, built: "2026-12-01"}, today), ed = q => q.weeks[1].days.find(x => x.sessions.some(s => s.type === "easy")), D = ed(nw).date, O = ed(old).date;
  const ei = ed(nw).sessions.findIndex(s => s.type === "easy"), oi = ed(old).sessions.findIndex(s => s.type === "easy"), hy = {id: "h", type: "other", sport: "HYROX", name: "HYROX race", minutes: 73}, on = (q, a, d, i) => (HP.dayMatches(q, [{...a, date: d}], d)[i] || {}).id;
  t(on(nw, {...hy, rpe: 8}, D, ei) === undefined && on(nw, hy, D, ei) === undefined, "a hard HYROX race doesn't fill an easy day, rated or not");
  t(on(nw, {...hy, rpe: 5}, D, ei) === "h" && on(nw, {...pk, rpe: 6}, D, ei) === "p" && on(nw, {...pk, rpe: 7}, D, ei) === undefined, "moderate still counts for it; from 7 of 10 it doesn't");
  t(on(nw, {id: "r", type: "run", mi: 5, minutes: 40, rpe: 9}, D, ei) === "r", "a run is still that day's run, however hard");
  t(on(old, {...hy, rpe: 8}, O, oi) === "h", "a plan built before keeps the day it ticked off");
  const L = (q, d, now) => HP.actSummary(q, [{...hy, rpe: 8, date: d}], {...hy, rpe: 8, date: d}, now).lines.join(" ");
  t(/Too hard to count as today's easy run.*skip the easy run if your legs are tired/.test(L(nw, D, D)) && !/skip/.test(L(nw, D, HP.addDays(D, 2))) && /Ticked off today's easy run, but it was harder/.test(L(old, O, O)) && !/same aerobic work/.test(L(nw, D, D) + L(old, O, O)), "the summary says so plainly: " + L(nw, D, D));
}
t(HP.effortOf({type: "other", minutes: 30, rpe: 8}) === 8, "typed effort wins");
t(HP.effortOf({type: "other", minutes: 30, avg_hr: 170}, 190) >= 7, "heart rate sets effort when there is no rating");
const wk = pl.weeks[2].days.find(x => x.sessions.some(s => s.type === "workout")), wi = wk.sessions.findIndex(s => s.type === "workout");
const tm = HP.buildPlan({...pl.profile, venues: {[wk.date + "-" + wi]: "treadmill"}}, today), s2 = tm.weeks[2].days.find(x => x.date === wk.date).sessions[wi];
t(s2.venue === "treadmill", "treadmill choice sticks to its session");
const gw = HP.garminWorkout(tm, s2, {}, false, wk.date);
t(!gw || /^Treadmill · /.test(gw.workoutName), "watch gets one workout labeled Treadmill");
const td = HP.buildPlan({...pl.profile, venue: "treadmill", venues: {[wk.date + "-" + wi]: "outside"}}, today);
t(td.weeks[1].days.flatMap(d => d.sessions).filter(x => ["easy", "long", "workout"].includes(x.type)).every(x => x.venue === "treadmill")
  && td.weeks[2].days.find(x => x.date === wk.date).sessions[wi].venue === "outside", "treadmill default covers every run; one run can still go outside");
t(td.weeks[1].days.flatMap(d => d.sessions).filter(x => x.type === "lift").every(x => !x.venue), "lifts never get a venue");
const zz = HP.zonesFrom({}, 30);
t(zz && zz.estimated && zz.base === 187 && HP.hrFor("E", zz).zone === 2 && HP.hrFor("T", zz).zone === 4, "zones from age; easy = Z2, threshold = Z4");
t(HP.zonesFrom({hr_method: "lthr", hr_lthr: 170}).method === "lthr", "threshold-based zones");
const hp = HP.buildPlan({...pl.profile, target: "hr"}, today), hw = hp.weeks[3].days.flatMap(d => d.sessions).find(x => x.type === "workout");
const hg = HP.garminWorkout({...hp, hrZones: zz}, hw, {}, false, "2026-12-01");
t(hg && JSON.stringify(hg).includes('"HEART_RATE"') && !JSON.stringify(hg).includes('"PACE"'), "run by heart rate: watch gets bpm targets, not pace");
const fg = HP.garminWorkout(HP.buildPlan({...pl.profile, target: "feel"}, today), hw, {}, false, "2026-12-01");
t(fg && !JSON.stringify(fg).includes('"PACE"'), "run by feel: no pace alarms on the watch");
const fb = HP.feedback(pl, [{id: "e", date: ez.date, type: "run", minutes: 40, mi: 0, rpe: 8}], HP.addDays(ez.date, 1));
t(Object.values(fb.assess).some(a => a.byFeel && a.verdict === "hard"), "no-watch run rated 8/10 counts as too hard");
const cy = {on: true, last: "2026-11-01", len: 28, plen: 5};
t(HP.cyclePhase(cy, "2026-11-02").key === "period" && HP.cyclePhase(cy, "2026-11-20").key === "luteal", "cycle phases");
t(/make today easy/.test(HP.cycleAdvice(cy, "2026-11-02", [{type: "workout", title: "Tempo"}], ["cramps"]).today), "cramps turn a hard day easy");
t(HP.cyclePhase({on: false, last: "2026-11-01"}, "2026-11-02") === null, "cycle off: nothing");
// low mileage on many days: week 1 stays within ~20% of what the athlete runs now (beginner 5K page sends people here)
const DAYSETS = {3: [1, 3, 6], 4: [1, 3, 5, 6], 5: [0, 1, 3, 5, 6], 6: [0, 1, 2, 3, 5, 6]}; let over = [];
for (const goal of ["5k", "10k", "half", "fitness"]) for (const wk of [0, 5, 8, 10, 12, 15, 20]) for (const n of [3, 4, 5, 6]) {
  const lp = HP.buildPlan({goal, days: DAYSETS[n], longDay: 6, weekly: wk, longest: 3, raceDate: goal === "fitness" ? undefined : "2027-02-28"}, "2026-11-16");
  if (lp.weeks[0].miles > Math.max(8, wk) * 1.2) over.push(goal + " " + wk + "mi " + n + "d = " + lp.weeks[0].miles);
}
t(!over.length, "low-mileage week 1 within 20% of current miles" + (over.length ? ": " + over.join(", ") : ""));
const b5 = HP.buildPlan({goal: "5k", days: DAYSETS[5], longDay: 6, weekly: 8, longest: 3, raceDate: "2027-02-28"}, "2026-11-16");
const runsW1 = b5.weeks[0].days.filter(d => d.sessions.some(s => s.mi)).map(d => HP.dow(d.date));
t(runsW1.length === 3 && runsW1.every((d, i) => !i || d - runsW1[i - 1] > 1), "8 mi on 5 days: 3 runs, none back to back (" + runsW1 + ")");
const old5 = HP.buildPlan({goal: "5k", days: DAYSETS[5], longDay: 6, weekly: 8, longest: 3, raceDate: "2027-02-28", start: "2026-11-09"}, "2026-11-15");
t(old5.weeks[0].days.filter(d => d.sessions.some(s => s.mi)).length === 5, "weeks before the change keep their run days (check-offs stay put)");
const s20 = HP.buildPlan({goal: "half", days: DAYSETS[5], longDay: 6, weekly: 20, longest: 8, raceDate: "2027-02-28"}, "2026-11-16");
t(s20.weeks.every(w => /Race week/.test(w.phase) || w.days.filter(d => d.sessions.some(s => s.mi)).length === 5), "20 mi/week on 5 days still runs all 5 days");
// Pinned lifting days (Nov 17, preview "liftdays"): lifts stay on the days the athlete picked, the count stays theirs
const liftOn = (w) => w.days.map((d, i) => d.sessions.some(s => s.type === "lift") ? i : -1).filter(i => i >= 0);
const pinRun = HP.buildPlan({goal: "half", raceDate: "2027-03-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2, liftDays: [1, 3]}, today);
t(pinRun.weeks.filter(w => !/Race week/.test(w.phase)).every(w => liftOn(w).join() === "1,3"), "half plan: lifts on the pinned Tue + Thu every week before race week");
const rw = pinRun.weeks[pinRun.weeks.length - 1], rIdx = rw.days.findIndex(d => d.sessions.some(s => s.type === "race"));
t(!rw.days.slice(Math.max(0, rIdx - 1), rIdx + 1).some(d => d.sessions.some(s => s.type === "lift")), "no lift on race day or the day before, even if pinned");
const pinOne = HP.buildPlan({goal: "10k", raceDate: "2027-02-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 3, liftDays: [5]}, today);
t(pinOne.weeks[1].days[5].sessions.some(s => s.type === "lift") && liftOn(pinOne.weeks[1]).length === 3, "one pinned day + the plan picks the other two");
const pinMore = HP.buildPlan({goal: "10k", raceDate: "2027-02-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 1, liftDays: [1, 3, 5]}, today);
t(liftOn(pinMore.weeks[1]).length === 1, "more pins than lifting days never adds lifts");
const pinBad = HP.buildPlan({goal: "half", raceDate: "2027-03-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2, liftDays: ["x", 9, -1, 2.5]}, today);
const pinNone = HP.buildPlan({goal: "half", raceDate: "2027-03-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2}, today);
t(JSON.stringify(pinBad.weeks) === JSON.stringify(pinNone.weeks), "junk pins are ignored (same plan as no pins)");
for (const goal of ["hyrox", "tri_olympic", "everyday"]){
  const pm = HP.buildPlan({goal, raceDate: goal === "everyday" ? null : "2027-03-07", days: [0, 1, 3, 4, 6], longDay: 6, weekly: 15, longest: 6, hours: 6, lifts: 2, fitLevel: "some", liftDays: [1, 4]}, today);
  t(pm.weeks.slice(0, 4).every(w => [1, 4].every(d => w.days[d].sessions.some(s => s.type === "lift"))), goal + ": lifts land on the pinned Tue + Fri");
}
{ // The day after a hard workout (Dec 30): what changes, what never does, on every goal
  const {spawnSync} = await import("node:child_process"), r = spawnSync(process.execPath, [fileURLToPath(new URL("./plan_hard_next.mjs", import.meta.url))], {encoding: "utf8"});
  t(r.status === 0, "after a hard workout: " + ((r.stdout || "").trim().split("\n").pop() || r.stderr)); if (r.status !== 0) console.log((r.stdout || "").split("\n").filter(l => /^FAIL/.test(l)).join("\n") + (r.stderr || ""));
}
{ // Shorter base for seasoned runners (Dec 8): tests/short_base.mjs runs here too, so the pull-request checks cover it
  const {spawnSync} = await import("node:child_process"), r = spawnSync(process.execPath, [fileURLToPath(new URL("./short_base.mjs", import.meta.url))], {encoding: "utf8"});
  t(r.status === 0, "short base: " + ((r.stdout || "").trim().split("\n").pop() || r.stderr)); if (r.status !== 0) console.log((r.stdout || "").split("\n").filter(l => /^FAIL/.test(l)).join("\n") + (r.stderr || ""));
}
{ // Plan safety (Dec 21, Matthew: "people are trusting us not to injure them"): every sport, level, age and sex starts at the
  // member's level and builds safely (plan_safe_build), marathon/half long runs from a small base (plan_long_share), and
  // adapted weeks after time off, extra runs, double syncs (plan_adapt_safe). Also nightly (nightly.yml).
  const {spawnSync} = await import("node:child_process");
  for (const f of ["plan_safe_build.mjs", "plan_long_share.mjs", "plan_four_fixes.mjs", "plan_adapt_safe.mjs", "plan_multi_adapt.mjs", "plan_daily.mjs", "plan_steps_add_up.mjs", "plan_race_week.mjs", "plan_hyrox_legs.mjs", "plan_long_marathon.mjs", "plan_own_longest.mjs", "plan_easy_now.mjs", "plan_easy_length.mjs", "plan_real_runners.mjs"]){
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("./" + f, import.meta.url))], {encoding: "utf8"});
    t(r.status === 0, f + ": " + ((r.stdout || "").trim().split("\n").pop() || r.stderr)); if (r.status !== 0) console.log((r.stdout || "").split("\n").filter(l => /^FAIL/.test(l)).slice(0, 15).join("\n") + (r.stderr || ""));
  }
}
// Picked cardio days on everyday strength plans (Nov 29: a member couldn't change his cardio days). One cardio session on
// each picked day and none on the others; lifts go to the other days first; no pick = the plan exactly as before.
{ const cardioOn = w => w.days.map((d, i) => d.sessions.some(s => s.type !== "lift") ? i : -1).filter(i => i >= 0);
  const liftsOf = w => w.days.flatMap(d => d.sessions).filter(s => s.type === "lift").length;
  const base = {goal: "everyday", bodyGoal: "lose", fitLevel: "some", cardio: "mix", days: [0, 1, 2, 3, 4, 5], longDay: 5, lifts: 3, liftExp: "Some"};
  const none = HP.buildPlan(base, today), picked = HP.buildPlan({...base, cardioDays: [1, 3, 5]}, today);
  t(picked.weeks.every(w => cardioOn(w).join() === "1,3,5"), "everyday: cardio only on the picked Tue, Thu, Sat, every week (incl. circuits)");
  t(picked.weeks.every(w => w.days.every(d => d.sessions.filter(s => s.type !== "lift").length <= 1)), "everyday: one cardio session per picked day");
  t(picked.weeks.every(w => liftsOf(w) === liftsOf(none.weeks[picked.weeks.indexOf(w)])), "everyday: the number of lifts stays the same");
  t(picked.weeks.slice(0, 4).every(w => [0, 2, 4].every(d => w.days[d].sessions.some(s => s.type === "lift"))), "everyday: lifts move to the days without cardio");
  t(picked.weeks.every(w => w.days[5].sessions.some(s => s.long)), "everyday: the longer session stays on its day when it's a cardio day");
  const moved = HP.buildPlan({...base, days: [0, 2, 4, 6], longDay: 6, lifts: 2, fitLevel: "regular", cardio: "run", bodyGoal: "maintain", cardioDays: [0, 2]}, today);
  t(moved.weeks.every(w => cardioOn(w).join() === "0,2") && moved.weeks.every(w => w.days[2].sessions.some(s => s.long)), "everyday: longer session moves to the last cardio day if its day isn't one");
  const all = HP.buildPlan({...base, days: [0, 1, 2, 3], longDay: 3, lifts: 4, bodyGoal: "gain", liftExp: "Lots", cardioDays: [0, 1, 2, 3], liftDays: [0, 2]}, today);
  t(all.weeks.every(w => cardioOn(w).join() === "0,1,2,3" && [0, 2].every(d => w.days[d].sessions.some(s => s.type === "lift"))), "everyday: every day cardio + pinned lifts: both kept, lifts share days");
  t(all.weeks.every(w => w.days.every(d => d.sessions.length <= 2)), "everyday: never more than 2 sessions a day");
  const junk = HP.buildPlan({...base, cardioDays: ["x", 9, -1, 2.5, 6]}, today);   // 6 = Sunday, not a training day
  t(JSON.stringify(junk.weeks) === JSON.stringify(none.weeks), "everyday: junk or non-training cardio days are ignored (same plan as no pick)");
  const run = {goal: "half", raceDate: "2027-03-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2};
  t(JSON.stringify(HP.buildPlan({...run, cardioDays: [0]}, today).weeks) === JSON.stringify(HP.buildPlan(run, today).weeks), "running plans ignore cardio days");
  const hy = {goal: "hyrox", raceDate: "2027-03-07", days: [0, 1, 3, 4, 6], longDay: 6, hours: 6, lifts: 2};
  t(JSON.stringify(HP.buildPlan({...hy, cardioDays: [1]}, today).weeks) === JSON.stringify(HP.buildPlan(hy, today).weeks), "HYROX plans ignore cardio days");
  t(JSON.stringify(HP.cardioPins({cardioDays: [5, "3", 3, 8]})) === "[3,5]", "cardio days are cleaned and sorted");
}
// Keep my running mileage (Nov 30, Matthew: a slider for miles a week on the strength plan). Runs add up to the slider's miles
// (80% in a lighter week), one longer run on the long day, leg lifts off the day before it; off = the plan exactly as before.
{ const mi = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0);
  const runs = w => w.days.flatMap(d => d.sessions).filter(s => s.type === "easy");
  const legsOn = (w, d) => w.days[d].sessions.some(s => s.type === "lift" && /lower|legs|full body/i.test(s.title));
  const base = {goal: "everyday", bodyGoal: "maintain", fitLevel: "regular", cardio: "run", days: [0, 1, 3, 5, 6], longDay: 6, lifts: 4, liftExp: "Lots"};
  for (const k of [12, 25, 40]){
    const pl = HP.buildPlan({...base, keepMi: k}, today), full = pl.weeks.filter(w => !/lighter/.test(w.phase)), light = pl.weeks.filter(w => /lighter/.test(w.phase));
    t(full.every(w => Math.abs(mi(w) - k) <= 2), "keep " + k + " mi: every normal week plans about " + k + " mi (" + full[0].miles + ")");
    t(light.every(w => Math.abs(mi(w) - k * .8) <= 2), "keep " + k + " mi: lighter weeks plan about 80%");
    t(pl.weeks.every(w => w.days[6].sessions.some(s => s.long && s.mi >= Math.max(...runs(w).map(r => r.mi)))), "keep " + k + " mi: the longest run is on the long day");
    t(pl.weeks.every(w => w.days.flatMap(d => d.sessions).filter(s => s.type === "lift").length === 4), "keep " + k + " mi: all 4 lifts stay");
    t(pl.weeks.every(w => !legsOn(w, 5)), "keep " + k + " mi: no leg lift the day before the long run");
    t(pl.weeks.every(w => w.days.every(d => d.sessions.length <= 2)), "keep " + k + " mi: never more than 2 sessions a day");
  }
  const off = HP.buildPlan(base, today);
  t(mi(off.weeks[1]) < 20 && mi(HP.buildPlan({...base, keepMi: 30}, today).weeks[1]) >= 28, "keep mileage on holds 30 mi where the plan alone gives under 20");
  for (const x of [{keepMi: 0}, {keepMi: null}, {keepMi: "x"}, {cardio: "walk", keepMi: 30}, {cardio: "mix", keepMi: 30}])
    t(JSON.stringify(HP.buildPlan({...base, ...x}, today).weeks) === JSON.stringify(HP.buildPlan({...base, cardio: x.cardio || base.cardio}, today).weeks), "keep mileage off or not running cardio (" + JSON.stringify(x) + "): plan exactly as before");
  const half = {goal: "half", raceDate: "2027-03-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2};
  t(JSON.stringify(HP.buildPlan({...half, keepMi: 40}, today).weeks) === JSON.stringify(HP.buildPlan(half, today).weeks), "running plans ignore keep mileage");
  t(HP.keepMiOf({...base, keepMi: 200}) === 50 && HP.keepMiOf({...base, keepMi: 2}) === 6, "kept miles are held between 6 and 50");
  const cd = HP.buildPlan({...base, keepMi: 24, cardioDays: [1, 3, 6]}, today);
  t(cd.weeks.every(w => w.days.map((d, i) => d.sessions.some(s => s.type !== "lift") ? i : -1).filter(i => i >= 0).join() === "1,3,6"), "keep mileage + picked cardio days: runs only on those days");
}
{ // Paces that follow runs with no heart rate (Dec 8): tests/pace_evidence.mjs runs here too, so the pull-request checks cover it
  const {spawnSync} = await import("node:child_process"), r = spawnSync(process.execPath, [fileURLToPath(new URL("./pace_evidence.mjs", import.meta.url))], {encoding: "utf8"});
  t(r.status === 0, "pace evidence: " + ((r.stdout || "").trim().split("\n").pop() || r.stderr)); if (r.status !== 0) console.log((r.stdout || "").split("\n").filter(l => /^FAIL/.test(l)).join("\n") + (r.stderr || ""));
}
// Nov 17: easy pace is optional in setup ("leave it blank"). Blank = paces from current miles, slower for fewer miles;
// older profiles without a pace keep the 10:00 default (their plans don't change).
{ const base = {goal: "5k", raceDate: HP.addDays(today, 70), days: [1, 3, 6], longDay: 6, longest: 3, prDist: "none", prSec: null, easyPace: null};
  const E = q => HP.fitnessFrom ? HP.fitnessFrom(q).pace.E[0] : null;
  const pl0 = HP.buildPlan({...base, weekly: 5, paceUnknown: true}, today);
  t(pl0 && pl0.weeks.length > 0, "a plan builds with no race and no pace");
  if (HP.fitnessFrom){
    t(E({...base, weekly: 5, paceUnknown: true}) > E({...base, weekly: 30, paceUnknown: true}), "blank pace: fewer miles = slower easy pace");
    t(Math.abs(E({...base, weekly: 5}) - E({...base, weekly: 30})) < 1, "older profiles without a pace keep the same default");
  }
}
{ // Beginner week 1 (CEO shift B3 re-measure, Nov 18): plans built from Nov 18 on (pv 2) start at about what the runner does
  // now: week 1 <= max(stated x 1.2, stated + 2) on 5K/10K, 3-6 days, 2-20 mi; no 25%+ spikes for low-mileage starts;
  // plans built before (no pv) and 15+ mi/week plans keep exactly the same shape (check-offs are keyed to sessions).
  const DAYSET = {3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [0, 1, 3, 4, 6], 6: [0, 1, 2, 3, 4, 6]};
  let over = [], spikes = [], changed = 0;
  for (const goal of ["5k", "10k"]) for (const nd of [3, 4, 5, 6]) for (const w of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20]) {
    const p = {goal, weekly: w, longest: Math.max(2, Math.round(w / 3)), days: DAYSET[nd], longDay: 6, lifts: 0, pv: 2, start: "2026-11-23", raceDate: goal === "5k" ? "2027-02-28" : null};
    const m = HP.buildPlan(p, "2026-11-18").weeks.map(x => x.miles);
    if (m[0] > Math.max(w * 1.2, w + 2) + 1e-9) over.push(`${goal} ${nd}d ${w}mi: week 1 ${m[0]}`);
    if (w < 8) for (let i = 1; i < Math.min(m.length - 3, 10); i++) if (m[i] > Math.max(m[i - 1] * 1.25, m[i - 1] + 2.5) && m[i] > Math.max(...m.slice(0, i)) * 1.25) { spikes.push(`${goal} ${nd}d ${w}mi week ${i + 1}: ${m.slice(0, i + 1)}`); break; }
  }
  for (const goal of ["5k", "half", "marathon"]) for (const w of [15, 20, 30, 45]) {
    const p = {goal, weekly: w, longest: Math.round(w / 3), days: [0, 1, 3, 4, 6], longDay: 6, lifts: 2, start: "2026-11-23", raceDate: "2027-03-28"};
    if (JSON.stringify(HP.buildPlan(p, "2026-11-18").weeks) !== JSON.stringify(HP.buildPlan({...p, pv: 2}, "2026-11-18").weeks)) changed++;
  }
  const old = {goal: "5k", weekly: 3, longest: 2, days: [1, 3, 5], longDay: 5, lifts: 0, start: "2026-11-16"};
  t(!over.length, "beginner week 1 stays within +20% or +2 mi of what they run now" + (over.length ? ": " + over.slice(0, 3).join("; ") : ""));
  t(!spikes.length, "low-mileage starts climb without 25% spikes" + (spikes.length ? ": " + spikes.slice(0, 2).join("; ") : ""));
  t(!changed, "15+ mi/week plans are unchanged by the fix");
  t(JSON.stringify(HP.buildPlan(old, "2026-11-18").weeks) === JSON.stringify(HP.buildPlan({...old, pv: 1}, "2026-11-18").weeks) && HP.buildPlan(old, "2026-11-18").weeks[0].miles === 9,
    "plans built before Nov 18 keep their shape until rebuilt");
  const nw = HP.buildPlan({...old, pv: HP.PLAN_V, start: "2026-11-23"}, "2026-11-18").weeks[0];
  t(nw.miles <= 5 && nw.days.some(d => d.sessions.some(s => /walk breaks/.test(JSON.stringify(s.steps)))) && !nw.days.some(d => d.sessions.some(s => s.type === "workout")),
    "a 3 mi/week beginner's first week: about 5 mi, short runs with walk breaks, no hard workout");
}
{ // Sleep outlier + stress nudges (Matthew, Nov 18 list)
  const dev = {}; for (let i = 1; i <= 14; i++) dev[HP.addDays("2026-11-18", -i)] = {sleep_h: 7 + (i % 3) * 0.2};
  t(HP.sleepOutlier({...dev, "2026-11-18": {sleep_h: 7.1}}, "2026-11-18") === null, "sleep: a normal night says nothing");
  const sh = HP.sleepOutlier({...dev, "2026-11-18": {sleep_h: 5}}, "2026-11-18");
  t(sh && sh.dir === "short" && /5 h/.test(sh.text) && /less than your usual 7\.2 h/.test(sh.text) && /shortest night/.test(sh.text) && /easy/.test(sh.text), "sleep: a short night says how far off and what it means");
  const lg = HP.sleepOutlier({...dev, "2026-11-18": {sleep_h: 9.6}}, "2026-11-18");
  t(lg && lg.dir === "long" && /more than your usual/.test(lg.text), "sleep: a long night is named too");
  t(HP.sleepOutlier({"2026-11-17": {sleep_h: 7}, "2026-11-18": {sleep_h: 4}}, "2026-11-18") === null, "sleep: no note without a week of history");
  t(HP.stressNudge({high_s: 20 * 60, avg: 30, qualifier: "balanced"}, 28, 0) === null, "stress: a calm day sends nothing");
  const b = HP.stressNudge({high_s: 50 * 60, avg: 45, qualifier: "stressful"}, 30, 0);
  t(b && b.kind === "breathe" && /50 minutes of high stress/.test(b.body) && /breathe in for 4/i.test(b.body), "stress: a stressful stretch gets a breathing nudge");
  t(HP.stressNudge({high_s: 0, avg: 52, qualifier: "stressful"}, 35, 1).kind === "breathe" && HP.stressNudge({high_s: 0, avg: 52, qualifier: "stressful"}, 48, 1) === null,
    "stress: Garmin's 'stressful' counts only when it's well above the member's normal");
  const r = HP.stressNudge({high_s: 150 * 60, avg: 70, qualifier: "very_stressful"}, 30, 2);
  t(r && r.kind === "rest" && /rest/.test(r.body), "stress: a very stressful day with low readiness suggests taking the day off");
}

{ // Lay out your own week (Nov 30, Matthew: "it won't let me pick the same day for either ... You should be able to set it up however you want")
  const on = (w, f) => w.days.map((d, i) => d.sessions.some(f) ? i : -1).filter(i => i > -1).join();
  const isLift = s => s.type === "lift", isRun = s => s.type !== "lift" && s.type !== "rest", mi = w => w.days.reduce((a, d) => a + d.sessions.reduce((x, s) => x + (s.mi || 0), 0), 0);
  const fit = {goal: "everyday", bodyGoal: "maintain", fitLevel: "regular", cardio: "run", keepMi: 25, ownWeek: 1, liftDays: [0, 1, 2, 3, 4], cardioDays: [0, 1, 2, 3, 5], days: [0, 1, 2, 3, 4, 5], longDay: 5, lifts: 5};
  const w = HP.buildPlan(fit, today).weeks[1];
  t(on(w, isLift) === "0,1,2,3,4" && on(w, isRun) === "0,1,2,3,5", "own week: lifts and runs land on exactly the ticked days, the same day included");
  t(Math.abs(mi(w) - 25) <= 2, "own week: kept miles still add up (" + mi(w) + " mi)");
  t(w.days[5].sessions.some(s => s.mi && s.mi === Math.max(...w.days.flatMap(d => d.sessions.map(x => x.mi || 0)))), "own week: the longer run is on the picked day");
  const r = HP.buildPlan({goal: "half", raceDate: "2027-02-21", weekly: 22, longest: 8, ownWeek: 1, days: [0, 1, 3, 5, 6], liftDays: [0, 3], lifts: 2, longDay: 6}, today).weeks[2];
  t(on(r, isLift) === "0,3" && on(r, isRun) === "0,1,3,5,6", "own week on a half plan: lifts go on run days when ticked that way");
  const six = HP.buildPlan({...fit, liftDays: [0, 1, 2, 3, 4, 5], lifts: 6}, today).weeks[1];
  t(on(six, isLift) === "0,1,2,3,4,5", "own week: more than four lift days are kept, not cut to four");
  const eve = HP.buildPlan({...fit, liftDays: [1, 3, 4], lifts: 3}, today).weeks[1].days[4].sessions.find(isLift);
  t(eve && /upper/i.test(eve.title), "own week: the lift the day before the longer run is upper body when another lift can swap (" + (eve && eve.title) + ")");
}
{ // Brand check (Matthew, Nov 30): run here because PR checks run this file on every pull request (pr-checks.yml is protected)
  const {spawnSync} = await import("node:child_process");
  const br = spawnSync(process.execPath, [fileURLToPath(new URL("./brand.mjs", import.meta.url))], {encoding: "utf8"});
  for (const l of (br.stdout || "").split("\n")) if (/^FAIL /.test(l)) console.log("FAIL brand: " + l.slice(5));
  t(br.status === 0, "brand check: no retired logo or old brand name in member emails, the app or the site (tests/brand.mjs)");
}

{ // Goal box (Nov 30, Matthew: "a typing spot where you can just put 'I want to get strong and get faster' or 'I want to run 10 miles a weak and lose weight'")
  const g = HP.goalFromText;
  const a = g("I want to get strong and get faster");
  t(a && a.goal === "everyday" && a.bodyGoal === "maintain" && a.lifts === 3 && a.cardio === "run" && a.keepMi === 15, "goal box: strong and faster is a strength plan with running kept");
  const b = g("I want to run 10 miles a weak and lose weight");
  t(b && b.goal === "everyday" && b.bodyGoal === "lose" && b.cardio === "run" && b.keepMi === 10, "goal box: 10 miles a weak (typo) and lose weight");
  const c = g("strength train while maintaining 25 mile weeks");
  t(c && c.goal === "everyday" && c.keepMi === 25 && c.lifts === 3, "goal box: 25 mile weeks with strength");
  const d = g("half marathon in the spring, lift 2 days a week");
  t(d && d.goal === "half" && d.lifts === 2 && !d.days, "goal box: a race with a lifting count (the count isn't read as training days)");
  const e = g("40k a week marathon training, 6 days a week");
  t(e && e.goal === "marathon" && e.weekly === 25 && e.days.length === 6 && e.longDay === 6, "goal box: km a week and days a week");
  t(g("build muscle and bulk").bodyGoal === "gain" && g("run 4 days a week").goal === "fitness", "goal box: gain and plain running");
  t(g("hello there") === null && g("") === null, "goal box: says when it can't tell");
  t(a.said.length >= 2 && a.said.every(x => typeof x === "string" && x.length < 120), "goal box: plain lines saying what it understood");
  const pl = HP.buildPlan({days: [0, 2, 4, 6], longDay: 6, ...b, said: undefined, heightIn: 70, weight: 190, goalWeight: 180, age: 30}, today);
  t(pl.weeks.length > 2, "goal box answers build a plan");
}
// impossible paces (Dec 2): a marathon typed "330" fills in as 3:30 = 210 s, which gave 1:08/mi easy runs
{
  const base = {goal: "marathon", raceDate: "2027-02-21", days: [1, 3, 5], longDay: 5, weekly: 30, longest: 15, prDist: "marathon", start: "2026-11-30"};
  const bad1 = HP.buildPlan({...base, goalSec: 210, prSec: 218}, "2026-12-02"), good = HP.buildPlan({...base, goalSec: 12600, prSec: 13080}, "2026-12-02");
  t(bad1.P.E[0] === good.P.E[0] && bad1.P.G === good.P.G && HP.fmtPace(good.P.E[0]) === "9:19", "a marathon time read as minutes:seconds is read as hours:minutes (easy 9:19/mi, not 1:08)");
  t(bad1.profile.goalSec === 12600 && bad1.profile.prSec === 13080, "the plan's profile carries the corrected times, so the next save keeps them");
  t(HP.cleanTimes(good.profile) === good.profile, "a profile with real times is left as it is");
  t(HP.raceTime(30, 26.219) === null && HP.raceTime(1500, 3.107) === 1500 && HP.raceTime(130, 13.109) === 7800, "race time check: too fast dropped, 25:00 5K kept, 2:10 half fixed");
  t(HP.buildPlan({...base, prDist: "none", prSec: null, easyPace: 45}, "2026-12-02").P.E[0] > 400, "an impossible typed easy pace falls back to a normal one");
  for (const g of ["5k", "10k", "half", "marathon"]) for (const sec of [5, 60, 210, 600]) {
    const P = HP.buildPlan({...base, goal: g, prDist: g, goalSec: sec, prSec: sec}, "2026-12-02").P;
    t(["E", "M", "H", "T", "I", "R", "G"].every(k => (Array.isArray(P[k]) ? P[k][0] : P[k]) >= 180), g + " typed as " + sec + " s never plans a pace under 3:00/mi");
  }
}
// Morning readiness push (Dec 3): personal, real reason, rotates daily, differs between members
{
  const r79 = {score: 79, level: 0, watch: ["resting HR below normal"]};
  const a = HP.morningPush({name: "Matthew", r: r79, sessions: "Strength · lower body", date: "2026-12-03", seed: "u1"});
  t(/Matthew/.test(a.title + a.body) && / · 79$/.test(a.title), "morning push uses the first name and the score");
  t(/^Resting HR below normal\./.test(a.body) && /Strength · lower body/.test(a.body), "morning push gives the real reason and today's session");
  const days = [0, 1, 2, 3, 4, 5, 6].map(d => HP.morningPush({name: "M", r: r79, sessions: "Easy run", date: HP.addDays("2026-12-03", d), seed: "u1"}).title);
  t(days.every((x, i) => i === 0 || x !== days[i - 1]), "never the same line two days running");
  const ppl = ["u1", "u2", "u3", "u4", "u5", "u6"].map(sd => HP.morningPush({r: r79, sessions: "Easy run", date: "2026-12-03", seed: sd}).v);
  t(new Set(ppl).size > 1, "members don't all get the same line the same day");
  t(HP.morningPush({r: {score: 90, level: 0}, sessions: "Tempo", hard: true, date: "2026-12-03", seed: "x"}).tier === "primed", "85+ is primed");
  t(HP.morningPush({r: {score: 60, level: 1}, sessions: "Tempo", date: "2026-12-03", seed: "x"}).tier === "easy", "go-easier tier");
  t(HP.morningPush({r: {score: 40, level: 2}, sessions: "Tempo", date: "2026-12-03", seed: "x"}).tier === "rest", "recovery tier");
  t(HP.morningPush({r: {score: 80, level: 0}, sessions: "Rest day", date: "2026-12-03", seed: "x"}).tier === "off", "plan rest day gets rest-day lines");
  const anon = HP.morningPush({r: {score: 88, level: 0}, sessions: "Tempo", hard: true, date: "2026-12-05", seed: "x"});
  t(!/\{|undefined|, ·|^, /.test(anon.title + anon.body), "no name: no leftover placeholders");
  const odd = HP.morningPush({name: "M", r: {score: 55, level: 1}, odd: {hours: 5.2, diff: -2.1, dir: "short"}, sessions: "Tempo", date: "2026-12-03", seed: "x"});
  t(/^You slept 5.2 h, 2.1 h under your usual\./.test(odd.body), "a short night is named with real numbers");
  // easy, lift, recovery and rest days never get push-hard wording; hard days still get their lines
  const PUSH = /go after|send it|push|attack|crush|hammer|empty the tank|go hard|make it count|stack another|dig deep|smash|beast/i;
  for (const [lbl, r, sessions, hard] of [["easy run, high readiness", {score: 92, level: 0}, "Easy run", false], ["lift, good readiness", {score: 80, level: 0}, "Strength · lower body", false], ["go easier", {score: 60, level: 1}, "Tempo", true], ["recovery", {score: 40, level: 2}, "Tempo", true], ["rest day", {score: 90, level: 0}, "Rest day", false]])
    for (let d = 0; d < 9; d++) for (const sd of ["a", "b", "c", "d"]) {
      const m = HP.morningPush({name: "Sam", r, sessions, hard, date: HP.addDays("2026-12-03", d), seed: sd});
      t(!PUSH.test(m.title + " " + m.body), lbl + " gets calm wording only: " + m.title + " / " + m.body);
    }
  const hardTiers = new Set(); for (let v = 0; v < 6; v++) hardTiers.add(HP.morningPush({r: {score: 90, level: 0}, sessions: "Tempo", hard: true, date: HP.addDays("2026-12-03", v), seed: "z"}).tier + HP.morningPush({r: {score: 90, level: 0}, sessions: "Tempo", hard: true, date: HP.addDays("2026-12-03", v), seed: "z"}).v);
  t(hardTiers.size === 3 && HP.MORNING.primed.some(l => /go after it/.test(l[1])), "hard days still get their push lines");
  t(HP.morningPush({r: {score: 80, level: 0}, sessions: "Easy run", hard: false, date: "2026-12-03", seed: "x"}).tier === "calm", "easy day with good readiness is calm");
  let maxB = 0; for (const tier of Object.keys(HP.MORNING)) for (const sd of ["a", "b", "c", "d", "e", "f"]) {
    const r = {score: tier === "primed" ? 90 : 75, level: {rest: 2, easy: 1}[tier] || 0, watch: ["HRV 14% below your normal", "resting HR below normal"]};
    const m = HP.morningPush({name: "Christopher", r, hard: true, sessions: tier === "off" ? "Rest day" : "Long run 10 mi", date: "2026-12-03", seed: sd}); maxB = Math.max(maxB, m.body.length);
  }
  t(HP.morningPush({r: {score: 45, level: 2, watch: ["resting HR below normal", "HRV 14% below your normal"]}, sessions: "Tempo", date: "2026-12-03", seed: "x"}).body.startsWith("HRV 14%"), "a recovery day names what's off, not a good sign");
  t(maxB <= 90, "morning push bodies stay short (longest " + maxB + ")");
}
// CSV export of a member's own workouts (Dec 3): a header, one row per workout oldest first, one row per strength exercise,
// miles and min/mi, exact seconds from laps, nothing from the sample runner, and no spreadsheet formulas or broken quoting.
{
  const parseCsv = txt => { const out = []; let row = [], cell = "", q = false; for (let i = 0; i < txt.length; i++){ const c = txt[i];
    if (q){ if (c === '"' && txt[i + 1] === '"'){ cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ","){ row.push(cell); cell = ""; } else if (c === "\r"){} else if (c === "\n"){ row.push(cell); out.push(row); row = []; cell = ""; } else cell += c; }
    if (cell || row.length){ row.push(cell); out.push(row); } return out; };
  const acts = [
    {id: "b", source: "strava", date: "2026-11-20", start_local: "2026-11-20T06:15:00", type: "run", name: "Tempo, \"hard\"", mi: 3.107, minutes: 24, laps: JSON.stringify([[5000, 1469]]), avg_hr: 168, max_hr: 181, elev_ft: 40, rpe: 8, descr: "Line one\nline two", gear_id: "g1", note: "=HYPERLINK(\"x\")"},
    {id: "a", source: "manual", date: "2026-11-18", type: "lift", name: "Leg day", minutes: 55, cal: 0, tag: "workout"},
    {id: "c", source: "garmin", date: "2026-11-21", type: "bike", sport: "Ride", name: "Spin", mi: 12, minutes: 40, venue: "treadmill", src_name: "Indoor Cycling"},
    {id: "s", source: "sample", date: "2026-11-19", type: "run", name: "Sample run", mi: 5, minutes: 45}
  ];
  const lifts = [{date: "2026-11-18", ex: "Back squat", weight: 225, sets: 4, reps: 5, hit: 1}, {date: "2026-11-18", ex: "+RDL", weight: null, sets: null, reps: 8, hit: 0}];
  const csv = HP.activityCsv(acts, lifts, [{id: "g1", name: "Pegasus 41"}]);
  t(csv.charCodeAt(0) === 0xFEFF && /\r\n$/.test(csv), "CSV export starts with a BOM and ends each line with CRLF");
  const rows = parseCsv(csv.slice(1)), H = rows[0], col = (r, k) => r[H.indexOf(k)];
  t(H.length === HP.CSV_COLS.length && H[0] === "Date" && H.includes("Distance (mi)") && H.includes("Pace (min/mi)"), "CSV export header is in miles");
  t(rows.length === 1 + 3 + 2 && rows.every(r => r.length === H.length), "CSV export: 3 workouts + 2 exercises, every row the same width (sample runner left out)");
  t(rows.slice(1, 4).map(r => col(r, "Name")).join("|") === "Leg day|Tempo, \"hard\"|Spin", "CSV export is oldest first, with commas and quotes kept intact");
  const run = rows[2];
  t(col(run, "Distance (mi)") === "3.11" && col(run, "Duration (h:mm:ss)") === "24:29" && col(run, "Pace (min/mi)") === "7:53", "a run exports miles, exact time from laps and pace per mile: " + [col(run, "Distance (mi)"), col(run, "Duration (h:mm:ss)"), col(run, "Pace (min/mi)")].join(" "));
  t(col(run, "Start time") === "06:15" && col(run, "Source") === "Strava" && col(run, "Shoes") === "Pegasus 41" && col(run, "Effort (1-10)") === "8" && col(run, "Description") === "Line one\nline two", "a run exports its start time, source, shoes, effort and description");
  t(col(run, "Private note").startsWith("'="), "a note that looks like a formula is defused with a leading quote");
  const lift = rows[1]; t(col(lift, "Type") === "Strength" && col(lift, "Distance (mi)") === "" && col(lift, "Calories") === "" && col(lift, "Duration (h:mm:ss)") === "55:00" && col(lift, "Tag") === "workout", "a lift exports its time and tag, with no zero distance or calories");
  const bike = rows[3]; t(col(bike, "Type") === "Ride" && col(bike, "Pace (min/mi)") === "" && col(bike, "Original name") === "Indoor Cycling" && col(bike, "Treadmill or outside") === "treadmill", "a ride has no running pace and keeps its original name");
  const ex = rows.slice(4); t(col(ex[0], "Type") === "Strength exercise" && col(ex[1], "Exercise") === "Back squat" && col(ex[1], "Weight (lb)") === "225" && col(ex[1], "Sets") === "4" && col(ex[1], "Reps") === "5" && col(ex[1], "Hit target") === "Yes", "strength exercises export weight, sets, reps and hit target");
  t(col(ex[0], "Exercise") === "'+RDL" && col(ex[0], "Weight (lb)") === "" && col(ex[0], "Hit target") === "No", "a missed exercise says No and an empty weight stays empty");
  t(parseCsv(HP.activityCsv([], [], []).slice(1)).length === 1, "an empty export is just the header");
}
// Paces that update from logged runs (Dec 2, Matthew: "Build it"): applyAuto / autoPaces
{
  const today = "2026-12-02";
  const prof = {goal: "half", raceDate: "2027-01-10", days: [1, 3, 5, 6], longDay: 6, weekly: 25, longest: 9, prDist: "10k", prSec: 3000, start: "2026-09-21", built: "2026-10-24", age: 30};
  const mk = (x = {}) => HP.buildPlan({...prof, ...x}, today), base = mk();
  const runsLike = (pl, {wk = .96, rpe = 6, easyDrift = 0, hr = 145, from = "2026-10-24", extra = {}} = {}) => {
    const out = []; let n = 0;
    for (const w of pl.weeks) for (const d of w.days){ if (d.date >= today || d.date < from) continue; d.sessions.forEach(s => {
      if (s.type === "workout" && !s.base && HP.PACE_KEYS.includes(s.k)){ const t = Math.round(pl.P[s.k] * wk), e = Math.round(pl.P.E[0]);
        const laps = [[1609.34, e], [1609.34, t], [1609.34, t], [1609.34, e]]; out.push({id: "w" + n++, date: d.date, type: "run", mi: 4, minutes: Math.round((2 * e + 2 * t) / 60), laps, rpe, source: "garmin", ...extra}); }
      else if (s.type === "easy" || s.type === "long"){ const k = HP.daysBetween(from, d.date) / 7, pc = (pl.P.E[0] + pl.P.E[1]) / 2 * (1 - easyDrift * k), mi = s.mi || 4;
        out.push({id: "e" + n++, date: d.date, type: "run", mi, minutes: Math.round(mi * pc / 60), avg_hr: hr, source: "garmin", ...extra}); }
    }); }
    return out;
  };
  const fast = runsLike(base), A = HP.applyAuto(mk(), fast, today);
  t(A.P.M < A.P0.M && A.P.E[0] < A.P0.E[0] && A.P.I < A.P0.I && A.pred.half < A.pred0.half, "workouts 4% under target at a comfortable effort make every pace faster");
  t(A.auto.changes.length >= 2 && A.auto.changes.every(c => c.to >= c.from * (1 - .015) - .01), "paces move at most 1.5% faster in a week (" + A.auto.changes.length + " weekly updates)");
  t(A.auto.changes.every(c => HP.dow(c.date) === 0 && c.date > prof.built), "training updates land on Mondays, after the day the plan was set up");
  t(/workouts came in faster/.test(A.auto.last.why), "the note says why: " + A.auto.last.why);
  t(A.P.M >= A.P0.M * (1 - .08), "never more than 8% faster without a race");
  const B = HP.applyAuto(A, fast, today);
  t(B.P.M === A.P.M && B.P0 === A.P0, "running it again with the same runs gives the same paces (no compounding)");
  const off = HP.applyAuto(mk({autoPace: false}), fast, today);
  t(off.P.M === off.P0.M && off.auto.on === false, "profile.autoPace false keeps the setup paces");
  const none = HP.applyAuto(mk(), [], today);
  t(none.P.M === none.P0.M && !none.auto.last, "no runs: paces stay as set up");
  const goalP = HP.applyAuto(mk({goalSec: 6300}), fast, today);
  t(goalP.P.G === goalP.P0.G, "a typed goal time keeps its goal pace");
  // slower and tired
  const slow = HP.applyAuto(mk(), runsLike(base, {wk: 1.05, rpe: 9}), today);
  t(slow.P.M > slow.P0.M && /slower than target/.test(slow.auto.last.why), "workouts 5% over target at 9/10 ease the paces");
  t(slow.auto.changes.every(c => c.to <= c.from * 1.02 + .01), "easing is at most 2% a week");
  // easy runs only, faster at the same heart rate
  const hrOnly = runsLike(base, {wk: 1, easyDrift: .01}).filter(a => a.id[0] === "e");
  const H = HP.applyAuto(mk(), hrOnly, today);
  t(H.P.M < H.P0.M && /same heart rate/.test(H.auto.last.why), "easy runs getting quicker at the same heart rate tighten paces");
  const H2 = HP.applyAuto(mk(), runsLike(base, {wk: 1, easyDrift: 0}).filter(a => a.id[0] === "e"), today);
  t(H2.P.M === H2.P0.M, "steady easy runs at the same heart rate change nothing");
  // bad data is ignored
  const tm = HP.applyAuto(mk(), runsLike(base, {extra: {venue: "treadmill"}}), today);
  t(tm.P.M === tm.P0.M, "treadmill runs are ignored");
  const hilly = HP.applyAuto(mk(), runsLike(base, {extra: {elev_ft: 900}}), today);
  t(hilly.P.M === hilly.P0.M, "hilly runs (over 50 ft per mile) are ignored");
  const glitch = HP.applyAuto(mk(), runsLike(base, {wk: .4}), today);
  t(glitch.P.M === glitch.P0.M, "reps at an impossible pace (GPS glitch) are ignored");
  const dup = fast.concat(fast.map(a => ({...a, id: "s" + a.id, source: "strava"})));
  t(HP.applyAuto(mk(), dup, today).P.M === A.P.M, "a run synced from both Garmin and Strava counts once");
  const before = HP.applyAuto(mk({built: "2026-11-30"}), fast, today);
  t(before.P.M === before.P0.M, "runs from before the plan was set up don't count");
  const walks = HP.applyAuto(mk(), hrOnly.map(a => ({...a, minutes: Math.round(a.mi * 19)})), today);
  t(walks.P.M === walks.P0.M, "walks and stop-start runs are ignored");
  // races and time trials
  const sat = "2026-11-28", race = (x) => ({id: "r1", date: sat, type: "run", mi: 3.12, minutes: 22, name: "Turkey Trot", tag: "race", source: "garmin", ...x});
  const R = HP.applyAuto(mk(), [race()], today), want = HP.riegel(22 * 60, 3.107, 26.219) / 26.219;
  t(Math.abs(R.P.M - want) < .5 && R.auto.last.date === "2026-11-29" && /5K in 22:00/.test(R.auto.last.why), "a 22:00 5K race resets fitness the next day, past the weekly cap (marathon pace " + HP.fmtPace(R.P.M) + ")");
  t(HP.applyAuto(mk(), [race({tag: null, name: "Morning run"})], today).P.M === base.P.M, "a fast run that isn't a race doesn't reset fitness");
  const slowRace = HP.applyAuto(mk(), [race({minutes: 26})], today);
  t(slowRace.P.M > base.P.M && slowRace.P.M <= base.P.M * 1.05 + .01, "a slower race eases paces by half the gap, at most 5%");
  t(HP.applyAuto(mk(), [race({minutes: 15})], today).P.M === base.P.M, "a race result more than 20% off is treated as bad data");
  t(HP.applyAuto(mk(), [{id: "x", date: "2026-11-29", type: "run", mi: 13.15, minutes: 105, name: "Half marathon race", source: "strava"}], today).P.M < base.P.M, "a half marathon named as a race counts (1:45 beats the 1:50 prediction)");
  // no watch: effort only
  const feel = runsLike(base).filter(a => a.id[0] === "w").map(a => ({...a, laps: null, avg_hr: null, rpe: 3}));
  const F = HP.applyAuto(mk(), feel, today);
  t(F.P.M < F.P0.M && /felt easier/.test(F.auto.last.why), "with no watch, workouts that felt easy (3/10) nudge paces faster");
  // feedback grades against the new paces, so the old per-workout nudge doesn't double up
  const sum = o => Object.values(o).reduce((x, v) => x + Math.abs(v), 0), fbk = HP.feedback(A, fast, today), fb0 = HP.feedback(mk(), fast, today);
  t(sum(fbk.offs) < sum(fb0.offs), "after the update, the per-workout nudges shrink instead of stacking on top (" + JSON.stringify(fbk.offs) + " vs " + JSON.stringify(fb0.offs) + " before)");
  // multisport plans keep working
  const tri = HP.buildPlan({goal: "tri_olympic", raceDate: "2027-04-11", days: [0, 1, 3, 5, 6], longDay: 6, hours: 6, weekly: 15, start: "2026-10-26", built: "2026-10-26"}, today);
  t(HP.applyAuto(tri, [], today).P.G === tri.P.T, "a triathlon plan with no runs keeps its paces");
}
{ // Pick your start day (Dec 3, Matthew: "Build it"): p.startOn empties every day before Day 1; no startOn builds exactly as before
  const today = "2026-12-03", base = {goal: "half", raceDate: "2027-04-18", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, built: today};
  const j1 = "2027-01-01", P = HP.buildPlan({...base, start: HP.mondayOf(j1), startOn: j1}, today), plain = HP.buildPlan({...base, start: HP.mondayOf(today)}, today);
  t(P.start === "2026-12-28" && HP.startOnOf(P.profile) === j1, "a Jan 1 start puts week 1 on Monday Dec 28");
  const pre = P.weeks[0].days.filter(d => d.date < j1), after = P.weeks.flatMap(w => w.days).filter(d => d.date >= j1);
  t(pre.length === 4 && pre.every(d => d.pre && !d.sessions.length), "Dec 28 to 31 are empty and marked as before the start");
  t(after.some(d => d.sessions.length) && !after.some(d => d.pre), "training starts on Jan 1");
  t(P.weeks[0].miles === HP.half(P.weeks[0].days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0)), "week 1's miles count only the days from Jan 1");
  t(!HP.dayOf(P, today) && HP.preStart(P, today) && HP.preStart(P, "2026-12-31") && !HP.preStart(P, j1), "before the start nothing is planned and preStart says so");
  t(!plain.weeks.flatMap(w => w.days).some(d => d.pre) && !HP.preStart(plain, today), "a plan with no start day has no empty days");
  const fri = "2026-12-04", T = HP.buildPlan({...base, start: HP.mondayOf(fri), startOn: fri}, today), d3 = HP.dayOf(T, today);
  t(d3 && d3.pre && !d3.sessions.length && T.start === plain.start, "a start tomorrow keeps this week and empties today");
  const fit = HP.buildPlan({goal: "everyday", bodyGoal: "lose", fitLevel: "some", cardio: "walk", days: [0, 2, 4, 5], longDay: 5, start: HP.mondayOf(j1), startOn: j1, built: today}, today);
  t(fit.weeks[0].days.filter(d => d.date < j1).every(d => d.pre && !d.sessions.length) && fit.weeks[0].days.some(d => d.date >= j1 && d.sessions.length), "everyday strength plans start on the chosen day too");
  t(!HP.startOnOf({startOn: "soon"}) && !HP.startOnOf(null), "a bad start date is ignored");
}
{ // grade-adjusted pace (Dec 5): hills make the flat-ground pace faster, and it stays out of the way when it can't be trusted
  const run = x => ({type: "run", mi: 6, minutes: 54, ...x});   // 9:00/mi
  const g = HP.gradePace(run({elev_ft: 800}));
  t(g && g.actual === 540 && g.pace < 540 && g.pace > 500 && g.ftPerMi === 133, "a hilly 9:00/mi run gets a faster flat-ground pace (" + (g && HP.fmtPace(g.pace)) + ")");
  const g2 = HP.gradePace(run({elev_ft: 1500}));
  t(g2 && g2.pace < g.pace, "more climb, bigger adjustment");
  t(HP.gradePace(run({elev_ft: 20})) === null && HP.gradePace(run({elev_ft: 0})) === null && HP.gradePace(run({})) === null, "flat runs or runs with no elevation show no grade-adjusted pace");
  t(HP.gradePace(run({elev_ft: 100})) === null, "a tiny change (under 3 s/mi) isn't shown");
  t(HP.gradePace(run({elev_ft: 800, venue: "treadmill"})) === null && HP.gradePace(run({elev_ft: 800, sport: "VirtualRun"})) === null && HP.gradePace(run({elev_ft: 800, name: "Indoor run"})) === null, "treadmill, virtual and indoor runs are left out");
  t(HP.gradePace({type: "bike", mi: 20, minutes: 60, elev_ft: 1500}) === null && HP.gradePace(run({elev_ft: 8000})) === null && HP.gradePace(run({mi: .2, elev_ft: 100})) === null && HP.gradePace(run({minutes: 0, elev_ft: 800})) === null, "rides, glitchy altimeters, tiny runs and missing time are left out");
  const laps = JSON.stringify([[4828, 1500, 150], [4828, 1500, 150]]);   // 6 mi in 50:00 by laps vs 54 min total
  const gl = HP.gradePace(run({elev_ft: 800, minutes: 50.5, laps}));
  t(gl && gl.actual === 500, "uses the same moving time as the Pace stat");
  t(HP.gradePace(null) === null && HP.gradePace(run({elev_ft: 800, mi: "x"})) === null, "bad input gives null, not NaN");
}
{ // Dec 8: a workout card's header pace and time agree with its own steps (Victoria's progression run said 7:48 over 9:19–10:09 and 8:03 steps)
  const P0 = {E: [559, 609], L: [559, 609], T: 468, I: 440, R: 400, M: 500, H: 480, G: 480};
  const prog = {type: "workout", mi: 6, k: "T", steps: [["Easy 4.5 mi", 4.5, "E"], ["Last 1.5 mi steady", 1.5, "T", 15]]};
  t(HP.fmtPace(HP.keyPace(P0, prog, {})) === "8:03", "progression run header shows the steady finish's 8:03, not threshold 7:48");
  t(Math.round(HP.workoutSecs(P0, prog, {}) / 60) === 56, "progression run time adds up its steps (56 min, not 51)");
  t(HP.sessionMinutes({P: P0}, prog) === 56, "plan-wide minutes use the same step math");
  t(HP.fmtPace(HP.keyPace(P0, prog, {T: -10})) === "7:53", "a pace adjustment moves the header with the step");
  const u50 = HP.buildPlan({goal: "50k", raceDate: "2027-04-18", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 10, age: 34}, today);
  t(Number.isFinite(u50.P.G) && u50.P.G > u50.P.M, "a 50K plan with no goal time has a real goal pace, slower than marathon pace (was NaN)");
  const stepPace = (P, st, offs) => P[st[2]] + ((offs || {})[st[2]] || 0) + (st[3] || 0);
  let n = 0, badPace = [], badTime = [];
  for (const goal of ["5k", "10k", "half", "marathon", "50k", "fitness"]) for (const weekly of [12, 25, 45]) {
    const pl2 = HP.buildPlan({goal, raceDate: "2027-04-18", days: [0, 1, 3, 5, 6], longDay: 6, weekly, longest: 10, age: 34}, today);
    const offs = {T: 6, I: -4};
    const ses = pl2.weeks.flatMap(w => w.days.flatMap(d => d.sessions)).concat(HP.alternatives ? pl2.weeks.slice(0, 6).flatMap(w => w.days.flatMap(d => d.sessions.filter(x => x.type === "workout").flatMap(x => (HP.alternatives(pl2, x) || []).map(a => a.s || a)))) : []);
    for (const s of ses.filter(x => x && x.type === "workout" && Array.isArray(x.steps))) {
      const paced = s.steps.filter(st => Array.isArray(st) && st[2] && st[2] !== "E" && st[2] !== "L" && pl2.P[st[2]] != null && !Array.isArray(pl2.P[st[2]]));
      if (!paced.length) continue; n++;
      const shown = paced.map(st => stepPace(pl2.P, st, offs)), key = HP.keyPace(pl2.P, s, offs);
      if (!shown.includes(key) || key !== Math.min(...shown)) badPace.push(s.title);
      const sum = s.steps.filter(st => Array.isArray(st) && +st[1] > 0).reduce((a, st) => a + +st[1] * (Array.isArray(pl2.P[st[2]]) ? (pl2.P[st[2]][0] + pl2.P[st[2]][1]) / 2 : st[2] && pl2.P[st[2]] != null ? stepPace(pl2.P, st, offs) : (pl2.P.E[0] + pl2.P.E[1]) / 2), 0);
      const ws = HP.workoutSecs(pl2.P, s, offs);
      if (!(ws >= sum - 1 && ws <= sum + Math.max(0, s.mi - s.steps.reduce((a, st) => a + (+st[1] || 0), 0)) * pl2.P.E[1] + 1)) badTime.push(s.title);
    }
  }
  t(n > 50 && !badPace.length, "every multi-part workout's header pace is one of its step paces, the fastest (" + n + " checked" + (badPace.length ? "; off: " + badPace.slice(0, 3).join(", ") : "") + ")");
  t(n > 50 && !badTime.length, "every workout's time adds up its steps" + (badTime.length ? " (off: " + badTime.slice(0, 3).join(", ") + ")" : ""));
  const { readFileSync } = await import("node:fs"), html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  t(/headPace\(s, offs(, P)?\)/.test(html) && /kp = headPace\(s, heatOffs\(s, TODAY, F\.offs(, P)?\)(, P)?\)/.test(html) && /HP\.workoutSecs\((plan\.)?P, s, offs\)/.test(html) && /function headPace[\s\S]{0,500}st\[3\]/.test(html), "the workout card and Today card take pace (extra s/mi included) and time from the steps");
  t(/mi \* plPace\(k, plus\)/.test(html) && /uPn\(st\.c != null/.test(html), "the phone voice coach shows and times each step at that step's own pace");
}
{ // every sport's small icon exists in the icon set (Dec 23: the Plan tab asked for "swim", the icon is "wave", so swim days had an empty space)
  const { readFileSync } = await import("node:fs"), html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const have = new Set([...html.match(/const IC = \{([\s\S]*?)\n\};/)[1].matchAll(/^\s*(\w+):\s*'/gm)].map(x => x[1]));
  for (const map of ["PV6_GL", "CHG_IC", "ACT_IC", "OB_GOAL_IC"]){
    const m = new RegExp("const " + map + " = \\{(.*?)\\};").exec(html), names = m ? [...m[1].matchAll(/\w+: \[?"(\w+)"/g)].map(x => x[1]) : [], miss = names.filter(n => !have.has(n));
    t(names.length > 4 && !miss.length, map + ": every sport has an icon that exists" + (miss.length ? " (missing: " + miss.join(", ") + ")" : "")); }
}
{ // Drills for your sport (Dec 7): tests/sport_drills.mjs runs here too, so the pull-request checks cover it
  const {spawnSync} = await import("node:child_process"), r = spawnSync(process.execPath, [fileURLToPath(new URL("./sport_drills.mjs", import.meta.url))], {encoding: "utf8"});
  t(r.status === 0, "sport drills: " + ((r.stdout || "").trim().split("\n").pop() || r.stderr)); if (r.status !== 0) console.log((r.stdout || "").split("\n").filter(l => /^FAIL/.test(l)).join("\n") + (r.stderr || ""));
}
// Dec 10: every kind of session reaches the watch (strength, walks and HYROX days were left off), except a multisport race day
for (const g of ["half", "hyrox", "bike", "swim", "tri_half"]){
  const gp = HP.buildPlan({goal: g, raceDate: "2027-03-07", days: [0, 1, 3, 4, 6], longDay: 6, hours: 6, lifts: 2, weekly: 25, longest: 10, weight: 170}, "2026-11-02"), miss = new Set();
  gp.weeks.flatMap(w => w.days).forEach(d => d.sessions.forEach(s => { if (s.type !== "race" && !HP.garminWorkout(gp, s, {}, false, d.date)) miss.add(s.type); }));
  t(!miss.size, g + ": every non-race session type has a watch workout" + (miss.size ? " (missing " + [...miss] + ")" : ""));
}
const lw = HP.garminWorkout(HP.buildPlan({goal: "half", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2}, "2026-11-02"), {type: "lift", title: "Lower body", steps: [["Back squat 4 × 5", null, null], ["Plank 3 × 45 s", null, null]], why: "x"}, {}, false, "2026-11-10");
t(lw && lw.sport === "STRENGTH_TRAINING" && lw.segments[0].steps.length === 2 && lw.segments[0].steps[0].repeatValue === 4 && lw.segments[0].steps[0].steps[0].description === "Back squat 4 × 5" && lw.segments[0].steps[0].steps[0].durationValue === 5, "a strength day goes to the watch set by set (Dec 21)");
bad += unitsBad + syntaxBad + zonesBad + moveBad + prBad + v3Bad + gapBad + emptyBad + kmBad + b9Bad + driftBad + auditBad + addFbBad + fuelBad + sizeBad + insteadBad + racePlanBad + vo2Bad + nextMealBad + weekRevBad + fiveBad + shapeBad + numBad + sameBad; console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
