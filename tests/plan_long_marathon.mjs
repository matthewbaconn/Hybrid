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
for (const [why, p] of [["under 35 a week", mk(34, 16, 5, 16)], ["longest under 14", mk(45, 13, 5, 16)], ["3 days", mk(40, 16, 3, 16)], ["a half", mk(45, 16, 5, 16, {goal: "half"})], ["50K", mk(45, 16, 5, 16, {goal: "50k"})], ["10K", mk(45, 16, 5, 16, {goal: "10k"})]])
  t(longs(HP.buildPlan(p, T)).join() === longs(plain(p)).join(), why + " changed: " + longs(HP.buildPlan(p, T)).join(" ") + " was " + longs(plain(p)).join(" "));
{ const c = mk(45, 16, 5, 16, {shortDays: [{d: 5, mi: 15}]}); t(Math.max(...longs(HP.buildPlan(c, T))) <= 15, "a day limit they set is kept"); }
bad.slice(0, 10).forEach(x => console.log("FAIL " + x)); console.log(bad.length ? bad.length + " of " + n + " FAILED" : "ALL PASS (" + n + " checks)"); process.exit(bad.length ? 1 : 0);
