// Swims and rides adjust from how the last ones went (Dec 21, Build 11; pv 4 plans only). Made-up members, no member data.
// Matthew: "doing a swim bad and your plan adjusts, doing a bike ride that was too easy for you".
//   node tests/plan_multi_adapt.mjs
import "../plan.js"; const HP = globalThis.HP;
let n = 0, bad = 0; const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 300))); if (!ok) bad++; };
const mon = "2026-12-21", add = HP.addDays;
const prof = o => ({name: "T", age: 35, sex: "f", weight: 150, height: 66, weekly: 15, longest: 6, days: [0, 1, 2, 4, 5, 6], longDay: 5, lifts: 0, noLift: true, hours: 8, fitLevel: "some", swimLevel: "ok", longRide: 25, start: add(mon, -14), built: "2026-12-21", pv: 4, ...o});
const all = pl => pl.weeks.flatMap(w => w.days.flatMap(d => d.sessions.map((s, i) => ({date: d.date, i, s}))));
// today: a day after the first ride and swim of this week; acts made from the plan's own sessions
function setup(goal, extra){ const p = prof({goal, raceDate: add(mon, 16 * 7 - 2), ...extra}), pl = HP.buildPlan(p, mon); return {p, pl}; }
function lastBefore(pl, type, today){ return all(pl).filter(x => x.s.type === type && x.date < today && x.date >= add(today, -10)).pop(); }
function nextAfter(pl, type, today){ return all(pl).find(x => x.s.type === type && x.date >= today && x.date <= add(today, 7)); }
const act = (x, o) => ({id: "a" + x.date + x.i, date: x.date, type: x.s.type, minutes: x.s.min, mi: 0, ...o});
function run(goal, type, today, mk, extra){
  const {pl} = setup(goal, extra), last = lastBefore(pl, type, today), nx0 = nextAfter(pl, type, today);
  if (!last || !nx0) return {err: "no " + type + " around " + today};
  const before = JSON.parse(JSON.stringify(nx0.s)), pl2 = HP.applyAuto(HP.buildPlan(pl.profile, mon), [act(last, mk(last))], today);
  const after = HP.dayOf(pl2, nx0.date).sessions[nx0.i];
  return {before, after, pl2, last};
}
const today = add(mon, 3);   // Thursday
// 1 a 70.3: a swim that went badly (cut short) makes the next swim shorter
for (const [goal, extra] of [["tri_half", {}], ["swim", {swimEvent: "1500"}]]){
  const r = run(goal, "swim", today, x => ({minutes: Math.round(x.s.min * .5)}), extra);
  if (r.err){ t(false, "1 " + goal + " setup", r.err); continue; }
  t(r.after.yd < r.before.yd && r.after.adj && r.after.adj.v === "down", "1 " + goal + ": a swim cut short makes the next swim shorter (" + r.before.yd + " -> " + r.after.yd + " yd)", JSON.stringify(r.after.adj));
  t(/cut short/.test(r.after.why) && r.after.title !== r.before.title, "1 " + goal + ": it says why, and the title shows the new distance", r.after.title);
  const h = run(goal, "swim", today, x => ({rpe: 9}), extra);
  t(h.after.yd < h.before.yd, "1 " + goal + ": a swim that felt 9/10 makes the next swim easier (" + h.before.yd + " -> " + h.after.yd + ")");
}
// 2 cycling: a ride that was too easy makes the next ride a little longer; one that was too hard, shorter
for (const [goal, extra] of [["bike", {bikeEvent: "62"}], ["tri_half", {}], ["tri_olympic", {}]]){
  const e = run(goal, "bike", today, x => ({rpe: 2}), extra);
  if (e.err){ t(false, "2 " + goal + " setup", e.err); continue; }
  const quality = /interval|tempo|hard|threshold/i.test(e.last.s.title + JSON.stringify(e.last.s.steps));
  if (!quality){ t(e.after.min > e.before.min && e.after.min <= e.before.min + 20 && e.after.adj.v === "up", "2 " + goal + ": an easy ride at 2/10 makes the next ride longer (" + e.before.min + " -> " + e.after.min + " min, at most +20)", JSON.stringify(e.after)); }
  const h = run(goal, "bike", today, x => ({rpe: 10}), extra);
  t(h.after.min < h.before.min && h.after.adj.v === "down", "2 " + goal + ": a ride at 10/10 makes the next ride shorter (" + h.before.min + " -> " + h.after.min + ")");
  const ok = run(goal, "bike", today, x => ({rpe: quality ? 7 : 5}), extra);
  t(JSON.stringify(ok.after) === JSON.stringify(ok.before), "2 " + goal + ": a ride on target changes nothing");
  const hr = run(goal, "bike", today, x => ({avg_hr: 120}), extra);   // max HR ~184 for 35: 65% = very easy
  t(quality || hr.after.min >= hr.before.min, "2 " + goal + ": heart rate counts as effort when nothing was typed");
}
// 3 nothing measured and all done: no change; a hard interval ride at 5/10 steps up with one rep more
{ const r = run("bike", "bike", today, x => ({}), {bikeEvent: "62"}); t(r.err || JSON.stringify(r.after) === JSON.stringify(r.before), "3 a ride with no effort and the full time changes nothing"); }
{ const {pl} = setup("bike", {bikeEvent: "62"}); const xs = all(pl).filter(x => x.s.type === "bike" && /interval/i.test(x.s.title));
  const q = xs.find(x => x.date >= add(mon, 21)), d = q ? q.date : null;
  if (q){ const nx = all(pl).find(x => x.s.type === "bike" && x.date > q.date), r = HP.dayOf(HP.applyAuto(HP.buildPlan(pl.profile, mon), [act(q, {rpe: 4})], add(q.date, 1)), nx.date).sessions[nx.i];
    t(r.adj && r.adj.v === "up", "3 an interval ride at 4/10 steps the next ride up", JSON.stringify(r.adj)); } else t(false, "3 no interval ride found"); }
