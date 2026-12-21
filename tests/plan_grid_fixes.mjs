// Plan grid fixes (Dec 21, 2026, Build 11; launch/plan-grid-dec21.md). New plans (p.pv 4) get these; a plan built before (pv 3)
// builds exactly as it did, so no member's weeks change on their own.
//   2 elite weekly mileage on 5K / 10K / half / run fitter: the plan reaches the setting (easy runs up to 10-12 mi plus second
//     runs), never plans below what they run now, keeps the long run the longest run, and says so in plain words when it can't
//   3 added races: the day after is easy (no long run or workout), no hard workout two days before, the race's miles count
//   4 one full rest day stays when run days plus lifting days would fill the week
//   5 multisport: no heavy leg lift the day before a tempo, race-effort, long run or race
//   6 a low weekly setting for a half, marathon or 50K says the long run stays short, in plain words
//   + pv 3 plans: identical to the engine before this change for these profiles (gate)
// Run: node tests/plan_grid_fixes.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0, n = 0;
const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 300))); if (!ok) bad++; };
const mon = "2026-12-21", add = HP.addDays;
const prof = o => ({name: "T", age: 32, sex: "m", weight: 165, height: 70, liftExp: "Regular", prDist: "marathon", prSec: 9000, start: mon, built: mon, pv: 4, ...o});
const runMi = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (!s.skipped && s.type !== "race" ? s.mi || 0 : 0), 0), 0);
const longs = w => w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0));
const ALL7 = [0, 1, 2, 3, 4, 5, 6];

// 2 elite mileage
for (const [goal, cur, peak] of [["5k", 90, 100], ["5k", 70, 90], ["10k", 70, 90], ["half", 90, 110], ["fitness", 70, 90]]){
  const p = prof({goal, weekly: cur, longest: 20, peak, days: ALL7, longDay: 6, lifts: 2, raceDate: goal === "fitness" ? null : add(mon, 16 * 7 - 2)});
  const pl = HP.buildPlan(p, mon), ws = pl.weeks.filter(w => !/Taper|Race week/.test(w.phase)), mx = Math.max(...ws.map(runMi)), tag = goal + " " + cur + " asking " + peak;
  t(mx >= peak * .95 || !!pl.v3.note, "2 " + tag + ": reaches " + peak + " (" + mx + ") or says why", pl.v3.note);
  t(Math.min(...ws.filter(w => !/lighter/.test(w.phase)).map(runMi)) >= cur - 3, "2 " + tag + ": never plans well below what they run now");
  const easyMax = Math.max(...ws.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type === "easy").map(s => s.mi || 0))));
  t(ws.every(w => !longs(w).length || Math.max(...w.days.flatMap(d => d.sessions.filter(s => s.type === "easy").map(s => s.mi || 0)), 0) <= Math.max(...longs(w))), "2 " + tag + ": the long run stays the longest run (easy max " + easyMax + ")");
  t(ws.every(w => w.days.every(d => d.sessions.filter(s => s.dbl).length <= 1 && d.sessions.filter(s => s.type === "easy" && !s.dbl).length <= 1)), "2 " + tag + ": at most one second run a day");
}
{ const p = prof({goal: "5k", weekly: 30, peak: 80, days: [0, 1, 3, 4, 6], longDay: 6, lifts: 0, raceDate: add(mon, 20 * 7 - 2)}), pl = HP.buildPlan(p, mon);
  t(/fits in 5 run days\. Add a run day/.test(pl.v3.note || ""), "2 five run days that can't hold 80 mi: the note says to add a run day", pl.v3.note);
  t(pl.v3.extra === pl.v3.note, "2 the app reads the same words (v3.extra)"); }
{ const p = prof({goal: "5k", weekly: 90, peak: 100, days: ALL7, longDay: 6, raceDate: add(mon, 16 * 7 - 2), pv: 3}), pl = HP.buildPlan(p, mon);
  t(!pl.weeks.some(w => w.days.some(d => d.sessions.some(s => s.dbl))), "2 a pv 3 plan has no second runs (unchanged)"); }

// 3 added races
for (const [goal, lv, evDow, name] of [["marathon", {weekly: 45, longest: 15, days: [0, 1, 2, 3, 4, 6], longDay: 6}, 5, "10K"], ["half", {weekly: 25, longest: 8, days: [0, 1, 3, 4, 6], longDay: 6}, 5, "10K"], ["marathon", {weekly: 45, longest: 15, days: [0, 1, 2, 3, 4, 6], longDay: 6}, 5, "Half marathon"]]){
  const ev = add(mon, 6 * 7 + evDow), p = prof({goal, ...lv, lifts: 2, raceDate: add(mon, 18 * 7 - 2), events: [{date: ev, name}]}), pl = HP.buildPlan(p, mon);
  const day = d => HP.dayOf(pl, d), after = day(add(ev, 1)).sessions, before2 = day(add(ev, -2)).sessions, race = day(ev).sessions[0], tag = goal + " + " + name;
  t(!after.some(s => s.type === "long" || (s.type === "workout" && !s.base) || (s.mi || 0) > 6), "3 " + tag + ": the day after is easy", after.map(s => s.title).join(" + "));
  t(!before2.some(s => s.type === "workout" && !s.base), "3 " + tag + ": no hard workout two days before", before2.map(s => s.title).join(" + "));
  t(race.mi === HP.eventMi(name) && race.mi > 0, "3 " + tag + ": the race counts " + race.mi + " mi");
  const w = pl.weeks[HP.weekIdx(pl, ev)]; t(Math.abs(w.miles - w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.skipped ? 0 : s.mi || 0), 0), 0)) < .6, "3 " + tag + ": the week's miles include it (" + w.miles + ")");
}
t(HP.eventMi("Turkey Trot 5k") === 3.1 && HP.eventMi("Half Marathon") === 13.1 && HP.eventMi("NYC Marathon") === 26.2 && HP.eventMi("Local 10K") === 6.2 && HP.eventMi("Fun run") === 0, "3 race miles read from the name");

