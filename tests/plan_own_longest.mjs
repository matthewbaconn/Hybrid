// "Build long runs to" (Boss, Dec 22, 2026): a runner can choose their own longest run, the way "Build up to" chooses the
// biggest week. The plan goes as far toward it as is safe and says so when it stops short. Checks, over a grid of runners:
//   - nothing changes unless it was chosen on a Build 12 plan (rwFit), for the goal it was chosen for
//   - a shorter choice holds every long run at or under it; a longer one builds up, never past it
//   - never more than 2 mi over the longest so far, 45% of the week or 3 h 15 min at the easy pace (a newer marathoner: half the week, 3.5 hours)
//   - 20s stay every other week, at most 5; the longest is about 3 weeks out; the marathon and half taper stays
//   - weekly miles stay as planned; a race under 8 weeks away never gets longer runs than before
//   - whenever the plan stops short there is a plain note, and none when it gets there
// node tests/plan_own_longest.mjs
await import(new URL("../plan.js", import.meta.url));
const HP = globalThis.HP, T = "2026-12-28"; let bad = 0, n = 0, plans = 0; const said = {};
const t = (ok, m) => { n++; if (!ok){ bad++; if (bad <= 15) console.log("FAIL " + m); } };
const longs = pl => pl.weeks.map(w => Math.max(0, ...w.days.flatMap(d => d.sessions).filter(s => s.type === "long").map(s => s.mi))), miles = pl => pl.weeks.map(w => w.miles), J = pl => JSON.stringify(pl.weeks);
const DAYS = {3: [1, 3, 6], 4: [1, 3, 5, 6], 5: [0, 1, 3, 5, 6], 6: [0, 1, 2, 3, 5, 6]}, PICK = {"5k": [4, 8, 14], "10k": [6, 10, 16], half: [8, 12, 18], marathon: [12, 16, 20, 22], "50k": [16, 24], fitness: [4, 10, 16]};
for (const goal in PICK) for (const [weekly, longest] of [[0, 2], [8, 3], [15, 6], [25, 9], [40, 16], [60, 18]]) for (const nd of [3, 4, 5, 6]) for (const wk of goal === "fitness" ? [12] : [5, 8, 10, 16, 24]) for (const o of [{}, {prDist: "5k", prSec: 2100}, {prDist: "half", prSec: 5160}, {age: 58}, {shortDays: [{d: 6, mi: 9}]}]){
  const p = {goal, raceDate: goal === "fitness" ? null : HP.addDays(T, wk * 7 - 1), weekly, longest, prDist: "none", lifts: 2, liftExp: "Some", days: DAYS[nd], longDay: 6, age: 32, start: T, built: T, pv: HP.PLAN_V, rwFit: 1, ...o};
  const A = HP.buildPlan(p, T), a = longs(A), m = miles(A), far = Math.max(...a), pace = (A.P.L[0] + A.P.L[1]) / 2;
  t(A.v3.far === far && !A.v3.farNote, "the plan doesn't say its own longest run");
  for (const pick of PICK[goal]){
    const nb = goal === "marathon" && weekly < 35 && nd >= 4 && wk >= 10, share = nb ? .5 : .45, mins = nb ? 210 : 195;
    const tag = [goal, weekly + " mi", "longest " + longest, nd + " days", wk + " weeks", JSON.stringify(o), "chose " + pick].join(", "), q = {...p, longPeak: pick, longGoal: goal};
    if (nd === 4){ const old = {...p}; delete old.rwFit; t(J(HP.buildPlan(old, T)) === J(HP.buildPlan({...old, longPeak: pick, longGoal: goal}, T)), "a saved plan changed, " + tag); t(J(HP.buildPlan({...q, longGoal: "other"}, T)) === J(A), "a choice for another goal was used, " + tag); }
    const B = HP.buildPlan(q, T), b = longs(B), v = B.v3, top = Math.max(...b), line = b.join(" "); plans++;
    t(v.far === top && v.farAsk === pick && v.farAuto === far, "what the plan reports, " + tag);
    t(top <= Math.max(pick, v.farMin) + .01, "past the choice: " + line + ", " + tag);
    if (pick >= far && wk < 8) t(line === a.join(" "), "longer runs with under 8 weeks to go: " + line + ", " + tag);
    if (pick >= far) t(top >= far, "a longer choice made it shorter: " + line + " was " + a.join(" ") + ", " + tag);
    let best = Math.max(longest, a[0]); b.forEach((x, i) => { if (x > a[i]){ t(x <= best + 2, "jump in week " + (i + 1) + ": " + line + ", " + tag);
      t(x <= Math.max(a[i], B.weeks[i].target * share + .01), "over its share of week " + (i + 1) + ": " + line + ", " + tag); t(x * pace <= mins * 60 + 1 || x <= far, "over " + mins + " min: " + line + ", " + tag); }
      best = Math.max(best, x); });
    if (goal !== "50k" && top > far) t(b.filter(x => x >= 20).length <= 5 && !b.some((x, i) => i && x > 18 && b[i - 1] > 18), "20s too close: " + line + ", " + tag);
    if (top > far && (goal === "marathon" || goal === "half") && wk >= 8){ const tp = goal === "marathon" ? 2 : 1; for (let i = 1; i <= tp; i++) t(b.at(-1 - i) <= top * .8, "no taper: " + line + ", " + tag); }
    miles(B).forEach((x, i) => t(x <= Math.max(m[i] + 1.5, B.weeks[i].target + 1.5), "more miles in week " + (i + 1) + ": " + x + " was " + m[i] + ", " + tag));
    const short = top < pick - .75, over = top > pick + .75; t(!!v.farNote === (short || over), "note " + JSON.stringify(v.farNote) + " for " + line + ", " + tag);
    if (v.farNote){ said[v.farNote.replace(/[\d.]+/g, "#")] = (said[v.farNote.replace(/[\d.]+/g, "#")] || 0) + 1; t(!/undefined|NaN|null|\u2014/.test(v.farNote), v.farNote); }
    B.weeks.forEach((w, i) => { const xs = w.days.flatMap(d => d.sessions).filter(s => s.type === "easy" || s.type === "workout").map(s => s.mi), x0 = A.weeks[i].days.flatMap(d => d.sessions).filter(s => s.type === "easy" || s.type === "workout").map(s => s.mi); if (b[i] && !w.phase.includes("lighter")) t(Math.max(0, ...xs) <= Math.max(b[i], ...x0) + .01, "another run is longer than the long run in week " + (i + 1) + ", " + tag); });
  }
}
{ const p = {goal: "marathon", raceDate: "2027-03-07", goalSec: 11700, weekly: 40, longest: 16, peak: 55, prDist: "half", prSec: 5160, days: [0, 1, 3, 4, 5], longDay: 5, lifts: 1, liftExp: "Some", age: 30, start: T, built: T, pv: HP.PLAN_V, rwFit: 1};
  for (const x of [null, 18, 20, 22]) console.log("40 a week, 10 weeks, " + (x ? "chose " + x : "no choice") + ": " + longs(HP.buildPlan({...p, longPeak: x, longGoal: "marathon"}, T)).join(" ")); }
if (process.env.PRINT) console.log(said);
console.log(bad ? bad + " of " + n + " FAILED" : "ALL PASS (" + plans + " plans, " + n + " checks)"); process.exit(bad ? 1 : 0);