// 4 two hard ones in a row cut more; never longer in a taper; races untouched
{ const {pl} = setup("tri_half", {}); const sw = all(pl).filter(x => x.s.type === "swim" && x.date < today && x.date >= add(today, -10)).slice(-2), nx = nextAfter(pl, "swim", today);
  const one = HP.dayOf(HP.applyAuto(HP.buildPlan(pl.profile, mon), [act(sw[1], {rpe: 9})], today), nx.date).sessions[nx.i];
  const two = HP.dayOf(HP.applyAuto(HP.buildPlan(pl.profile, mon), sw.map(x => act(x, {rpe: 9})), today), nx.date).sessions[nx.i];
  t(sw.length === 2 && two.yd < one.yd, "4 two hard swims in a row cut the next one more (" + one.yd + " vs " + two.yd + ")"); }
{ const {p, pl} = setup("bike", {bikeEvent: "62", raceDate: add(mon, 3 * 7 + 5)}); const tp = pl.weeks.find(w => /Taper|Race week/.test(w.phase));
  const td = tp ? add(tp.start, 1) : null, last = td && lastBefore(pl, "bike", td), nx = td && nextAfter(pl, "bike", td);
  if (last && nx){ const r = HP.dayOf(HP.applyAuto(HP.buildPlan(p, mon), [act(last, {rpe: 1})], td), nx.date).sessions[nx.i]; t(!r.adj, "4 no step up in a taper or race week", JSON.stringify(r.adj)); } else t(true, "4 (no taper ride to check)"); }
