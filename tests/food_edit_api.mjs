// Changing a logged food (Jan 1, 2027; a member couldn't edit what they had logged). The real API on a throwaway database:
// only the member's own food, only what was sent, the same limits as logging.  Run: node tests/food_edit_api.mjs
import {kit} from "./path_kit.mjs";
const {t, req, anon, rows, end} = await kit({api: true}), date = "2027-01-01";
const made = await req("POST", "/api/food", {date, meal: "Lunch", items: [{name: "Rice", cal: 200, protein: 4, carbs: 45, fat: 1}, {name: "Beans", cal: 120, protein: 8, carbs: 20, fat: 1}]});
const id = made.items[0].id, put = (x, i = id) => req("PUT", "/api/food/" + i, x), row = (i = id) => rows("food", "AND id = ?", i)[0], start = JSON.stringify(row());
let r = await put({cal: 300}); t(r.s === 200 && r.item.cal === 300 && row().cal === 300 && row().name === "Rice" && row().protein === 4 && row().meal === "Lunch", "only what was sent changes", r);
r = await put({name: "  Brown rice ", cal: 250, protein: 5, carbs: 50, fat: 2, meal: "Dinner", date: "2026-12-31"});
t(r.s === 200 && JSON.stringify(r.item) === JSON.stringify({id, date: "2026-12-31", meal: "Dinner", name: "Brown rice", cal: 250, protein: 5, carbs: 50, fat: 2}), "name, numbers, meal and day", r);
t(row(made.items[1].id).name === "Beans" && row(made.items[1].id).date === date, "the food logged with it stays as it was");
t(row().created === JSON.parse(start).created, "when it was logged stays");
r = await put({cal: 0}); t(r.s === 200 && row().cal === 0, "0 calories is fine (water, black coffee)", r);
const now = JSON.stringify(row());
for (const [x, word] of [[{cal: 12000}, "calories"], [{protein: 4500}, "protein"], [{carbs: 4500}, "carbs"], [{fat: 4500}, "fat"], [{cal: -5}, "numbers"], [{cal: "abc"}, "numbers"], [{cal: null}, "numbers"], [{name: "  "}, "name"], [{meal: "Brunch"}, ""], [{date: "tomorrow"}, ""], [{}, "Nothing"], [{user_id: "x", id: "y"}, "Nothing"]]){
  r = await put(x); t(r.s === 400 && r.error.includes(word) && JSON.stringify(row()) === now, JSON.stringify(x) + " is refused and changes nothing", r); }
const other = await anon("POST", "/api/signup", {email: "sam@new.test", password: "Practice-run-1!", name: "Sam", agree: true});
r = await anon("PUT", "/api/food/" + id, {cal: 999}, other.token); t(r.s === 410 && JSON.stringify(row()) === now, "someone else's food can't be changed", r);
r = await anon("PUT", "/api/food/" + id, {cal: 999}); t(r.s === 401 && JSON.stringify(row()) === now, "nor without signing in", r);
await req("DELETE", "/api/food/" + id); r = await put({cal: 100}); t(r.s === 410 && !row() && /already deleted/.test(r.error), "a deleted food says so, and doesn't come back", r);
end();
