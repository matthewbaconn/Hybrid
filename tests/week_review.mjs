// The week in review (Dec 23, 2026, Build 13; HP.weekReview): only what really happened, one thing to work on, never a telling-off.
// Run: node tests/week_review.mjs
import {fileURLToPath} from "node:url";
await import("../plan.js"); const HP = globalThis.HP;
let bad = 0, n = 0; const ok = (c, m, d) => { n++; if (!c){ bad++; console.log("FAIL week review: " + m + " " + JSON.stringify(d)); } };
const MON = "2026-12-14", T = "2026-12-21", add = (d, k) => new Date(Date.parse(d + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
const base = {name: "Sam", goal: "half", raceDate: add(T, 80), goalSec: 6600, weekly: 22, longest: 8, prDist: "10k", prSec: 3000, days: [0, 2, 4, 6], longDay: 6, lifts: 2, liftDays: [1, 3], liftExp: "Some", weight: 160, start: add(T, -28), built: add(T, -28), pv: 4, rwFit: 1, age: 30};
const plan = o => HP.buildPlan({...base, ...o}), all = pl => { const o = []; for (let k = 0; k < 7; k++){ const d = add(MON, k); (HP.dayOf(pl, d) || {sessions: []}).sessions.forEach((s, i) => o.push({d, i, s})); } return o; };
const go = (pl, keep, o = {}, acts = []) => { const K = new Set(all(pl).filter(keep).map(x => x.d + "-" + x.i)); return HP.weekReview(pl, acts, MON, (d, i) => K.has(d + "-" + i), {today: T, paceKnown: true, ...o}); };
const P = plan({}), N = all(P).length, long = x => x.s.type === "long", lift = x => x.s.type === "lift"; ok(N >= 5 && all(P).some(long), "the made-up week has a long run", N);
let r = go(P, () => true); ok(r.head === "Every workout done" && r.done === N && /long run done/.test(r.good[0]) && r.work === "Nothing to fix. Keep easy days easy." && r.next.n >= 4 && r.next.date >= T, "a full week", r);
r = go(P, x => !long(x)); ok(/^The long run didn't happen\./.test(r.work) && !r.good.some(g => /long run/.test(g)), "a missed long run is the one thing", r);
r = go(P, () => false); ok(r.head === "A quiet week" && !r.good.length && /Pick one easy workout/.test(r.work), "nothing done is not a telling-off", r);
r = go(P, x => !lift(x)); ok(/2 strength workouts slipped/.test(r.work), "missed lifts", r);
r = go(P, () => true, {sleep: [5.5, 6, 5.8, 6.1, 5.9]}); ok(/^Sleep\. You averaged 5 h 50 min/.test(r.work), "short sleep", r);
r = go(P, () => true, {sleep: [5.5, 6, 5.8, 0, 0, 0, 0]}); ok(!/Sleep/.test(r.work), "three nights are too few to judge", r);
r = go(P, () => true, {sleep: Array(7).fill(7.5), food: Array(5).fill({p: 60, t: 140})}); ok(/^Protein\. You averaged 60 g of your 140 g/.test(r.work) && !/protein/.test(r.good.join()), "low protein", r);
r = go(P, x => !long(x) && !lift(x), {sleep: Array(7).fill(7.4), food: Array(6).fill({p: 138, t: 140})}); ok(r.good.length === 2 && /7 h 25 min/.test(r.good[0]) && /protein on 6 of the 6/.test(r.good[1]), "at most two good things", r);
const as = Object.fromEntries(all(P).filter(x => x.s.type === "easy").map(x => [x.d + "-" + x.i, {verdict: "hard"}]));
r = go(P, () => true, {assess: as}); ok(/^Slow your easy runs down/.test(r.work) || Object.keys(as).length < 2, "easy runs too fast", r); r = go(P, () => true, {assess: as, paceKnown: false}); ok(!/Slow/.test(r.work), "no pace remark when the paces are a guess", r);
const run = (d, mi, source = "garmin") => ({id: d + mi, date: d, type: "run", mi, minutes: mi * 10, source}), old = [5, 6, 5, 6, 4].map((m, i) => run(add(MON, -7 * (i + 1)), m));
r = go(P, () => true, {}, old.concat(run(add(MON, 6), 9))); ok(/^Your longest run in 5 weeks: 9 mi\.$/.test(r.good[0]), "longest run", r);
r = go(P, () => true, {}, old.concat(run(add(MON, 6), 9, "strava"))); ok(!/longest/.test(r.good.join()), "a Strava run never sets a record", r);
r = go(P, () => true, {}, [run(add(MON, 6), 9)]); ok(!/longest/.test(r.good.join()), "no record without a history", r);
ok(go(plan({start: add(T, -3), built: add(T, -3)}), () => false) === null, "a first part-week says nothing"); ok(go(plan({pauses: [{from: add(T, -2), to: add(T, 5), why: "sick"}]}), () => false) === null, "nothing during time off");
r = go(plan({hurt: [{from: add(T, -3), to: add(T, 6), kind: "knee"}]}), () => false); ok(!r || /Let it heal/.test(r.work) || !HP.hurtOn(plan({hurt: [{from: add(T, -3), to: add(T, 6), kind: "knee"}]}), T), "hurt: never pushed", r);
const R = plan({raceDate: add(MON, 6), start: add(T, -84), built: add(T, -84)}); r = go(R, () => true); ok(r && r.head === "Race week, done" && /^Recover\./.test(r.work), "race week", r);
for (const goal of ["5k", "10k", "half", "marathon", "hyrox", "tri_half", "bike", "swim", "general"]) for (const w of [0, 12, 45]) for (const f of [() => true, () => false, long, lift, x => x.i === 0 && x.d < add(MON, 3)]){ let pl; try { pl = plan({goal, weekly: w, raceDate: ["general", "bike", "swim"].includes(goal) ? null : base.raceDate}); } catch(e){ continue; }
  r = go(pl, f); if (!r) continue; const t = [r.head, ...r.good, r.work, r.next ? r.next.title : ""].join(" "); ok(!/undefined|NaN|null|—| \./.test(t) && r.good.length <= 2 && r.done <= r.planned && r.work.length < 150, goal + " " + w + " reads right", r); }
if (process.argv[1] === fileURLToPath(import.meta.url)){ console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " week review checks passed"); process.exit(bad ? 1 : 0); }
export default bad;