// 5 saved pv 3 plans and members who turned adapting off never change; running plans untouched; rebuilding undoes it
for (const o of [{pv: 3}, {built: "2026-12-01", pv: 4}, {adapt: false}]){
  const r = run("tri_half", "bike", today, x => ({rpe: 10}), o);
  t(!r.err && JSON.stringify(r.after) === JSON.stringify(r.before), "5 " + JSON.stringify(o) + ": the plan does not change"); }
{ const {pl} = setup("tri_half", {}), last = lastBefore(pl, "bike", today), nx = nextAfter(pl, "bike", today), A = [act(last, {rpe: 10})];
  const x = HP.applyAuto(HP.buildPlan(pl.profile, mon), A, today); HP.applyAuto(x, [], today);
  t(JSON.stringify(HP.dayOf(x, nx.date).sessions[nx.i]) === JSON.stringify(nx.s), "5 applying again without the ride puts the session back");
  const y = HP.applyAuto(HP.buildPlan(pl.profile, mon), A, today); HP.applyAuto(y, A, today);
  t(HP.dayOf(y, nx.date).sessions[nx.i].min === HP.dayOf(HP.applyAuto(HP.buildPlan(pl.profile, mon), A, today), nx.date).sessions[nx.i].min, "5 applying twice steps once, not twice"); }
{ const p = prof({goal: "half", raceDate: add(mon, 12 * 7 - 2), weekly: 20}), pl = HP.buildPlan(p, mon); HP.applyAuto(pl, [], today); t(!pl.adaptMs, "5 a running plan has no ride or swim steps"); }
// 6 the done ride or swim says what happened (assess), only on pv 4 plans
{ const {pl} = setup("tri_half", {}), last = lastBefore(pl, "swim", today), A = [act(last, {rpe: 9})];
  const as = HP.feedback(pl, A, today).assess[last.date + "-" + last.i];
  t(as && as.verdict === "hard" && /Felt 9\/10/.test(as.why), "6 a hard swim reads as hard on its own card", JSON.stringify(as));
  const p3 = HP.buildPlan({...pl.profile, pv: 3}, mon), as3 = HP.feedback(p3, A, today).assess[last.date + "-" + last.i];
  t(as3 && as3.verdict === "ok", "6 a pv 3 plan still reads ok"); }
// 7 sore (3 easier days, Build 11 extras): an easy-feeling ride never makes a session longer while the days are meant to be easier
{ const hurt = [{kind: "sore", from: today, to: add(today, 2)}], free = run("tri_half", "bike", today, x => ({rpe: 2})), r = run("tri_half", "bike", today, x => ({rpe: 2}), {hurt});
  const days = HP.dayOf(r.pl2, today);
  t(free.after.adj && free.after.adj.v === "up", "7 without soreness the easy ride steps the next one up");
  t(days.sessions.every(s => !(s.back && s.adj)) && all(r.pl2).every(x => !(x.s.back && x.s.adj && x.s.adj.v === "up")), "7 sore: no eased session is made longer");
  t(all(r.pl2).some(x => x.s.ease === "sore"), "7 sore: the plan really is eased"); }
// 8 (Dec 22) a member who does the shorter ride or swim the app showed gets the normal plan back: two cut short, then everything
// done exactly as shown. Before the fix it was graded against the original length, so it read "cut short" for good.
for (const [goal, extra] of [["bike", {bikeEvent: "62"}], ["swim", {swimEvent: "1500"}], ["tri_half", {}], ["tri_olympic", {}]]) for (const free of [false, true]){
  const p = prof({goal, raceDate: add(mon, 16 * 7 - 2), start: mon, ...extra}), log = {}, shorts = {};
  const day = (acts, d) => HP.dayOf((free ? HP.applySafe : HP.applyAuto)(HP.buildPlan(p, mon), acts, d), d);
  for (const [name, part, out] of [["done as shown", k => k < 2 ? .5 : 1, log], ["always half", () => .5, shorts]]){
    const acts = [], n8 = {}; out.last = {};
    for (let d = 0; d < 42; d++){ const date = add(mon, d); (day(acts, date) || {sessions: []}).sessions.forEach((s, i) => { if (s.type !== "bike" && s.type !== "swim") return;
      const k = n8[s.type] = (n8[s.type] || 0) + 1; if (k > 4) out.last[s.type] = (out.last[s.type] || 0) + (s.adj && s.adj.v === "down" ? 1 : 0);
      acts.push({id: "s" + d + i, date, type: s.type, minutes: Math.round(s.min * part(k - 1)), mi: 0}); }); }
  }
  const kinds = Object.keys(log.last);
  t(kinds.length && kinds.every(k => log.last[k] === 0), "8 " + goal + (free ? " (Free)" : "") + ": after the shorter sessions are done as shown, the plan goes back to normal", JSON.stringify(log.last));
  t(kinds.length && kinds.every(k => shorts.last[k] > 0), "8 " + goal + (free ? " (Free)" : "") + ": someone who keeps stopping halfway keeps getting shorter ones", JSON.stringify(shorts.last)); }
console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
