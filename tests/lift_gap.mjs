// Strength two days in a row after a move (Dec 30, 2026, a member's report; `liftgap`, held). HP.liftGap only offers a better day.
//   1 the reported case: strength moved to Wednesday and done, the next one on Thursday: Friday is offered (Saturday is before the long run)
//   2 no offer: not done yet, the next one done, already eased, no open day, a pair the plan made itself, nothing moved
//   3 every offer in a wide set of plans is a rest day in the same week with no warning, and plans without moves never get one
//   4 reading it changes nothing in the plan
// Run: node tests/lift_gap.mjs
import "../plan.js";
const HP = globalThis.HP; let fails = 0;
const t = (ok, n, i) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || i == null ? "" : " :: " + JSON.stringify(i).slice(0, 400))); if (!ok) fails++; };
const P = {name: "", goal: "everyday", raceDate: null, goalSec: null, weekly: 15, longest: 6, prDist: "none", prSec: null, lifts: 3, liftExp: "Some", days: [0, 3, 6], longDay: 6, bodyGoal: "gain",
  fitLevel: "some", cardio: "walk", start: "2026-12-14", built: "2026-12-15", pv: 3, keepPv: 4, swaps: [["2026-12-28", "2026-12-30"]]};
const TODAY = "2026-12-30", build = (o = {}) => HP.buildPlan({...P, ...o}, TODAY), can = d => d >= TODAY;
const doneOn = (plan, ...ds) => (d, i) => ds.includes(d);
const show = p => ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"].map(d => d.slice(5) + " " + (HP.dayOf(p, d).sessions.map(s => s.type + ":" + s.title).join("+") || "rest"));
{ const p = build(), before = JSON.stringify(p), g = HP.liftGap(p, TODAY, doneOn(p, TODAY), can);
  t(g && g.did === TODAY && g.from === "2026-12-31" && g.to === "2027-01-01", "1 today's done: Friday is offered for tomorrow's", [g, show(p)]);
  const n = HP.liftGap(p, "2026-12-31", doneOn(p, TODAY), d => d >= "2026-12-31");
  t(n && n.from === "2026-12-31" && n.to === "2027-01-01", "1 the morning after: still Friday", n);
  t(JSON.stringify(p) === before, "4 the plan is untouched");
  const two = build({swaps: [["2026-12-28", "2026-12-29"], ["2026-12-30", "2026-12-29"]]});
  t((HP.liftGap(two, TODAY, doneOn(two, TODAY), can) || {}).to === "2027-01-01", "1 moved twice (by itself, then by hand): same offer", show(two));
  t(!HP.liftGap(p, TODAY, () => false, can), "2 nothing before it's done");
  t(!HP.liftGap(p, TODAY, () => true, can), "2 nothing when the next one is done too");
  t(!HP.liftGap(p, TODAY, doneOn(p, TODAY), () => false), "2 nothing when no day can take a move");
  const b = build({busy: ["2027-01-01"]}); const bg = HP.liftGap(b, TODAY, doneOn(b, TODAY), can);
  t(!bg || bg.to !== "2027-01-01", "2 a busy day is never offered", bg);
  const plain = build({swaps: []});
  t(!HP.liftGap(plain, "2026-12-28", doneOn(plain, "2026-12-28"), d => d >= "2026-12-28"), "2 nothing without a move");
  const y = HP.dayOf(p, "2026-12-31").sessions.find(s => s.type === "lift"); y.custom = true; y.why = "Eased today";
  t(!HP.liftGap(p, TODAY, doneOn(p, TODAY), can), "2 nothing when tomorrow's is already eased"); }
{ let offers = 0, bad = [], nag = [], plans = 0;
  const G = [["everyday", null], ["5k", "2027-02-20"], ["half", "2027-03-14"], ["marathon", "2027-04-18"], ["hyrox", "2027-03-13"]];
  for (const [goal, raceDate] of G) for (const lifts of [2, 3, 4, 5, 6]) for (const days of [[0, 3, 6], [0, 2, 3, 5, 6], [1, 3, 5]]) for (const cardio of ["run", "walk"]){
    const o = {goal, raceDate, lifts, days, longDay: days[days.length - 1], cardio};
    const mk = swaps => { try { return build({...o, swaps}); } catch { return null; } };
    const p0 = mk([]); if (!p0) continue; plans++;
    for (let k = 0; k < 7; k++){ const d = HP.addDays("2026-12-28", k); if (HP.liftGap(p0, d, x => x <= d, () => true)) nag.push([goal, lifts, days, d]); }
    for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++){ if (a === b) continue;
      const p = mk([[HP.addDays("2026-12-28", a), HP.addDays("2026-12-28", b)]]); if (!p) continue;
      const d = HP.addDays("2026-12-28", b), g = HP.liftGap(p, d, x => x <= d, x => x >= d); if (!g) continue; offers++;
      const to = HP.dayOf(p, g.to);
      if (to.sessions.length || HP.weekIdx(p, g.to) !== HP.weekIdx(p, g.from) || HP.swapCheck(p, g.from, g.to).length || g.to <= g.from) bad.push([goal, lifts, days, a, b, g]);
    } }
  t(plans > 100 && offers > 20, "3 " + plans + " plans, " + offers + " offers looked at");
  t(!bad.length, "3 every offer is a rest day later that week, with no warning", bad.slice(0, 3));
  t(!nag.length, "3 no plan without a move gets an offer (" + nag.length + ")", nag.slice(0, 3)); }
console.log(fails ? fails + " FAILED" : "ALL LIFT GAP CHECKS PASSED"); process.exit(fails ? 1 : 0);
