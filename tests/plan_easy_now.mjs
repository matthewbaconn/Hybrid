// "Make the next 7 days easy" (Dec 23, 2026, Boss: "Yes swaps can wait"): one tap, about 3 short easy runs, nothing hard, Undo.
// Pure plan checks for HP.easyWeek and the "easy" kind of profile.hurt, no server.   node tests/plan_easy_now.mjs
import "../units.js"; import "../plan.js";
const HP = globalThis.HP, add = HP.addDays, J = JSON.stringify; let bad = 0, n = 0; const seen = {};
const t = (c, m) => { n++; if (!c){ bad++; const k = m.replace(/^.*: /, ""); seen[k] = (seen[k] || 0) + 1; if (seen[k] < 4) console.log("FAIL " + m); } };
const bare = d => J(d.sessions.map(s => ({...s, why: 0})));
const RUN = s => ["easy", "long", "workout"].includes(s.type) && s.mi > 0, today = "2026-12-22";
const days = P => P.weeks.flatMap(w => w.days), live = s => !s.skipped;
const miles = (P, a, b) => days(P).filter(d => d.date >= a && d.date <= b).reduce((x, d) => x + d.sessions.filter(live).reduce((y, s) => y + (s.type === "race" ? 0 : s.mi || 0), 0), 0);
const runsIn = (P, a, b) => days(P).filter(d => d.date >= a && d.date <= b).flatMap(d => d.sessions.filter(s => live(s) && RUN(s)).map(s => ({...s, date: d.date})));
const DAYS = {3: [1, 3, 6], 4: [1, 3, 5, 6], 5: [0, 1, 3, 5, 6], 6: [0, 1, 2, 3, 5, 6]};
const goals = [["5k", 70], ["10k", 84], ["half", 98], ["marathon", 126], ["50k", 140], ["fitness", null], ["everyday", null], ["hyrox", 98], ["tri_sprint", 84], ["tri_70", 126], ["bike", 98], ["swim", 98]];
let plans = 0, eased = 0, adapted = 0, no = {};
for (const pv of [3, 4]) for (const [goal, d] of goals) for (const weekly of [8, 15, 25, 40, 60]) for (const k of [3, 4, 5, 6]) for (const lifts of [0, 3]) for (const age of [30, 58]){
  const p = {name: "T", goal, weekly, longest: Math.max(3, Math.round(weekly * .35)), prDist: "10k", prSec: 2880, days: DAYS[k], longDay: 6, lifts, liftDays: lifts ? [1, 2, 4] : [], liftExp: "Some", weight: 170, heightIn: 70, age, sex: "m", start: "2026-12-21", built: "2026-12-21", raceDate: d ? add(today, d) : null, pv, rwFit: 1, ...(goal === "everyday" ? {fitLevel: "some", cardio: "run", cardioDays: DAYS[k]} : {}), ...(/^(tri|bike|swim)/.test(goal) ? {hours: 6} : {})};
  let P0; try { P0 = HP.buildPlan(p, today); } catch(e){ continue; } if (!P0.weeks.length) continue; plans++;
  for (const off of [0, 3, 17, 40]){
    const from = add(today, off), E = HP.easyWeek(P0, from), tag = [goal, "pv" + pv, weekly + "mi", k + "d", lifts ? "lifts" : "", age, "+" + off].join(" ");
    if (!E.ok){ no[E.why] = (no[E.why] || 0) + 1; t(["race", "taper", "off", "end", "none"].includes(E.why), tag + ": a refusal says why " + E.why); continue; }
    eased++;
    const to = add(from, 6), P = HP.buildPlan({...p, hurt: [E.entry]}, today), was = runsIn(P0, from, to), now = runsIn(P, from, to);
    t(E.entry.from === from && E.entry.to === to && J(HP.cleanHurt([JSON.parse(J(E.entry))])) === J([E.entry]), tag + ": the saved entry survives being cleaned");
    t(now.length === Math.min(3, new Set(was.map(s => s.date)).size) && E.runs === now.length, tag + ": up to 3 runs stay, was " + was.length + " now " + now.length);
    t(now.every(s => s.type === "easy" && s.k === "E" && s.steps.every(z => z[2] === "E")), tag + ": every run is easy");
    t(now.every(s => { const w = was.find(x => x.date === s.date); return w && s.mi >= 1 && (s.mi <= Math.max(1, w.mi * .8 + .25)); }), tag + ": each run is shorter than planned " + J(now.map(s => s.mi)) + " of " + J(was.map(s => s.mi)));
    t(!was.length || miles(P, from, to) < miles(P0, from, to), tag + ": fewer miles over the 7 days");
    t(was.length < 4 || miles(P, from, to) <= miles(P0, from, to) * .62, tag + ": clearly fewer miles " + miles(P, from, to) + " of " + miles(P0, from, to));
    if (now.length === 3 && new Set(was.map(s => s.date)).size >= 5) t(now.every((s, i) => !i || HP.daysBetween(now[i - 1].date, s.date) > 1), tag + ": a day between the runs");
    P.weeks.forEach((w, wi) => w.days.forEach((x, di) => { const o = P0.weeks[wi].days[di];
      t(x.sessions.length === o.sessions.length, tag + ": session keys don't shift");
      if (x.date < from || x.date > add(to, 7)) t(J(x) === J(o), tag + ": days outside it stay as they were");
      x.sessions.forEach((s, i) => { const os = o.sessions[i]; if (os.type === "race") t(J(s) === J(os), tag + ": a race is never touched"); if (os.type === "workout" && x.date >= from && x.date <= to) t(!live(s) || s.type !== "workout", tag + ": no hard run");
        if (x.date >= from && x.date <= to && live(s) && s.type === "lift") t(!s.min || s.min <= (os.min || 50), tag + ": lifts get lighter " + s.min + " " + os.min + " " + os.title + " > " + s.title);
        if (x.date >= from && x.date <= to && live(s) && ["bike", "swim", "hyrox", "cardio"].includes(os.type)) t(!(os.min >= 20) || (s.min <= os.min && /easy|eas/i.test(s.title + s.steps[0][0] + s.why)), tag + ": rides, swims and circuits are easy " + s.title);
        if (x.date > to && RUN(os)) t(live(s) && s.mi <= os.mi, tag + ": the week after never gains a mile"); }); }));
    // the week after: no more than the biggest week they'd already had before it, and no longer run than they'd already run
    const b = [1, 2, 3].map(j => add(from, -7 * j)).filter(a => a >= p.start), ref = Math.max(0, ...b.map(a => miles(P0, a, add(a, 6))), b.length ? 0 : weekly);
    const aft = runsIn(P, add(to, 1), add(to, 7)), lng = Math.max(0, ...runsIn(P0, add(from, -21), add(from, -1)).map(s => s.mi)), fix = aft.filter(s => s.type === "workout").reduce((x, s) => x + s.mi, 0);
    if (ref > 0 && aft.length) t(miles(P, add(to, 1), add(to, 7)) <= Math.max(ref + 1.5, fix + aft.length * 1.5), tag + ": the week after doesn't jump: " + miles(P, add(to, 1), add(to, 7)) + " after a biggest of " + ref);
    if (b.length === 3 && lng) t(aft.filter(s => s.type === "long").every(s => s.mi <= lng + .01), tag + ": the next long run is one they've already done");
    // done, and nothing extra asked: living the plan doesn't read the week as missed
    if (goal !== "everyday" && off === 0){ const acts = runsIn(P, p.start, to).map((s, i) => ({id: i + 1, date: s.date, type: "run", mi: s.mi, minutes: Math.round(s.mi * 10), avg_pace: 600})), day = add(to, 1); let Q = HP.buildPlan({...p, hurt: [E.entry]}, day); Q = HP.adapt3(Q, acts, day) || Q; t(!Q.adapt || Q.adapt.kind !== "missed", tag + ": the easy week isn't counted as missed miles " + J(Q.adapt)); }
    // after a week with few runs the plan is already smaller: the easy week starts from that, never from the full plan
    if (goal !== "everyday" && off === 17){ const acts = days(P0).filter(x => x.date < add(from, -10)).flatMap(x => x.sessions.filter(RUN).map(z => ({date: x.date, type: "run", mi: z.mi, minutes: Math.round(z.mi * 10), avg_pace: 600}))).map((z, i) => ({...z, id: i + 1}));
      const A0 = HP.adapt3(HP.buildPlan(p, from), acts, from), Ea = HP.easyWeek(A0, from); if (Ea.ok){ const A1 = HP.adapt3(HP.buildPlan({...p, hurt: [Ea.entry]}, from), acts, from), cut = runsIn(A0, from, to), cn = runsIn(A1, from, to); if (A0.adapt) adapted++;
        t(cn.length === Math.min(3, new Set(cut.map(z => z.date)).size) && cn.every(z => { const w = cut.find(y => y.date === z.date); return w && z.mi <= w.mi; }), tag + ": never longer than the plan they see now " + J(cn.map(z => z.mi)) + " of " + J(cut.map(z => z.mi))); } }
    // moving one of its runs, or stopping early
    if (now.length === 3 && off === 3 && lifts === 0){
      const a = now[1].date, z = [add(a, 1), add(a, -1)].find(q => q >= from && q <= to && HP.weekIdx(P0, q) === HP.weekIdx(P0, a) && !now.some(s => s.date === q));
      if (z){ const M = HP.buildPlan({...p, hurt: [E.entry], swaps: [[a, z]]}, today), r = runsIn(M, from, to).map(s => s.date).sort(); t(J(r) === J(now.map(s => s.date === a ? z : s.date).sort()), tag + ": a moved run stays one of the three " + J(r)); }
      const S = HP.buildPlan({...p, hurt: [{...E.entry, to: add(from, 2)}]}, today); days(S).filter(x => x.date >= from && x.date <= add(from, 2)).forEach(x => t(bare(x) === bare(days(P).find(y => y.date === x.date)), tag + ": stopping early leaves the days behind as they were")); }
  }
  if (d){ const race = p.raceDate; for (const q of [0, 3, 6, 10]) t(!HP.easyWeek(P0, add(race, -q)).ok, goal + " " + weekly + ": refused " + q + " days before the race"); }
}
t(adapted > 300, "covered " + adapted + " plans already cut back"); t(plans > 1500 && eased > 5000, "covered " + plans + " plans, " + eased + " easy weeks");
// the runner who asked: 40 miles a week, 5 days
{ const p = {name: "T", goal: "marathon", goalSec: 11700, weekly: 40, longest: 16, prDist: "half", prSec: 5400, days: DAYS[5], longDay: 6, lifts: 0, weight: 165, heightIn: 70, age: 30, sex: "m", start: "2026-12-21", built: "2026-12-21", raceDate: "2027-03-21", pv: 4, rwFit: 1};
  const P0 = HP.buildPlan(p, today), E = HP.easyWeek(P0, "2027-01-04"), P = HP.buildPlan({...p, hurt: [E.entry]}, today), r = runsIn(P, "2027-01-04", "2027-01-10");
  t(r.length === 3 && r.every(s => s.mi >= 4 && s.mi <= 5), "40 mile runner: 3 runs of 4 to 5 miles, got " + J(r.map(s => [s.date, s.mi]))); if (process.env.V) for (const x of [P0, P]) console.log(x.weeks.slice(0, 7).map(w => w.miles + ": " + w.days.map(d => d.sessions.filter(live).filter(RUN).map(s => s.type[0] + s.mi).join("+") || "-").join(" ")).join("\n"));
  const X = HP.easyWeek(HP.buildPlan({...p, pauses: [{from: "2027-01-06", to: "2027-01-08"}]}, today), "2027-01-04"); t(!X.ok && X.why === "off", "time off in those days: refused"); }
console.log("refused: " + J(no)); console.log(bad ? bad + " of " + n + " failed " + J(seen) : "ok: " + n + " checks"); process.exit(bad ? 1 : 0);
