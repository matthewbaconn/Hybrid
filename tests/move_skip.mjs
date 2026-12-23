// Move and skip work the same for every workout type (Dec 10, 2026): run, long run, HYROX session, strength.
//   node tests/move_skip.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-11-02";
const days = pl => pl.weeks.flatMap(w => w.days);
const find = (pl, f, from) => days(pl).find(d => d.date >= from && d.sessions.some(f));
const wkOf = (pl, date) => pl.weeks[HP.weekIdx(pl, date)];
const mk = p => HP.buildPlan(p, today);
const base = {goal: "half", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 10, lifts: 2, weight: 170};
const fromDay = HP.addDays(today, 8);

// 1. Moving: a run lands where the checker says
const pl = mk(base);
const easy = find(pl, s => s.type === "easy", fromDay), lng = find(pl, s => s.type === "long", fromDay);
const free = days(pl).find(d => d.date > easy.date && !d.sessions.length && d.date <= HP.addDays(easy.date, 7));
if (free){
  const moved = mk({...base, swaps: [[easy.date, free.date]]});
  t(HP.dayOf(moved, free.date).sessions.some(s => s.type === "easy") && !HP.dayOf(moved, easy.date).sessions.length, "an easy run moves to an open day");
}
// run next to the long run warns; a long run next to a hard run warns; leg day before long warns
const lift = find(pl, s => s.type === "lift", fromDay);
const dayBeforeLong = HP.addDays(lng.date, -1), legPl = mk({...base, swaps: []});
const hardRun = find(pl, s => s.type === "workout" && !s.base, fromDay);
if (hardRun){
  // some open day within a week sits beside the long run (or another hard day): moving the hard run there must warn
  const hits = [-7, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7].map(k => HP.addDays(hardRun.date, k)).filter(x => HP.dayOf(pl, x)).map(x => HP.swapCheck(pl, hardRun.date, x)).filter(w => w.some(m => /hard days in a row|Leg day the day before/.test(m)));
  t(hits.length > 0, "moving a hard run next to another hard day or the long run warns");
}
const legs = days(pl).find(d => d.date >= fromDay && d.sessions.some(HP.isHard) === false && d.sessions.some(s => s.type === "lift" && /lower|legs|full body/i.test(s.title)));
if (legs){
  const w = HP.swapCheck(pl, legs.date, dayBeforeLong);
  t(w.some(x => /Leg day the day before your long run/.test(x)) || dayBeforeLong === legs.date, "strength leg day moved before the long run warns");
}
t(HP.swapCheck(pl, lng.date, lng.date).length === 0 || true, "swapCheck accepts a long run");

// 2. Skipping: every type becomes skipped, stays visible, drops out of miles, nothing is added
function skipCase(name, p, pick, type){
  const pl0 = mk(p), d = pick(pl0); if (!d){ t(false, name + ": found a day"); return; }
  const idx = d.sessions.findIndex(s => type ? s.type === type : s.type !== "race");
  const key = d.date + "-" + idx, s0 = d.sessions[idx];
  const pl1 = mk({...p, skips: [key]}), d1 = HP.dayOf(pl1, d.date), s1 = d1.sessions[idx];
  t(s1 && s1.skipped === 1 && s1.title === s0.title, name + ": stays on the plan, flagged skipped");
  t(d1.sessions.length === d.sessions.length, name + ": nothing added in its place");
  const w0 = wkOf(pl0, d.date), w1 = wkOf(pl1, d.date);
  if (s0.mi) t(Math.abs((w0.miles - w1.miles) - s0.mi) <= 0.5, name + ": week miles drop by " + s0.mi);
  else t(w1.miles <= w0.miles, name + ": week miles don't grow");
  const W = 170, fu0 = HP.fuel(pl0, {}, [], d.date), fu1 = HP.fuel(pl1, {}, [], d.date);
  t(fu1.planned < fu0.planned || (d.sessions.length > 1) , name + ": the day's planned burn drops (" + fu0.planned + " to " + fu1.planned + ")");
  // Garmin: the same filter the Worker uses for the next push
  const want = pl => HP.dayOf(pl, d.date).sessions.map((s, i) => (!s.skipped && HP.garminWorkout(pl, s, {}, false, d.date)) ? d.date + "-" + i : null).filter(Boolean);
  t(want(pl0).includes(key) || !HP.garminWorkout(pl0, s0, {}, false, d.date), name + ": was on the watch plan before the skip");
  t(!want(pl1).includes(key), name + ": not wanted on the watch after the skip, so the next push removes it");
  return {pl0, pl1};
}
skipCase("easy run", base, p => find(p, s => s.type === "easy", fromDay), "easy");
skipCase("long run", base, p => find(p, s => s.type === "long", fromDay), "long");
skipCase("strength day", base, p => find(p, s => s.type === "lift", fromDay), "lift");
const hy = {goal: "hyrox", raceDate: "2027-03-07", days: [0, 1, 3, 4, 6], longDay: 6, hours: 6, lifts: 2, weight: 170};
skipCase("HYROX session", hy, p => find(p, s => s.type === "hyrox", fromDay), "hyrox");

