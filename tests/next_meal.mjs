// The next meal's size, worked out from what was already eaten (Dec 23, 2026, Build 13; HP.nextMeal). Never tells anyone to skip a
// meal, never a giant dinner because lunch wasn't logged, and the grams always fit the calories.
// Run: node tests/next_meal.mjs
await import("../plan.js"); const HP = globalThis.HP;
let bad = 0, n = 0; const ok = (c, m, d) => { n++; if (!c){ bad++; console.log("FAIL next meal: " + m + " " + JSON.stringify(d)); } };
const D = "2026-12-21", ago = k => HP.addDays ? HP.addDays(D, -k) : new Date(Date.parse(D + "T12:00:00Z") - k * 864e5).toISOString().slice(0, 10);
const T = {cal: 2200, pro: 140, carb: 260}, x = (meal, cal, protein, carbs) => ({meal, cal, protein: protein ?? Math.round(cal * .06), carbs: carbs ?? Math.round(cal * .12)});
const at = (hour, list, past, t) => HP.nextMeal(t || T, {...(past || {}), [D]: list}, D, hour);
const days = (ms, k = 5) => Object.fromEntries([...Array(k)].map((_, i) => [ago(i + 1), ms.map(m => x(m, 600))]));
let v = at(8, []); ok(v.meal === "Breakfast" && v.why === "first" && v.cal === 550, "a fresh morning is a usual breakfast", v);
v = at(17, [x("Breakfast", 550), x("Lunch", 660)]); ok(v.meal === "Dinner" && v.why === "even" && v.cal === 750, "a usual day leaves a usual dinner", v);
v = at(17, [x("Breakfast", 550), x("Lunch", 900)]); ok(v.why === "smaller" && v.cal < 750 && v.cal >= 450, "a big lunch makes dinner smaller", v);
v = at(17, [x("Breakfast", 350), x("Lunch", 400)]); ok(v.why === "bigger" && v.cal > 850 && v.cal <= 1150, "light meals make dinner bigger", v);
v = at(17, [x("Breakfast", 900), x("Lunch", 1600)]); ok(v.why === "full" && v.cal === 450 && v.pro >= 20, "past the target still means dinner", v);
v = at(18, []); ok(v.meal === "Dinner" && v.cal === 750 && v.missed.join() === "Breakfast,Lunch", "nothing logged all day is a usual dinner, not a day's food", v);
v = at(17, [x("Breakfast", 550)]); ok(v.why === "missed" && v.cal === 750 && v.missed.join() === "Lunch", "an unlogged lunch counts as eaten", v);
v = at(8, [], days(["Lunch", "Dinner"])); ok(v.meal === "Lunch" && !v.missed.length && v.cal > 700, "someone who never logs breakfast goes straight to a larger lunch", v);
v = at(8, [], days(["Lunch", "Dinner"], 2)); ok(v.meal === "Breakfast", "two days isn't a habit", v);
v = at(8, [], days(["Dinner"])); ok(v.meal === "Breakfast", "days with one meal logged say nothing about habits", v);
v = at(9, [x("Breakfast", 5)]); ok(v.meal === "Breakfast", "a black coffee isn't breakfast", v);
v = at(12, [x("Breakfast", 550), x("Lunch", 660)]); ok(v.meal === "Dinner", "after an early lunch the next meal is dinner", v);
v = at(9, [x("Lunch", 660)]); ok(v.meal === "Dinner" && v.missed.join() === "Breakfast", "never goes back to a meal before one already logged", v);
v = at(20, [x("Breakfast", 550), x("Lunch", 660), x("Dinner", 700)]); ok(v.meal === "Snack" && v.cal >= 150 && v.cal <= 400, "after dinner, a snack if there's room", v);
ok(at(20, [x("Breakfast", 600), x("Lunch", 700), x("Dinner", 850)]) === null, "after a full day it says nothing"); ok(at(2, [x("Dinner", 300)]) === null, "nothing at 2 AM"); ok(at(23, []) === null, "no snack advice on an empty day");
ok(HP.nextMeal(null, {}, D, 12) === null && HP.nextMeal({cal: 0}, {}, D, 12) === null, "no target, no row");
v = at(17, [x("Breakfast", 550, 90), x("Lunch", 660, 90)]); ok(v.pro > 0 && v.pro <= 30, "protein already covered asks for less", v);
// every kind of target, hour and day so far
for (const t of [{cal: 1400, pro: 100, carb: 130}, T, {cal: 1700, pro: 120, carb: 170}, {cal: 3400, pro: 170, carb: 470}, {cal: 4200, pro: 170, carb: 720}])
  for (let h = 0; h < 24; h++) for (const b of [0, 30, 250, 900]) for (const l of [0, 400, 1500]) for (const d of [0, 700]) for (const s of [0, 300]) for (const past of [null, days(["Lunch", "Dinner"]), days(["Breakfast", "Dinner"]), days(["Breakfast", "Lunch", "Dinner"])]) for (const pr of [0, .06, .15]){
    const L = [["Breakfast", b], ["Lunch", l], ["Dinner", d], ["Snack", s]].filter(q => q[1]).map(q => x(q[0], q[1], q[1] * pr)), r = at(h, L, past, t); if (!r) continue; const o = [t.cal, h, b, l, d, s, pr, r];
    ok([r.cal, r.pro, r.carb].every(q => Number.isFinite(q) && q >= 0) && r.pro * 4 + r.carb * 4 <= r.cal + 45, "grams fit the calories", o);
    ok(r.meal === "Snack" ? r.cal <= 400 : r.cal >= t.cal * .25 * .6 - 25 && r.cal <= Math.min(t.cal / 2, 1800) + 25, "a sensible size", o);
    ok(!L.some(q => q.meal === r.meal && q.cal >= 50) || r.meal === "Snack", "never a meal they've had", o);
  }
if (!bad) console.log("all " + n + " next meal checks passed"); export default bad; if (process.argv[1] && process.argv[1].endsWith("next_meal.mjs")) process.exit(bad ? 1 : 0);
