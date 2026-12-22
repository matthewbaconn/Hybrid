// Rides and swims: the steps add up to the title (Dec 21, 2026, Build 11). New plans (p.pv 4) only; made-up members.
// A "1 h" bike interval ride listed 85 minutes of steps and a "650 yd" technique swim listed 1,200 yd.
//   1 every ride whose steps are all timed, and every swim, adds up to its title exactly (rest counts between reps, not after the last)
//   2 a ride's title and its planned minutes say the same
//   3 the same after a ride or swim steps up or down from how the last one went (adaptMulti)
//   4 pv 3 plans don't get the new steps
// Run: node tests/plan_steps_add_up.mjs [path to another plan.js]
const file = process.argv[2]; await import(file ? new URL(file, "file://" + process.cwd() + "/").href : "../plan.js");
const HP = globalThis.HP, mon = "2026-12-21", add = HP.addDays; let bad = 0, n = 0;
const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) bad++; };
const LV = {new: {weekly: 0, longest: 0, lifts: 1, fitLevel: "new", swimLevel: "new", longRide: 5}, some: {weekly: 15, longest: 6, lifts: 2, fitLevel: "some", swimLevel: "ok", longRide: 25},
  regular: {weekly: 30, longest: 13, lifts: 2, fitLevel: "regular", swimLevel: "strong", longRide: 60}};
const GOALS = [["tri_sprint"], ["tri_olympic"], ["tri_half"], ["tri_full"], ["swim", {swimEvent: "1500"}], ["swim", {swimEvent: "5000"}], ["swim", {swimEvent: "10000"}], ["bike", {bikeEvent: "31"}], ["bike", {bikeEvent: "62"}], ["bike", {bikeEvent: "100"}]];
const DAYS = [[1, 3, 5], [1, 3, 5, 6], [0, 1, 2, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6]];
const titleMin = x => { const m = / · (?:(\d+) h)?\s*(?:(\d+) min)?$/.exec(x); return m && (m[1] || m[2]) ? (+m[1] || 0) * 60 + (+m[2] || 0) : null; };
const S = s => s.steps.map(x => String(Array.isArray(x) ? x[0] : x)), text = s => s.title + " = " + S(s).join(" | ");
// minutes a ride's lines take; null when a line has no time of its own (a steady ride)
const rideSum = s => { let sum = 0; for (const L of S(s)){ let m;
  if ((m = /^(\d+) × (\d+) (min|s)\b.*?, (?:(\d+) min easy|(equal easy))/.exec(L))){ const on = +m[2] / (m[3] === "s" ? 60 : 1), off = m[4] ? +m[4] : on; sum += m[1] * on + (m[1] - 1) * off; }
  else if ((m = /^(?:Warm up |Cool down )?(\d+) min\b/.exec(L))) sum += +m[1]; else return null; } return sum; };
const swimSum = s => S(s).reduce((a, L) => { const m = /^(\d+) × (\d+)\b/.exec(L) || /^(?:Warm up |Cool down |Continuous )?()(\d+)\b/.exec(L); return a + (m ? (+m[1] || 1) * +m[2] : NaN); }, 0);
const TIMED = /^(Bike intervals|Endurance ride|Cadence ride|Tempo ride)/;
const check = s => { if (s.type === "swim" && s.yd){ const y = +/ · ([\d,]+) yd$/.exec(s.title)[1].replace(/,/g, ""); return y === s.yd && swimSum(s) === y ? null : text(s) + " (adds up to " + swimSum(s) + ")"; }
  if (s.type !== "bike") return null; const m = titleMin(s.title), sum = rideSum(s);
  if (m !== s.min) return text(s) + " (planned " + s.min + " min)"; if (TIMED.test(s.title) && sum !== m) return text(s) + " (adds up to " + sum + ")";
  const mid = /^Middle (\d+) min/.exec(S(s)[1] || ""); return mid && +mid[1] > m / 2 ? text(s) : null; };
const odd = s => /undefined|NaN|\b0 ×|\b1 ×|-\d+ ×|Infinity/.test(text(s)) ? text(s) : null;

const prof = (goal, o, lv, wk, hours, days, x) => ({name: "T", goal, ...LV[lv], liftExp: "Some", hours, days, longDay: days[days.length - 2], age: 35, sex: "f", weight: 150, height: 66, start: mon, built: mon, pv: 4, raceDate: add(mon, wk * 7 - 2), ...o, ...x});
const all = pl => pl.weeks.flatMap(w => w.days.flatMap(d => d.sessions.map((s, i) => ({s, i, date: d.date}))));
let plans = 0, stepped = 0; const old = [];
for (const [goal, o] of GOALS){ const off = new Set(), weird = new Set(), offA = new Set(); let count = 0, steppedHere = 0;
  for (const lv of Object.keys(LV)) for (const wk of [4, 8, 16, 24]) for (const hours of [3, 6, 10, 15]) for (const days of DAYS){
    const p = prof(goal, o, lv, wk, hours, days), pl = HP.buildPlan(p, mon), xs = all(pl).filter(x => x.s.type === "bike" || x.s.type === "swim"); plans++;
    xs.forEach(({s}) => { count++; const c = check(s), w = odd(s); if (c) off.add(c); if (w) weird.add(w); });
    if (hours !== 6 || days.length < 4) continue;
    // 3 one of each sport done far too hard, or far too easy, every other week
    for (const rpe of [10, 1]) for (let w = 0; w < pl.weeks.length - 1; w += 2) for (const twice of [false, true]){
      const today = add(mon, w * 7 + 8), done = ["bike", "swim"].flatMap(k => xs.filter(x => x.s.type === k && x.date < today).slice(twice ? -2 : -1));
      const b = HP.applyAuto(HP.buildPlan(p, mon), done.map(x => ({id: x.date + x.i, date: x.date, type: x.s.type, minutes: x.s.min, mi: 0, rpe})), today);
      all(b).forEach(({s}) => { if (!s.adj) return; steppedHere++; const c = check(s) || odd(s); if (c) offA.add(s.was + " -> " + c); }); }
  }
  stepped += steppedHere;
  const tag = goal + (o ? " " + Object.values(o)[0] : "") + ": ";
  t(!off.size, tag + "every ride and swim adds up to its title (" + count + ")", off.size + " kinds, e.g. " + [...off].slice(0, 3).join(" // "));
  t(!weird.size, tag + "no empty or single-rep sets", [...weird].slice(0, 3).join(" // "));
  if (steppedHere) t(!offA.size, tag + "still adds up after a step up or down (" + steppedHere + ")", offA.size + " kinds, e.g. " + [...offA].slice(0, 3).join(" // "));
}
t(stepped > 500, "steps up and down were really tried (" + stepped + " in " + plans + " plans)");
{ const xs = GOALS.flatMap(([g, o]) => all(HP.buildPlan(prof(g, o, "some", 16, 6, DAYS[2], {pv: 3}), mon)).map(x => x.s));
  t(xs.every(s => !s.mk) && xs.some(s => s.type === "bike" && /5 × 6 min hard/.test(text(s))), "pv 3 plans keep the steps they had"); }
console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed (" + plans + " plans)"); process.exit(bad ? 1 : 0);
