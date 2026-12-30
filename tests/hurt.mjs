// "It hurts" on Today (Dec 21, 2026): profile.hurt in plan.js (applyHurt). Pure plan checks, no server.
//   node tests/hurt.mjs
import "../units.js"; import "../plan.js";
import { day1Copy, budgetCheck, TITLE_MAX, BODY_MAX } from "../api/member_push.mjs";
const HP = globalThis.HP; let bad = 0, n = 0; const t = (c, m) => { n++; if (!c){ bad++; console.log("FAIL " + m); } else if (process.env.V) console.log("ok " + m); };
const today = "2026-12-22", add = HP.addDays, J = x => JSON.stringify(x);
const base = {name: "T", weekly: 24, longest: 8, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 3, liftDays: [1, 2, 4], liftExp: "Some", weight: 170, heightIn: 70, age: 30, sex: "m", start: "2026-12-21", built: "2026-12-21"};
const goals = [["5k", 56], ["10k", 70], ["half", 84], ["marathon", 126], ["fitness", null], ["everyday", null], ["hyrox", 84], ["tri_sprint", 84], ["tri_70", 126], ["tri_olympic", 84], ["bike", 84], ["swim", 84]];
const isRun = s => ["easy", "long", "workout"].includes(s.type) && s.mi > 0, legs = s => s.type === "lift" && /lower|legs?\b|full body/i.test(s.title);
let built = 0;
for (const pv of [3, 4]) for (const [goal, d] of goals){
  const p = {...base, goal, pv, raceDate: d ? add(today, d) : null, ...(goal === "everyday" ? {fitLevel: "some", cardio: "walk"} : {})};
  let P0; try { P0 = HP.buildPlan(p); } catch(e){ continue; } if (!P0 || !P0.weeks || !P0.weeks.length) continue; built++;
  const tag = goal + " pv" + pv, strip = pl => J(pl.weeks);
  t(strip(P0) === strip(HP.buildPlan({...p, hurt: []})) && strip(P0) === strip(HP.buildPlan({...p, hurt: [{from: "x"}, null, {from: today, to: today, kind: "constructor"}]})), tag + ": no hurt, or junk, leaves the plan exactly as it was");
  for (const kind of ["run", "lift", "sore"]){
    const from = add(today, 7), to = add(from, HP.HURT_DAYS[kind] - 1), P = HP.buildPlan({...p, hurt: [{from, to, kind}]});
    const back = kind === "run" ? add(to, 14) : to;
    P.weeks.forEach((w, wi) => w.days.forEach((x, di) => { const o = P0.weeks[wi].days[di];
      if (x.date < from || x.date > back) t(J(x) === J(o), tag + " " + kind + ": " + x.date + " outside it is unchanged");
      t(x.sessions.length === o.sessions.length && x.sessions.every((s, i) => s.type === "race" ? J(s) === J(o.sessions[i]) : true), tag + " " + kind + ": same number of sessions (keys don't shift), race untouched");
      x.sessions.forEach((s, i) => { if (s.type === "race") return; const os = o.sessions[i];
        if (x.date >= from && x.date <= to){
          if (kind === "run") t(!!s.skipped === (isRun(os) || legs(os) || os.type === "hyrox" || /\b(run|running|jog|brick)\b/i.test(os.type === "lift" ? "" : os.title)), tag + " run: " + os.title + " on " + x.date + (s.skipped ? " pauses" : " stays"));
          if (kind === "lift") t(!!s.skipped === (os.type === "lift" || os.type === "hyrox"), tag + " lift: " + os.title);
          if (kind === "sore") t(!s.skipped && (!isRun(os) || ((s.type === "easy" || s.type === "long") && s.mi <= os.mi)), tag + " sore: " + os.title + " -> " + s.title);
        } else if (x.date > to && x.date <= back && kind === "run" && isRun(os)) t(!s.skipped && s.mi <= os.mi && s.type !== "workout", tag + " back: " + os.title + " -> " + s.title); });
    }));
    P.weeks.forEach((w, wi) => t(w.miles <= P0.weeks[wi].miles + .01, tag + " " + kind + ": week " + (wi + 1) + " never gains miles"));
  }
  // time off wins, and the two ramps don't stack
  const pz = {from: add(today, 2), to: add(today, 10)}, A = HP.buildPlan({...p, pauses: [pz]}), B = HP.buildPlan({...p, pauses: [pz], hurt: [{from: today, to: add(today, 1), kind: "run"}]});
  t(A.weeks.flatMap(w => w.days).filter(x => x.date > pz.to).every((x, i) => J(x) === J(B.weeks.flatMap(w => w.days).filter(y => y.date > pz.to)[i])), tag + ": a hurt that ended in time off doesn't ease the days back twice");
}
t(built >= 20, "built " + built + " plans");
// reminder time and copy
t(HP.remindAt("18:00") === "17:30" && HP.remindAt("06:00") === "05:30" && HP.remindAt("00:10") === "00:00" && HP.remindAt("junk") === null, "remindAt: 30 minutes before");
const P = HP.buildPlan({...base, goal: "half", raceDate: add(today, 84), pv: 4, built: today, days: [0, 1, 2, 3, 5, 6]}), st = {run_time: "18:00"}, none = new Set();
const c = day1Copy(P, [], today, none, st, today);
t(c && c.title === "Day 1 at 6:00 PM" && c.title.length <= TITLE_MAX && c.body.length <= BODY_MAX && c.url === "./#today", "Day 1 push: " + J(c));
t(!!day1Copy(P, [], today, none, st, add(today, 1)), "an evening sign-up (UTC date is tomorrow) still gets it");
t(!day1Copy(P, [], today, new Set([today + "-0"]), st, today) && !day1Copy(P, [{date: today, type: "run", mi: 2, minutes: 20}], today, none, st, today), "trained already: nothing");
t(!!day1Copy(P, [{date: "2026-12-01", type: "run", mi: 2, minutes: 20}], today, none, st, today), "a run from before sign-up doesn't count as trained");
t(!day1Copy(P, [], add(today, 1), none, st, today), "the day after Day 1: nothing");
const P2 = HP.buildPlan({...base, goal: "half", raceDate: add(today, 84), pv: 4, built: today, startOn: "2027-01-01", start: "2026-12-28"});
{ let d = "2027-01-01"; while (!HP.dayOf(P2, d).sessions.length) d = add(d, 1); t(!day1Copy(P2, [], today, none, st, today) && !!day1Copy(P2, [], d, none, st, today), "a Jan 1 start: reminded on the first workout from then (" + d + ")"); }
t(!budgetCheck({kind: "day1", hm: "05:30", st: {morning: "07:00"}}).ok && budgetCheck({kind: "day1", hm: "05:30", st: {morning: "05:30"}}).ok, "quiet hours hold, opened only by their own early time");
t(!/hurt/i.test(HP.calIcs(HP.buildPlan({...base, goal: "half", raceDate: add(today, 84), pv: 4, hurt: [{from: today, to: add(today, 6), kind: "run"}]}), {from: today, days: 7, time: "07:00"}).text.match(/SUMMARY:.*(run|Tempo|Long).*/i) || ""), "paused runs are not in the calendar file");
console.log(bad ? bad + " of " + n + " failed" : "ok: " + n + " checks"); process.exit(bad ? 1 : 0);
