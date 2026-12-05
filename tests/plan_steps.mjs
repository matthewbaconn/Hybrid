// Every run step in a built plan has a real, positive distance, and a long run's parts add up to the run
// (Dec 5: low-mileage marathon plans showed "Easy -1 mi, then last 4 mi at marathon pace").
//   node tests/plan_steps.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0, n = 0;
const fails = [];
const today = "2026-12-05";
const GOALS = ["5k", "10k", "half", "marathon", "50k", "fitness", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike", "everyday"];
const DAYS = {3: [1, 3, 6], 4: [1, 3, 5, 6], 5: [0, 1, 3, 5, 6], 6: [0, 1, 2, 3, 5, 6]};
const RUN = ["long", "easy", "workout"];
for (const goal of GOALS) for (const weekly of [5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60]) for (const nd of [3, 4, 5, 6]) for (const lifts of [0, 2, 4])
  for (const wk of [3, 6, 10, 16, 24, 30]) for (const pv of [1, 2]) {
    const p = {goal, raceDate: goal === "fitness" || goal === "everyday" ? null : HP.addDays(today, wk * 7 - 1), days: DAYS[nd], longDay: 6, weekly,
      longest: Math.max(3, Math.round(weekly * .3)), lifts, hours: 5, cardio: "run", pv};
    let pl;
    try { pl = HP.buildPlan(p, today); } catch (e) { fails.push(goal + " " + weekly + "mi " + nd + "d: threw " + e.message); continue; }
    for (const w of pl.weeks) for (const d of w.days) for (const s of d.sessions) {
      n++;
      const where = goal + " " + weekly + "mi/wk " + nd + " days " + lifts + " lifts " + wk + " wk out pv" + pv + ", " + d.date + " " + s.title + ": ";
      const nums = (s.steps || []).filter(x => Array.isArray(x) && x[1] != null);
      for (const st of nums) if (!(typeof st[1] === "number" && isFinite(st[1]) && st[1] > 0) || /-\d|NaN|undefined/.test(st[0])) fails.push(where + JSON.stringify(st));
      if (RUN.includes(s.type) && nums.length && !(s.mi > 0)) fails.push(where + "run distance " + s.mi);
      if (s.type === "long" && nums.length) {
        const sum = nums.reduce((a, x) => a + x[1], 0);
        if (Math.abs(sum - s.mi) > 0.1) fails.push(where + "parts sum to " + sum + ", run is " + s.mi);
      }
    }
  }
const uniq = [...new Set(fails)];
uniq.slice(0, process.env.ALL ? 1e9 : 25).forEach(f => console.log("FAIL " + f));
if (uniq.length) { console.log(uniq.length + " bad steps in " + n + " sessions"); process.exit(1); }
console.log("ok   " + n + " sessions: every step distance is positive and every long run's parts add up");
