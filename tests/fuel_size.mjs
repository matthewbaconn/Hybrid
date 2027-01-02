// The extra food follows the size of the session (Dec 24, 2026). A beginner's 1.5 mile "long run" got the whole long-day target.
//   node tests/fuel_size.mjs
import "../plan.js";
const HP = globalThis.HP;
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const START = "2027-01-04", W = 165, base = {name: "T", age: 35, sex: "m", weight: W, weekly: 0, longest: 0, days: [1, 3, 5, 6], longDay: 6, lifts: 1, liftExp: "New", hours: 3, fitLevel: "new",
  swimLevel: "new", longRide: 5, built: START, start: START, pv: 4};
const plan = (goal, x = {}, wk = 16) => HP.buildPlan({...base, goal, raceDate: wk ? HP.addDays(START, wk * 7 - 2) : null, ...x}, START);
const run = (type, mi, x = {}) => ({type, title: type + " " + mi + " mi", mi, steps: [], ...x}), ride = (min, x = {}) => ({type: "bike", title: "Ride " + min, min, mi: 0, long: true, steps: [], ...x});
const on = (ss, x = {}, at = 3) => { const pl = plan("everyday", {cardio: "run", bodyGoal: "maintain", ...x}, 0), d = pl.weeks[at].days[2]; d.sessions = ss; return {pl, date: d.date, f: HP.fuel(pl, {}, [], d.date)}; };
const rest = on([]).f, F = (ss, x) => on(ss, x).f, up = f => f.cal - rest.cal;

// 1. short sessions add what they burn, long ones keep their fueling
for (const [name, s] of [["1.5 mi long run", run("long", 1.5)], ["3 mi long run", run("long", 3)], ["2 mi easy run", run("easy", 2)], ["20 min ride", ride(20)], ["2.5 mi workout", run("workout", 2.5)]]){
  const f = F([s]); t(up(f) > 0 && up(f) <= f.planned + 20 && f.carb > rest.carb, name + ": adds " + up(f) + " cal for a session that burns " + f.planned);
}
for (const [name, s] of [["10 mi long run", run("long", 10)], ["2 h 30 ride", ride(150)], ["marathon", run("race", 26.2, {event: true})]])
  t(F([s]).carb === Math.round(W * 2.7 / 5) * 5, name + ": the full long-day carbs");
const steps = [1.5, 3, 4, 5, 6, 7, 8, 10, 14].map(mi => F([run("long", mi)]));
t(steps.every((f, i) => !i || f.cal >= steps[i - 1].cal && f.carb >= steps[i - 1].carb), "a longer run never gets less food: " + steps.map(f => f.cal).join(", "));

// 2. losing weight: the cut eases by no more than a short run burns, and comes back in full for a long one
const lose = {bodyGoal: "lose", goalWeight: 150}, cut = mi => F([run("long", mi)], lose), off = F([], lose);
t(cut(1.5).cal - off.cal <= cut(1.5).planned + 10 && cut(1.5).cal >= off.cal, "cutting, 1.5 mi long run: the target rises by no more than it burns");
t(cut(10).deficit === Math.min(off.deficit, 250), "cutting, 10 mi long run: the cut is still 250 at most");

// 3. every plan: never under the rest day, protein never moves, the app's minimums hold
let n = 0, low = [], over = [];
for (const [goal, x, wk] of [["5k"], ["half"], ["marathon"], ["fitness"], ["hyrox"], ["tri_sprint"], ["tri_half"], ["bike", {bikeEvent: "62"}], ["swim", {swimEvent: "1500"}], ["everyday", {cardio: "run"}, 0]])
  for (const body of [{bodyGoal: "maintain"}, lose, {bodyGoal: "gain", goalWeight: 175}, {bodyGoal: "lose", sex: "f", weight: 120, goalWeight: 112, heightIn: 62, daily: "sit"}]){
    const pl = plan(goal, {...x, ...body}, wk), w = pl.profile.weight;
    for (const d of pl.weeks.flatMap(q => q.days)) for (const f of [HP.fuel(pl, {}, [], d.date), HP.fuelFree(pl, {}, d.date, [])]){
      n++; const min = d.sessions.reduce((a, s) => a + (s.type === "lift" ? 0 : Math.max(HP.sessionMinutes(pl, s), s.min || (s.mi || 0) * 10)), 0);
      if (f.fat < 45 || f.carb < 100 || f.cal < (f.bmr || w * 10.5) - 10 || f.cut && f.cal < Math.min(1500, f.maint) - 10) low.push(goal + " " + d.date);
      const floor = Math.max(f.base, f.pro * 4 + f.fat * 9 + w * 1.4 * 4);
      if (!f.cut && f.load !== "load" && min <= 45 && f.cal > floor + f.planned + 30) over.push(goal + " " + d.date + " " + f.cal + " vs " + Math.round(floor + f.planned));
    } }
t(!low.length, n + " days: never under the app's minimums " + low.slice(0, 3)); t(!over.length, "no short day adds more than it burns " + over.slice(0, 3));

// 4. days before the switch keep the numbers members saw
const old = "2026-12-24", pl = HP.buildPlan({...base, goal: "everyday", cardio: "run", bodyGoal: "maintain", built: "2026-12-21", start: "2026-12-21"}, "2026-12-21"), d = pl.weeks[0].days.find(q => q.date === old); d.sessions = [run("long", 1.5)];
t(HP.fuel(pl, {}, [], old).carb === Math.round(W * 2.7 / 5) * 5, "a day before the switch keeps its old target");
console.log(bad ? "fuel_size: " + bad + " FAILED" : "fuel_size: all good");
export default bad;
if (process.argv[1] && process.argv[1].endsWith("fuel_size.mjs")) process.exit(bad ? 1 : 0);