// 4 rest day
for (const [goal, lv, lifts] of [["marathon", {weekly: 40, longest: 12, days: [0, 1, 3, 4, 6], longDay: 6}, 4], ["fitness", {weekly: 25, longest: 8, days: [0, 1, 3, 4, 6], longDay: 6}, 3], ["fitness", {weekly: 25, longest: 8, days: [0, 1, 3, 4, 6], longDay: 6}, 2], ["half", {weekly: 30, longest: 9, days: [0, 2, 3, 4, 6], longDay: 6}, 3]]){
  const p = prof({goal, ...lv, lifts, raceDate: goal === "fitness" ? null : add(mon, 16 * 7 - 2)}), pl = HP.buildPlan(p, mon);
  const noRest = pl.weeks.filter(w => w.days.every(d => d.sessions.some(s => !s.skipped)));
  t(!noRest.length, "4 " + goal + " " + lv.days.length + " run days + " + lifts + " lifts: every week keeps a rest day", noRest.map(w => w.n).join());
  const nL = pl.weeks[2].days.reduce((a, d) => a + d.sessions.filter(s => s.type === "lift").length, 0);
  t(nL === lifts, "4 " + goal + ": still " + lifts + " lifts a week (" + nL + ")");
}

// 5 multisport legs
for (const goal of ["tri_sprint", "tri_olympic", "tri_half", "tri_full", "hyrox"]) for (const lv of [{hours: 6, days: [0, 1, 3, 5, 6], longDay: 6}, {hours: 10, days: [0, 1, 2, 3, 4, 6], longDay: 6}]){
  const p = prof({goal, ...lv, weekly: 20, lifts: 2, swimLevel: "ok", raceDate: add(mon, 16 * 7 - 2)}), pl = HP.buildPlan(p, mon), all = pl.weeks.flatMap(w => w.days);
  const legs = s => s.type === "lift" && !/light/i.test(s.title) && !/full body [AB]\b/.test(s.title) && /lower|full body|legs/i.test(s.title);
  const hard = s => s.type === "long" || s.type === "race" || (s.type === "workout" && !s.base);
  const hits = all.filter((d, i) => d.sessions.some(legs) && all[i + 1] && all[i + 1].sessions.some(hard));
  t(!hits.length, "5 " + goal + " " + lv.days.length + " days: no heavy leg lift the day before a hard run", hits.slice(0, 2).map(d => d.date).join());
  const cnt = q => q.weeks.map(w => w.days.reduce((a, d) => a + d.sessions.filter(s => s.type === "lift").length, 0)).join(), old = HP.buildPlan({...p, pv: 3}, mon);
  t(cnt(pl) === cnt(old), "5 " + goal + ": every week keeps as many lifts as before (moved, not dropped)", cnt(pl) + " vs " + cnt(old));
}

// 6 low setting
for (const [goal, peak, want] of [["marathon", 20, 30], ["50k", 25, 35], ["half", 15, 20]]){
  const p = prof({goal, weekly: 10, longest: 4, peak, days: [1, 3, 5, 6], longDay: 6, lifts: 0, raceDate: add(mon, 20 * 7 - 2)}), pl = HP.buildPlan(p, mon);
  t(new RegExp("about " + want + " mi a week").test(pl.v3.note || ""), "6 " + goal + " at " + peak + " mi a week: the note says the long run stays short", pl.v3.note);
}
{ const p = prof({goal: "marathon", weekly: 40, longest: 14, peak: 50, days: [0, 1, 3, 4, 6], longDay: 6, raceDate: add(mon, 20 * 7 - 2)}), pl = HP.buildPlan(p, mon);
  t(!pl.v3.note, "6 a marathon at 50 mi a week has no note"); }
// 7 an added race on the week's only rest day (Dec 21 plan check: marathon + 5K + 10K left 2 weeks with no rest day)
{ const L = {weekly: 45, longest: 15, days: [0, 1, 2, 3, 4, 5], longDay: 6, lifts: 2, liftExp: "Regular", hours: 10, fitLevel: "regular", prDist: "half", prSec: 5400};
  for (const wk of [16, 24]) for (const pvv of [4, 3]){
    const ev = [{date: add(mon, 3 * 7 + 6), name: "5K"}, {date: add(mon, 9 * 7 + 6), name: "10K"}, {date: add(mon, 6 * 7 + 5), name: "Half marathon"}];
    const p = prof({goal: "marathon", ...L, raceDate: add(mon, wk * 7 - 2), events: ev, pv: pvv}), pl = HP.buildPlan(p, mon);
    const noRest = pl.weeks.filter(w => w.days.every(d => d.event || d.sessions.some(s => !s.skipped)));
    const races = ev.filter(e => pl.weeks.some(w => w.days.some(d => d.date === e.date && d.event)));
    if (pvv === 4){ t(!noRest.length, "7 marathon " + wk + " wk with races added on rest days: every week keeps a rest day", noRest.map(w => w.n).join());
      t(races.length === ev.length, "7 every added race stays in the plan"); }
    else t(noRest.length > 0, "7 a pv 3 plan is unchanged (still no rest day in a race week)"); }
}
console.log(bad ? bad + " of " + n + " checks FAILED" : "all " + n + " checks passed");
process.exit(bad ? 1 : 0);
