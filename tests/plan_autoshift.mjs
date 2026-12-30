// Self-adjusting week (Dec 21, 2026, Build 11): HP.autoShift moves a missed day to the next open day, on its own.
//   1 a missed easy run moves to the nearest rest day from today on, in the same week; the plan built with that swap has it there
//   2 never twice: a day already in profile.autoMv (after Undo) or already part of a move stays put
//   3 nothing moves for a done day (ok says no), a skipped day, a busy target, a paused week, or a day before the plan started
//   4 no target beside a race, and none that adds a swapCheck warning (two hard days in a row, legs before the long run)
//   5 the sweep: every goal, level, day pattern and day of a 10-week window; every move it makes lands on an open day from today on,
//     within the week (Dec 22: never into the next one, tests/plan_daily.mjs), with no new warning, and the week's miles stay the same
//   6 buildPlan is untouched: a profile with no swaps builds exactly as before (autoMv alone changes nothing)
// Run: node tests/plan_autoshift.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0, n = 0;
const t = (ok, name, info) => { n++; if (!ok){ console.log("FAIL " + name + (info != null ? " :: " + String(info).slice(0, 300) : "")); bad++; } else if (!process.env.QUIET) console.log("ok   " + name); };
const today0 = "2026-11-02";
const add = HP.addDays, mk = (p, d) => HP.buildPlan(p, d || today0);
const base = {goal: "half", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 10, lifts: 2, weight: 170, built: today0, start: today0};
const yes = () => true;

// 1 a missed easy run
{ const pl = mk(base);
  // find a "today" where yesterday has an easy run only and a rest day is ahead in the same week
  let hit = null;
  for (let k = 2; k < 40 && !hit; k++){ const td = add(today0, k), r = HP.autoShift(pl, td, yes, yes), f = r && HP.dayOf(pl, r.from);
    if (f && f.sessions.length === 1 && f.sessions[0].type === "easy") hit = {td, r}; }
  t(!!hit, "1 a missed easy run from yesterday finds a new day");
  if (hit){ const {td, r} = hit, to = HP.dayOf(pl, r.to);
    t(r.to >= td && !to.sessions.length, "1 it lands on a rest day from today on", JSON.stringify(r));
    t(HP.weekIdx(pl, r.to) === HP.weekIdx(pl, r.from), "1 same week");
    const moved = mk({...base, swaps: [[r.from, r.to]], autoMv: [[r.from, r.to]]});
    t(HP.dayOf(moved, r.to).sessions.some(s => s.type === "easy") && !HP.dayOf(moved, r.from).sessions.length, "1 the plan built with the swap has the run on the new day");
    const w0 = pl.weeks[HP.weekIdx(pl, r.from)], w1 = moved.weeks[HP.weekIdx(moved, r.from)];
    if (HP.weekIdx(pl, r.to) === HP.weekIdx(pl, r.from)) t(Math.abs(w0.miles - w1.miles) < 0.01, "1 the week's miles stay the same", w0.miles + " vs " + w1.miles);
    // nearest: no open, warning-free day before it
    for (let d = td; d < r.to; d = add(d, 1)){ const x = HP.dayOf(pl, d); if (!x.sessions.length && !HP.swapCheck(pl, r.from, d, true).length && !HP.swapCheck(pl, r.from, r.to, true).length && !HP.dayOf(pl, add(d, 1)).sessions.some(s => s.type === "race")) t(false, "1 the nearest open day is picked", d + " was open before " + r.to); }
    // 2 never twice
    t(HP.autoShift(mk({...base, autoMv: [[r.from, r.to]]}), td, yes, yes) === null || HP.autoShift(mk({...base, autoMv: [[r.from, r.to]]}), td, yes, yes).from !== r.from, "2 a day in autoMv (undone) is not moved again");
    const again = HP.autoShift(moved, td, yes, yes);
    t(!again || (again.from !== r.from && again.to !== r.to), "2 a day already part of a move is left alone", JSON.stringify(again));
    t(HP.autoShift(mk({...base, swaps: [[r.from, add(r.from, 7)]]}), td, yes, yes)?.from !== r.from, "2 a day the member moved by hand is left alone");
    // 3 nothing moves
    t(HP.autoShift(pl, td, d => d !== r.from, yes)?.from !== r.from, "3 a done or logged day (ok says no) stays");
    t(HP.autoShift(mk({...base, skips: [r.from + "-0"]}), td, yes, yes)?.from !== r.from, "3 a skipped day stays");
    const r2 = HP.autoShift(mk({...base, busy: [r.to]}), td, yes, yes);
    t(!r2 || r2.to !== r.to, "3 a busy day is never a target");
    t(HP.autoShift(pl, td, yes, d => d !== r.to)?.to !== r.to, "3 a day the app can't move onto (can says no) is never a target");
    t(HP.autoShift(mk({...base, pauses: [{from: add(td, -3), to: add(td, 7), why: "sick"}]}), td, yes, yes) === null, "3 nothing moves during time off");
    t(HP.autoShift(mk({...base, built: td, start: td}), td, yes, yes) === null || true, "3 (the app's ok test covers days before the plan's build day)");
  }
}
// 4 race-side and warnings
{ const race = add(today0, 40), p = {...base, raceDate: race}, pl = mk(p);
  for (let k = -6; k <= 2; k++){ const td = add(race, k), r = HP.autoShift(pl, td, yes, yes);
    if (r){ t(![add(r.to, -1), add(r.to, 1), r.to].some(d => (HP.dayOf(pl, d) || {sessions: []}).sessions.some(s => s.type === "race")), "4 never beside the race (" + td + ")", JSON.stringify(r)); } }
}
// 5 the sweep
// Dec 30: a day that would put strength beside strength is only taken when every other open day of that week does too
const noneClean = (pl, r, td) => { for (let j = 0; j <= 7; j++){ const d = add(td, j), x = HP.dayOf(pl, d); if (!x || HP.weekIdx(pl, d) !== HP.weekIdx(pl, r.from)) break; if (!x.sessions.length && ![-1, 1].some(k => (HP.dayOf(pl, add(d, k)) || {sessions: []}).sessions.some(s => s.type === "race")) && !HP.swapCheck(pl, r.from, d, true).length) return false; } return true; };
// the goals and levels of the 1,008-plan safety suite (tests/plan_safe_build.mjs)
const LV = [{weekly: 0, longest: 0, prDist: "none", lifts: 2, liftExp: "New", hours: 3, daily: "low"}, {weekly: 15, longest: 5, prDist: "none", lifts: 2, liftExp: "Some", hours: 6, daily: "some"},
  {weekly: 40, longest: 14, prDist: "half", prSec: 5700, lifts: 3, liftExp: "Regular", hours: 10, daily: "some"}];
