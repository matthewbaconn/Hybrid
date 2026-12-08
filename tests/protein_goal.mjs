// Protein for big weight-loss goals (Dec 7, 2026). Protein was 0.9 g per lb of current weight (1.0 when gaining), which
// overshoots for someone with a lot to lose. Now a member losing weight whose goal weight is more than 15% below their
// current weight gets 1.0 g per lb of GOAL weight. Everyone else is exactly as before. Checks:
//   - the app's math (HP.fuel): big loss uses goal weight and says why; small loss, maintain, gain and race plans unchanged
//   - the new number is never higher than the old one, and calories, carbs and fat are worked out the same way
//   - the stored profile is never changed by the calculation
//   - the website calorie calculator uses the same rule, and the coach's instructions and the app say it
//   node tests/protein_goal.mjs
import fs from "node:fs"; import path from "node:path";
import "../plan.js";
const HP = globalThis.HP, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const r5 = x => Math.round(x / 5) * 5;
const today = "2026-12-07";
const prof = (weight, goalWeight, bodyGoal, extra = {}) => ({name: "T", goal: "everyday", bodyGoal, weight, goalWeight, fitLevel: "some", cardio: "walk", lifts: 3, liftExp: "Some",
  days: [0, 1, 3, 5], longDay: 5, age: 35, sex: "m", heightIn: 70, daily: "some", ...extra});
const fuelOf = (p, weights = {}) => { const plan = HP.buildPlan(p, today); return HP.fuel(plan, weights, [], today); };
// the old protein rule, word for word
const oldPro = (W, gaining) => r5(W * (gaining ? 1 : .9));

// 300 -> 200 (a lot to lose): 200 g, not 270
const big = prof(300, 200, "lose"), before = JSON.stringify(big), fb = fuelOf(big);
t(fb.pro === 200 && fb.proGoal === true, "300 lb aiming for 200: 200 g (was " + oldPro(300) + ")");
t(fb.proWhy === "Protein is based on your goal weight, since you're losing a lot.", "300 -> 200: the why line");
t(JSON.stringify(big) === before, "the profile itself is not changed");
// 300 -> 250 (16.7% below): goal weight
const f250 = fuelOf(prof(300, 250, "lose"));
t(f250.pro === 250 && f250.proGoal, "300 -> 250 (more than 15%): 250 g (was 270)");
// 180 -> 170 (5.6% below): unchanged
const small = fuelOf(prof(180, 170, "lose"));
t(small.pro === oldPro(180) && small.pro === 160 && !small.proGoal && small.proWhy === "", "180 -> 170: 160 g, unchanged, no why line");
// right at the line: 200 -> 170 is exactly 15% below, so it stays on body weight
const edge = fuelOf(prof(200, 170, "lose"));
t(edge.pro === oldPro(200) && !edge.proGoal, "200 -> 170 (exactly 15%): unchanged");
const past = fuelOf(prof(200, 169, "lose"));
t(past.pro === 170 && past.proGoal, "200 -> 169 (just over 15%): 170 g of goal weight");
// maintain and gain: unchanged
const mt = fuelOf(prof(220, null, "maintain"));
t(mt.pro === oldPro(220) && !mt.proGoal, "maintain: unchanged");
const gn = fuelOf(prof(150, 175, "gain"));
t(gn.gain && gn.pro === oldPro(150, true) && !gn.proGoal, "gaining: 1 g per lb of current weight, unchanged");
const gnBig = fuelOf(prof(250, 200, "gain"));   // odd data: a "gain" goal below current weight never uses the goal weight
t(gnBig.pro === oldPro(250) && !gnBig.proGoal, "a gain goal never switches to goal weight");
// a race plan with a goal weight far below (bodyGoal unset): treated as losing, like the calorie deficit is
const race = HP.buildPlan({name: "R", goal: "half", raceDate: "2027-03-07", weekly: 20, longest: 8, prDist: "none", easyPace: 600, lifts: 2, liftExp: "Some",
  days: [0, 2, 4, 6], longDay: 6, weight: 260, goalWeight: 215, age: 30, sex: "f", heightIn: 66}, today);
const fr = HP.fuel(race, {}, [], today);
t(fr.cut && fr.pro === 215 && fr.proGoal, "half-marathon plan, 260 -> 215 while cutting: 215 g");
// logged weight is what counts: a member who has come down to 230 with a goal of 200 (13% below) is back on body weight
const near = fuelOf(prof(300, 200, "lose"), {[HP.addDays(today, -1)]: 230, [today]: 230});
t(near.pro === oldPro(230) && !near.proGoal, "after losing down to 230 (goal 200, 13% below): back to 0.9 g per lb");
// reached the goal: maintenance, unchanged rule
const at = fuelOf(prof(200, 200.2, "lose"));
t(!at.proGoal && at.pro === oldPro(200), "at goal weight: unchanged");
// never higher than before, carbs follow the same formula
let worse = 0;
for (let W = 120; W <= 400; W += 7) for (let g = 90; g < W; g += 9){ const f = fuelOf(prof(W, g, "lose")); if (f.pro > oldPro(W)) worse++;
  if (f.carb !== r5(Math.max(100, (f.cal - f.pro * 4 - f.fat * 9) / 4)) || f.fat !== r5(Math.max(55, W * .3))) worse++; }
t(worse === 0, "for every weight and goal: never more protein than before, fat and carbs from the same formula");
t(HP.PRO_BIG_LOSS === .85 && typeof HP.proteinBase === "function", "the rule is one shared helper (HP.proteinBase, 15%)");

// the app shows the why line under the macros
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
t(/f\.proGoal \? '<p class="fine">' \+ esc\(f\.proWhy\)/.test(html), "app: Fuel today shows the why line when protein comes from goal weight");
// the coach's instructions say the same rule, and the coach is told which basis applies
const w = fs.readFileSync(path.join(root, "api/worker.js"), "utf8");
t(/1\.0 g per pound of goal weight/.test(w) && /protein_basis: f\.proGoal \? "goal weight" : "body weight"/.test(w), "coach: instructions and data say goal weight for big losses");
// the website calculator: same rule (its own copy of the math)
const site = fs.readFileSync(path.join(root, "home/calorie-calculator-for-runners.html"), "utf8");
const src = site.match(/function targets\(o, trainOn, hardOn\)\{[\s\S]*?\n  \}\n/)[0];
const targets = new Function("r5", "MUL", "SEX", src + "; return targets;")(r5, {sit: 1.2, some: 1.35, feet: 1.5}, {m: 5, f: -161, u: -78});
const o = (lb, goal, gw) => ({sex: "m", age: 35, inch: 70, lb, day: "some", goal, mi: 0, lift: 0, cardio: 0, gw});
t(targets(o(300, "lose", 200), true, false).pro === 200, "website: 300 -> 200 gives 200 g");
t(targets(o(180, "lose", 170), true, false).pro === 160, "website: 180 -> 170 gives 160 g, unchanged");
t(targets(o(300, "lose", NaN), true, false).pro === 270, "website: no goal weight entered, unchanged");
t(targets(o(150, "gain", 120), true, false).pro === 150 && targets(o(220, "maintain", 150), true, false).pro === 200, "website: gain and maintain unchanged");
t(/id="gw"/.test(site) && /\$\("gwrow"\)\.hidden = o\.goal !== "lose"/.test(site), "website: goal weight box shows only for Lose weight");

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
