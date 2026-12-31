// Food saved by numbers (Dec 30, 2026): a slip gets a message instead of being saved as it is or as 0, and the same save sent twice
// (the reply was lost) adds the food once. The real API on a throwaway database.  Run: node tests/food_numbers.mjs
import {kit} from "./path_kit.mjs";
const {t, req, rows, end} = await kit({api: true}), date = "2027-01-01";
const add = (x, more = {}) => req("POST", "/api/food", {date, meal: "Lunch", items: [].concat(x).map(y => ({name: "Rice", cal: 200, protein: 4, carbs: 45, fat: 0, ...y})), ...more}), n = () => rows("food").length;
let r = await add({}); t(r.s === 200 && r.items[0].cal === 200 && n() === 1, "a normal food is saved", r);
for (const [x, word] of [[{cal: 99999999}, "calories"], [{cal: 20000}, "calories"], [{cal: 12000}, "calories"], [{protein: 4500}, "protein"], [{carbs: 4500}, "carbs"], [{fat: 4500}, "fat"]]){
  r = await add(x); t(r.s === 400 && r.error.includes(word) && n() === 1, JSON.stringify(x) + " is refused with a message about the " + word, r); }
r = await add([{}, {cal: 50000}]); t(r.s === 400 && n() === 1, "one bad number in a meal saves none of it, so it can be sent again whole", r);
r = await add({cal: 4200, protein: 210, carbs: 420, fat: 180}); t(r.s === 200 && n() === 2, "a very big meal is still fine", r);
const a = await add([{name: "Eggs"}, {name: "Toast"}], {cid: "onesave123"}), b = await add([{name: "Eggs"}, {name: "Toast"}], {cid: "onesave123"});
t(a.s === 200 && b.s === 200 && n() === 4 && JSON.stringify(a.items) === JSON.stringify(b.items), "the same save sent twice adds the food once, with the same answer", [a, b, n()]);
r = await add([{name: "Eggs"}, {name: "Toast"}], {cid: "othersave1"}); t(n() === 6, "eating the same again later is a new save", n());
await add({name: "Eggs"}); await add({name: "Eggs"}); t(n() === 8, "without an id (the installed app) every save counts, as before", n());
end();