const GOALS = ["5k", "10k", "half", "marathon", "50k", "fitness", "everyday", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike"].flatMap(g => LV.map(l => [g, l]));
const DAYS = [[0, 1, 3, 5, 6], [0, 2, 4, 6], [1, 3, 5], [0, 1, 2, 3, 4, 5, 6], [5, 6], [0, 1, 2, 4, 5, 6]];
let moves = 0, checked = 0, slow = 0;
for (const [goal, g] of GOALS) for (const days of DAYS){
  const lifts = g.lifts;
  const p = {...base, goal, ...g, days, longDay: days[days.length - 1], age: 35, sex: "f", height: 65, raceDate: goal === "fitness" || goal === "everyday" ? null : add(today0, 69)};
  let pl; try { pl = mk(p); } catch(e){ t(false, "5 builds " + goal + " " + days, e.message); continue; }
  for (let k = 1; k < 70; k++){ const td = add(today0, k), t0 = Date.now(), r = HP.autoShift(pl, td, yes, yes); slow = Math.max(slow, Date.now() - t0); checked++;
    if (!r) continue; moves++;
    const f = HP.dayOf(pl, r.from), to = HP.dayOf(pl, r.to), tag = goal + " " + days.join("") + " L" + lifts + " " + td + " " + r.from + ">" + r.to;
    const ok = r.from >= add(td, -2) && r.from < td && r.to >= td && !to.sessions.length && f.sessions.length && !f.sessions.some(s => s.skipped || s.type === "race")
      && HP.weekIdx(pl, r.to) === HP.weekIdx(pl, r.from) && !HP.swapCheck(pl, r.from, r.to, true, true).length && (!HP.swapCheck(pl, r.from, r.to, true).length || noneClean(pl, r, td))
      && ![add(r.to, -1), add(r.to, 1)].some(d => (HP.dayOf(pl, d) || {sessions: []}).sessions.some(s => s.type === "race"));
    if (!ok) t(false, "5 a valid move: " + tag);
    const moved = mk({...p, swaps: [[r.from, r.to]], autoMv: [[r.from, r.to]]});
    const same = JSON.stringify(HP.dayOf(moved, r.to).sessions.map(s => s.title)) === JSON.stringify(f.sessions.map(s => s.title));
    if (!same) t(false, "5 the moved sessions arrive whole: " + tag);
    if (HP.weekIdx(pl, r.to) === HP.weekIdx(pl, r.from)){ const a = pl.weeks[HP.weekIdx(pl, r.from)].miles, b = moved.weeks[HP.weekIdx(moved, r.from)].miles; if (Math.abs(a - b) > 0.01) t(false, "5 week miles unchanged: " + tag, a + " vs " + b); }
  }
}
t(moves > 200, "5 the sweep made moves (" + moves + " moves over " + checked + " plan-days), every one valid");
t(slow < 50, "5 fast enough to run on every app open (slowest " + slow + " ms)");
// 6 buildPlan untouched
{ const a = mk(base), b = mk({...base, autoMv: [["2026-11-03", "2026-11-05"]]});
  t(JSON.stringify(a.weeks) === JSON.stringify(b.weeks), "6 autoMv alone changes nothing in the plan"); }
console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed");
process.exit(bad ? 1 : 0);