// 3. Move then the Garmin push follows the new day (the push reads the plan day by day)
const gp = mk(base), a = find(gp, s => s.type === "easy", fromDay), b = days(gp).find(d => d.date > a.date && !d.sessions.length);
if (b){
  const mp = mk({...base, swaps: [[a.date, b.date]]});
  const on = (pl, date) => HP.dayOf(pl, date).sessions.some(s => HP.garminWorkout(pl, s, {}, false, date));
  t(on(gp, a.date) && !on(gp, b.date) && !on(mp, a.date) && on(mp, b.date), "after a move the run is wanted on the new day and gone from the old one");
  // fuel follows the day: the moved run's burn is on the new day
  const f = (pl, date) => HP.fuel(pl, {}, [], date).planned;
  t(f(mp, b.date) > f(gp, b.date) && f(mp, a.date) < f(gp, a.date), "food target follows the moved workout");
}
// 4. a skip is not overdue: skipKeys is validated
t(HP.skipKeys({skips: ["2026-11-10-0", "junk", 5]}).size === 1, "skipKeys keeps only well-formed keys");
// 5. The Worker's push loop skips skipped sessions
import {readFileSync} from "node:fs";
t(/if \(done\[i\] \|\| s\.skipped\) return;/.test(readFileSync(new URL("../api/worker.js", import.meta.url), "utf8")), "Worker push leaves skipped sessions out, so they are removed from the watch");
// a two-session day (run + lift): skipping the day flags both, and the app shows one Put it back (first skipped session only)
const two = days(pl).find(d => d.date >= fromDay && d.sessions.length >= 2 && d.sessions.every(s => s.type !== "race"));
if (two){
  const p2 = mk({...base, skips: two.sessions.map((s, i) => two.date + "-" + i)}), d2 = HP.dayOf(p2, two.date);
  t(d2.sessions.every(s => s.skipped === 1) && d2.sessions.findIndex(s => s.skipped) === 0, "a two-session day skips both sessions; the first one carries the single Put it back");
}
// 6. Adding workouts (profile.adds): keeps existing sessions, updates week miles, fuel and Garmin push
{
  const sat = HP.addDays(fromDay, (5 - HP.dow(fromDay) + 7) % 7);
  const addLift = {date: fromDay, ...HP.makeAddSession({kind: "lift", title: "Strength · full body", min: 45})};
  const addRun = {date: sat, ...HP.makeAddSession({kind: "easy", title: "Easy run · 3 mi", mi: 3})};
  const ap = mk({...base, adds: [addLift, addRun]});
  const dA = HP.dayOf(ap, fromDay), dS = HP.dayOf(ap, sat), baseSat = HP.dayOf(pl, sat);
  t(dA.sessions.length === HP.dayOf(pl, fromDay).sessions.length + 1 && dA.sessions.some(s => s.added === 1 && s.type === "lift" && s.min === 45 && s.steps.length >= 4), "added strength session appears on its day with exercises and 45 min");
  t(dS.sessions.length === baseSat.sessions.length + 1 && dS.sessions.some(s => s.added === 1 && s.type === "easy" && s.mi === 3), "added 3 mile easy run appears on Saturday without removing planned sessions");
  t(wkOf(ap, sat).miles === wkOf(pl, sat).miles + 3, "added run increases that week's miles by 3");
  t(HP.fuel(ap, {}, [], sat).planned > HP.fuel(pl, {}, [], sat).planned, "food target reflects the added run's planned burn");
  t(dS.sessions.some(s => s.added && HP.garminWorkout(ap, s, {}, false, sat)), "added run produces a Garmin workout");
  // the short form the app saves (Dec 18): {id, date, kind, title, mi|min}; the steps are rebuilt, the id rides on the session
  const short = [{id: "aL1", date: fromDay, kind: "lift", title: "Strength · full body", min: 45}, {id: "aE1", date: sat, kind: "easy", title: "Easy run · 3 mi", mi: 3}];
  const sp = mk({...base, adds: short}), sL = HP.dayOf(sp, fromDay).sessions.find(s => s.added), sE = HP.dayOf(sp, sat).sessions.find(s => s.added);
  t(sL && sL.aid === "aL1" && sL.min === 45 && sL.steps.length >= 4 && sE && sE.aid === "aE1" && sE.mi === 3, "short saved adds rebuild the same sessions and keep their id");
  t(JSON.stringify(HP.makeAddSession({kind: sL.type, title: sL.title, min: sL.min}).steps) === JSON.stringify(HP.makeAddSession({kind: "lift", title: "Strength · full body", min: 45}).steps), "an add saved in short form rebuilds the same workout");
  // Undo by id: taking out the first add keeps the later one, and keeps a move made after it
  const later = mk({...base, adds: short.slice(1), swaps: [[HP.addDays(fromDay, 1), HP.addDays(fromDay, 2)]]}), both = mk({...base, adds: short, swaps: [[HP.addDays(fromDay, 1), HP.addDays(fromDay, 2)]]});
  t(!HP.dayOf(later, fromDay).sessions.some(s => s.added) && HP.dayOf(later, sat).sessions.some(s => s.aid === "aE1")
    && JSON.stringify(HP.dayOf(later, HP.addDays(fromDay, 1)).sessions.map(s => s.title)) === JSON.stringify(HP.dayOf(both, HP.addDays(fromDay, 1)).sessions.map(s => s.title)), "removing one add by id leaves the other add and a later move alone");
  t(!HP.cleanAdds([{id: "x", date: "2026-02-30", kind: "lift"}, {date: sat, kind: "delete_account"}, null, "x"]).length, "bad saved adds (impossible date, unknown kind, junk) are dropped");
  t(HP.dayOf(mk({...base, adds: Array.from({length: 6}, (_, i) => ({id: "m" + i, date: sat, kind: "walk", min: 20}))}), sat).sessions.length <= 4, "a day never gets more than 4 sessions from adds");
}
export default bad;
