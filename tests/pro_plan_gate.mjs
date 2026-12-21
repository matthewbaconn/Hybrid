// The Pro switch for plan features (Dec 21, 2026): strength that progresses and HYROX race rehearsals.
//   1 no status set (charging off, Pro, Founding, gift, comp): every plan is what it was
//   2 Free: the same sets and reps all block, no rehearsals, runs and rides untouched, equipment and session length still kept
//   3 plans that never change: any plan built before charging starts (PRO_FROM), and the weeks up to the day Pro ended
//   4 freeSince reads the entitlement, never the saved profile
// Run: node tests/pro_plan_gate.mjs
import "../plan.js";
import {readFileSync} from "node:fs";
const HP = globalThis.HP; let bad = 0, n = 0;
const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 300))); if (!ok) bad++; };
const mon = "2027-01-04", add = HP.addDays;
const prof = o => ({name: "T", age: 34, sex: "f", weight: 150, height: 66, weekly: 20, longest: 7, days: [0, 1, 2, 4, 5, 6], longDay: 5, lifts: 2, liftExp: "Some",
  hours: 8, fitLevel: "some", swimLevel: "ok", longRide: 25, start: mon, built: mon, pv: 4, raceDate: add(mon, 16 * 7 - 2), ...o});
const build = (p, free, today = mon) => { try { HP.setFree(free); return HP.buildPlan(p, today); } finally { HP.setFree(null); } };
const J = x => JSON.stringify(x), NEVER = "0000-01-01";
const GOALS = [["half"], ["marathon"], ["5k"], ["tri_sprint"], ["tri_half"], ["tri_full"], ["hyrox"], ["bike", {bikeEvent: "62"}], ["swim", {swimEvent: "1500"}], ["everyday", {raceDate: null, cardio: "mix", bodyGoal: "maintain"}]];
const STR = /^(Strength|HYROX strength|Dryland strength)\b/, lifts = w => w.days.flatMap(d => d.sessions).filter(s => s.type === "lift");
const sims = pl => pl.weeks.filter(w => w.days.some(d => d.sessions.some(s => /race simulation/.test(s.title))));

for (const [g, x] of GOALS) for (const lvl of ["New", "Some", "Lots"]){
  const p = prof({goal: g, liftExp: lvl, ...(x || {})}), pro = build(p, null), free = build(p, NEVER), tag = g + " · " + lvl;
  const byT = {}; free.weeks.forEach(w => !/lighter|Taper|Race week/.test(w.phase) && lifts(w).filter(s => STR.test(s.title) && !/light/.test(s.title)).forEach(s => (byT[s.title] = byT[s.title] || new Set()).add(J(s.steps.map(z => z[0]).sort()))));
  t(J(pro) !== J(free), "2 " + tag + ": Free and Pro differ");
  t(Object.values(byT).every(v => v.size === 1), "2 " + tag + ": Free lifts keep the same sets and reps", J(Object.entries(byT).map(([k, v]) => [k, [...v]]).filter(v => v[1].length > 1)));
  t(!sims(free).length && (g !== "hyrox" || sims(pro).length > 0), "2 " + tag + ": rehearsals only on Pro");
  if (g !== "hyrox"){ const rest = pl => J(pl.weeks.map(w => w.days.map(d => d.sessions.filter(s => s.type !== "lift").map(s => [s.type, s.title, s.mi, s.min])))); t(rest(pro) === rest(free), "2 " + tag + ": every other session is the same"); }
  else t(free.weeks.every((w, i) => Math.abs(w.days.length - pro.weeks[i].days.length) === 0 && w.days.some(d => d.sessions.length)), "2 " + tag + ": no empty week where a rehearsal was");
  t(!free.weeks.some(w => lifts(w).some(s => /block:|Lighter week:/.test(s.why || ""))), "2 " + tag + ": no block wording on Free lifts");
  if (lvl === "New") t(!free.weeks.some(w => lifts(w).some(s => STR.test(s.title) && s.steps.some(z => /^[A-Z][a-z -]+(squat|deadlift|press|row) (\d+)/i.test(z[0]) && +/ (\d+) ×/.exec(z[0])[1] > 3))), "2 " + tag + ": never more than 3 sets for a beginner");
  // 3
  const old = {...p, built: "2026-12-31"}; t(J(build(old, NEVER)) === J(build(old, null)), "3 " + tag + ": a plan built before charging starts does not change");
  const end = add(mon, 5 * 7 + 2), lap = build(p, end); // Pro ended in week 6
  t(lap.weeks.slice(0, 6).every((w, i) => J(w) === J(pro.weeks[i])), "3 " + tag + ": weeks up to the day Pro ended stay exactly as they were");
  t(lap.weeks.slice(6).every((w, i) => J(lifts(w)) === J(lifts(free.weeks[i + 6]))), "3 " + tag + ": later weeks are the Free ones");
  t(J(build(p, null)) === J(pro), "1 " + tag + ": Pro again brings it all back");
}
// equipment and time still count on Free
{ const f = build(prof({goal: "half", liftGear: "home", liftMin: 30}), NEVER), all = f.weeks.flatMap(lifts);
  t(all.length && !all.some(s => s.steps.some(z => /barbell|back squat|trap-bar|bench press|dumbbell|pulldown|leg press/i.test(z[0]))), "2 home, 30 min: no gym moves on Free", J(all[0] && all[0].steps));
  t(all.filter(s => STR.test(s.title)).every(s => s.steps.length <= 3 && s.min === 30), "2 home, 30 min: three exercises, 30 minutes"); }
// 4
const F = HP.freeSince, T = "2027-02-01";
t(F(null, T) === null && F({paywall: false, active: false}, T) === null && F({paywall: true, active: true}, T) === null, "4 no limits before charging starts or with Pro");
t(F({paywall: true, active: false, expires_at: null}, T) === NEVER, "4 never had Pro");
t(F({paywall: true, active: false, expires_at: "2027-01-20T10:00:00Z"}, T) === "2027-01-20", "4 lapsed: the day it ended");
t(F({paywall: true, active: false, expires_at: null, referral_free_until: "2027-01-25T10:00:00Z"}, T) === "2027-01-25", "4 gift month over: the day it ended");
t(F({paywall: true, active: false, expires_at: "2027-06-01T00:00:00Z"}, T) === T, "4 refunded early: from today, not from the old end date");
const src = readFileSync(new URL("../plan.js", import.meta.url), "utf8"), fn = src.slice(src.indexOf("function isProFeature"), src.indexOf("function isProFeature") + 500);
t(!/p\.pro\b|p\.tier|p\.free/.test(fn), "4 the saved profile never decides who has Pro");
const wk = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
t((wk.match(/HP\.buildPlan\(/g) || []).length === 1 && /finally \{ HP\.setFree\(null\); \}/.test(wk), "4 the Worker's one plan build sets the status and always clears it");
console.log(bad ? bad + " of " + n + " FAILED" : "pro_plan_gate: " + n + " checks pass"); process.exit(bad ? 1 : 0);
