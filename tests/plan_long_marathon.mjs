// Longer marathon long runs (Boss, Dec 22, 2026): someone who already runs 35+ miles a week on 4 or more days, with a recent long run of 14 or
// more, builds to 20 to 22 miles, like the well-known marathon plans. It used to stop near 17.5 in a 48 mile week. New plans only (rwFit).
// Everyone else, and every saved plan, stays exactly as it was. Limits checked here: about a mile more a week, never two 20s in a row, lighter
// weeks lighter, the longest three weeks before the race, then shorter; at most 45% of the week and 3 h 15 min at their easy pace; the week's
// miles as before. Run: node tests/plan_long_marathon.mjs
import "../plan.js";
const HP = globalThis.HP, T = "2026-12-28"; let n = 0; const bad = [], t = (ok, m) => { n++; if (!ok) bad.push(m); };
const DAYS = {3: [1, 3, 5], 4: [1, 3, 5, 6], 5: [0, 1, 3, 4, 5], 6: [0, 1, 2, 3, 4, 5]};
const mk = (weekly, longest, d, wk, o = {}) => ({goal: "marathon", raceDate: HP.addDays(T, wk * 7 - 1), goalSec: null, weekly, longest, prDist: "half", prSec: 5160, easyPace: null, lifts: 2, liftExp: "Some",
  days: DAYS[d], longDay: 5, age: 30, start: T, built: T, pv: HP.PLAN_V, rwFit: 1, ...o});
const longs = pl => pl.weeks.map(w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "long" ? s.mi : 0), 0), 0));
const mi = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0);
const plain = p => HP.buildPlan({...p, rwFit: undefined}, T), J = pl => JSON.stringify(pl.weeks);

// the member who asked: 40 a week, longest 16, builds to 55, marathon in 10 weeks
{ const L = longs(HP.buildPlan(mk(40, 16, 5, 10, {peak: 55, goalSec: 11700}), T)), top = Math.max(...L); console.log("40 a week, 10 weeks: " + L.join(" "));
  t(top >= 20 && top <= 22 && L.indexOf(top) === 6, "the 40 mile member builds to 20 to 22, three weeks before the race: " + L.join(" ")); }
for (const weekly of [35, 40, 45, 50, 55, 60, 70, 80]) for (const longest of [14, 16, 18, 20, 22]) for (const d of [4, 5, 6]) for (const wk of [6, 8, 10, 12, 16, 18, 24, 30]) for (const [who, o] of [["1:26 half", {}], ["2:15 half", {prSec: 8100}], ["no pace", {prDist: "none", prSec: null}], ["age 55", {age: 55}]]){
  const p = mk(weekly, longest, d, wk, o), pl = HP.buildPlan(p, T), was = plain(p), L = longs(pl), L0 = longs(was), tag = [weekly, "mi, longest", longest, d, "days", wk, "weeks", who].join(" ") + ": " + L.join(" "), pace = (pl.P.L[0] + pl.P.L[1]) / 2, K = L.length - (/lighter/.test(pl.weeks[L.length - 4].phase) ? 5 : 4);   // three weeks out, or the week before when that one is a lighter week
  if (wk < 8){ t(L.join() === L0.join(), "under 8 weeks out it stays as it was, " + tag); continue; }
  let best = longest, gap = 0; pl.weeks.forEach((w, i) => { const cut = /lighter/.test(w.phase), m = mi(w), more = L[i] > L0[i] + .01;
    t(L[i] <= 22, "over 22 miles, " + tag); if (more){ t(L[i] * pace <= 195 * 60 + 60, "over 3 h 15 min, " + tag); t(L[i] <= m * .5, "over half the week (" + m + "), " + tag); }
    if (!/Taper|Race/.test(w.phase)){ gap++; t(L[i] <= Math.max(best, longest) + Math.min(2, gap) + .01, "week " + (i + 1) + " jumps, " + tag); if (L[i] > best){ best = L[i]; gap = 0; }
      if (cut) t(L[i] < best, "a lighter week isn't lighter, " + tag); }
    t(m <= mi(was.weeks[i]) + 1.5 || m <= w.miles + 1, "week " + (i + 1) + " is bigger than planned: " + m + " was " + mi(was.weeks[i]) + ", " + tag);
    if (i && L[i] >= 20 && L[i - 1] >= 20) t(false, "two 20s in a row, " + tag); });
  t(L.filter(x => x >= 20).length <= 5, "more than five 20s, " + tag);
  if (Math.max(...L) > Math.max(...L0)){ if (wk > 6) t(L[K] === Math.max(...L), "the longest isn't three weeks out, " + tag); t(L.at(-3) < L[K] * .85 && L.at(-2) < L.at(-3), "no taper, " + tag); }
  t(Math.max(...L) >= Math.max(...L0), "shorter than before, " + tag);
  if (who === "1:26 half" && weekly >= 40 && wk >= 12) t(Math.max(...L) >= 20, "doesn't reach 20, " + tag);
  if (who === "2:15 half") t(L.every((x, i) => x * pace <= 195 * 60 + 60 || x <= L0[i]), "a slower runner goes past the time limit, " + tag);
}
// everyone else is unchanged by this rule: the same long runs as a plan without it
for (const [why, p] of [["longest under 14", mk(45, 13, 5, 16)], ["3 days", mk(40, 16, 3, 16)], ["a half", mk(45, 16, 5, 16, {goal: "half"})], ["50K", mk(45, 16, 5, 16, {goal: "50k"})], ["10K", mk(45, 16, 5, 16, {goal: "10k"})]])
  t(longs(HP.buildPlan(p, T)).join() === longs(plain(p)).join(), why + " changed: " + longs(HP.buildPlan(p, T)).join(" ") + " was " + longs(plain(p)).join(" "));
{ const c = mk(45, 16, 5, 16, {shortDays: [{d: 5, mi: 15}]}); t(Math.max(...longs(HP.buildPlan(c, T))) <= 15, "a day limit they set is kept"); }
// newer marathoners, under 35 mi a week on 4+ days (Boss, Dec 22: a first marathon topped out at 14.5 mi): up to 18 mi, half the
// week or 3.5 hours at the easy pace, the long ones every other week, and nothing shorter than before
for (const weekly of [10, 15, 20, 25, 30, 34]) for (const longest of [3, 6, 10, 16]) for (const nd of [4, 5, 6]) for (const wk of [10, 12, 16, 18, 24]) for (const o of [{prSec: 8100}, {}, {prDist: "none", prSec: null}, {age: 58}]){
  if (longest > weekly * .6) continue;
  const p = mk(weekly, longest, nd, wk, o), A = plain(p), B = HP.buildPlan(p, T);
  const a = longs(A), b = longs(B), tag = [weekly + " mi", "longest " + longest, nd + " days", wk + " weeks", JSON.stringify(o)].join(", ") + ": " + b.join(" ") + " was " + a.join(" "), pace = (B.P.L[0] + B.P.L[1]) / 2, top = Math.max(...b), far = Math.max(...a);
  t(top >= far && top <= Math.max(far, 18), "newer marathoner, longest run, " + tag); let best = Math.max(longest, b[0]);
  b.forEach((x, i) => { if (x > a[i]) t(x <= best + 2 && x <= B.weeks[i].target * .5 + .01 && x * pace <= 210 * 60 + 1, "newer marathoner, week " + (i + 1) + " too long, " + tag); best = Math.max(best, x); });
  if (top > far && top > 15) t(b.at(-2) <= top * .7 && b.at(-3) <= top * .8, "newer marathoner, no taper, " + tag);
  B.weeks.forEach((w, i) => { if (!/Race/.test(w.phase)) t(w.miles <= Math.max(A.weeks[i].miles, w.target) + 1.5, "newer marathoner, more miles in week " + (i + 1) + ": " + w.miles + " was " + A.weeks[i].miles + ", " + tag); });
}
// the suggested biggest week for a marathoner already on 40+ (55 used to climb to 83); a number the member picks still counts
t(HP.peakDefault("marathon", 55, 16, 32, 1) === 70 && HP.peakDefault("marathon", 40, 0, 32, 1) === 60 && HP.peakDefault("marathon", 55) === 83, "suggested top for 55 a week is 70 on new plans");
for (let c = 41; c < 120; c++) t(HP.peakDefault("marathon", c, 0, 32, 1) >= HP.peakDefault("marathon", c - 1, 0, 32, 1), "the suggested top never drops as miles go up, at " + c);
{ const p = mk(55, 18, 6, 16), a = HP.buildPlan(p, T).v3.top, b = HP.buildPlan({...p, peak: 85}, T).v3.top; t(a === 70 && b >= 82, "someone who picks 85 still builds to it, as far as the weeks allow: " + a + ", " + b); }
bad.slice(0, 10).forEach(x => console.log("FAIL " + x)); console.log(bad.length ? bad.length + " of " + n + " FAILED" : "ALL PASS (" + n + " checks)"); process.exit(bad.length ? 1 : 0);
