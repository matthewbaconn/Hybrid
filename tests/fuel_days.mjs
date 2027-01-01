// Food targets follow the training day on every plan (Dec 21, 2026), carb loading before long races, and one in-race carb number.
//   node tests/fuel_days.mjs            checks
//   node tests/fuel_days.mjs --table    also prints the target tables used in the pull request
import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
import "../plan.js";
const HP = globalThis.HP, root = fileURLToPath(new URL("../", import.meta.url));
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const START = "2027-01-04", W = 165, KG = W / 2.2046;
const base = {name: "T", age: 35, sex: "m", weight: W, weekly: 20, longest: 8, days: [0, 1, 2, 4, 5, 6], longDay: 5, lifts: 2, liftExp: "Some", hours: 8, fitLevel: "some",
  swimLevel: "ok", longRide: 40, built: START, start: START, pv: 4};
const plan = (goal, x = {}, wk = 16) => HP.buildPlan({...base, goal, raceDate: wk ? HP.addDays(START, wk * 7 - 2) : null, ...x}, START);
const F = (pl, d, acts = [], weights = {}) => HP.fuel(pl, weights, acts, d);
// a day made of given sessions, dropped into a real plan
const withDay = (sessions, x = {}, goal = "everyday") => { const pl = plan(goal, {cardio: "bike", bodyGoal: "maintain", ...x}, 0), d = pl.weeks[3].days[2]; d.sessions = sessions; return F(pl, d.date); };
const ses = (type, min, x = {}) => ({type, title: type + " " + min, min, mi: 0, steps: [], ...x});

const KINDS = [["70.3", "tri_half", {}], ["full tri", "tri_full", {}], ["HYROX", "hyrox", {}], ["century", "bike", {bikeEvent: "100"}], ["10K swim", "swim", {swimEvent: "10000"}],
  ["everyday", "everyday", {cardio: "bike", bodyGoal: "maintain"}, 0], ["strength", "everyday", {cardio: "walk", lifts: 4, bodyGoal: "gain"}, 0], ["marathon", "marathon", {}]];
const rank = {rest: 0, easy: 1, hard: 2, long: 3, huge: 4, load: 5};

// 1. every plan type follows the planned day
for (const [name, goal, x, wk] of KINDS){
  const pl = plan(goal, x, wk), days = pl.weeks.flatMap(w => w.days), f = days.map(d => ({d, f: F(pl, d.date)}));
  t(f.every(r => r.f.load in rank), name + ": every day has a training load");
  t(f.every(r => [r.f.cal, r.f.carb, r.f.fat, r.f.pro].every(Number.isFinite)), name + ": every target is a number");
  t(f.every(r => r.d.sessions.some(s => !s.skipped) ? r.f.load !== "rest" : r.f.load === "rest" || r.f.load === "load"), name + ": rest days are rest, training days aren't");
  const by = f.filter(r => r.f.load !== "load").sort((a, b) => rank[a.f.load] - rank[b.f.load]);
  t(by.every((r, i) => !i || r.f.carb >= by[i - 1].f.carb && r.f.cal >= by[i - 1].f.cal - 10), name + ": a bigger day never gets less food than a smaller one");
  if (!["everyday", "strength"].includes(name)){ const lo = Math.min(...f.map(r => r.f.carb)), hi = Math.max(...by.map(r => r.f.carb)); t(hi >= lo + 100, name + ": biggest day has 100+ g more carbs than a rest day (" + lo + " to " + hi + ")"); }
}
const L = (ss, x) => withDay(ss, x).load;
t(L([]) === "rest", "no session: rest");
t(L([ses("bike", 30, {long: true})]) === "easy", "a 30 min ride is an easy day even when it's the week's longest");
t(L([ses("lift", 50)]) === "easy" && L([ses("walk", 60)]) === "easy", "a lift or an hour's walk: easy");
t(L([ses("bike", 60, {title: "Bike intervals · 1 h"})]) === "hard", "bike intervals: hard");
t(L([ses("cardio", 90)]) === "hard", "90 min of your sport: hard");
t(L([ses("bike", 80), ses("swim", 35)]) === "hard", "two easy sessions that add up to nearly 2 hours: hard");
t(L([ses("bike", 155, {long: true})]) === "long", "2 h 35 ride: long");
t(L([ses("bike", 360, {long: true})]) === "huge", "6 h ride: the biggest day");
t(L([ses("bike", 360, {long: true, skipped: true})]) === "rest", "a skipped ride doesn't add food");
const r0 = withDay([]), r6 = withDay([ses("bike", 360, {long: true})]);
t(r6.carb >= r0.carb + 250 && r6.cal >= r0.cal + 900, "6 h ride day vs rest day: " + r6.cal + " cal / " + r6.carb + " g vs " + r0.cal + " / " + r0.carb);
t(r6.carb / KG >= 7.5 && r6.carb / KG <= 8.5, "6 h ride day is about 8 g per kg (" + (r6.carb / KG).toFixed(1) + ")");
const old = HP.fuel(plan("tri_half", {built: "2026-11-02", start: "2026-11-02", raceDate: "2027-02-20"}), {}, [], "2026-12-19");
t(old.load === null, "days before this release keep the targets members already saw");

// 2. losing weight: the cut stays every day (Matthew, Dec 18), carbs come out of fat
{ const pl = plan("tri_half", {goalWeight: 150, bodyGoal: "lose"}), w = pl.weeks[6];
  for (const d of w.days){ const f = F(pl, d.date), big = rank[f.load] >= 2;
    t(f.cut && f.deficit > 0 && f.cal <= f.maint && (!big || f.deficit <= 250), "cutting, " + f.load + " day: still a cut, " + (big ? "250 at most" : "full") + " (" + f.cal + " cal, " + f.carb + " g)"); }
  const rest = w.days.map(d => F(pl, d.date)).find(f => f.load === "rest"), long = w.days.map(d => F(pl, d.date)).find(f => f.load === "long" || f.load === "huge");
  t(long.carb > rest.carb && long.fat >= 45, "cutting: long day still gets more carbs than a rest day (" + long.carb + " vs " + rest.carb + " g)"); }

// 3. carb loading: the 3 days before a race of about 3.5 hours or more, or a marathon
const loadDays = (pl, race = pl.raceDate) => [3, 2, 1].map(k => F(pl, HP.addDays(race, -k)));
for (const [name, goal, x] of [["marathon", "marathon", {}], ["50K", "50k", {}], ["70.3", "tri_half", {}], ["full tri", "tri_full", {}], ["century", "bike", {bikeEvent: "100"}]]){
  const pl = plan(goal, x), f = loadDays(pl), g = f.map(z => z.carb / KG);
  t(f.every(z => z.load === "load"), name + ": the 3 days before are carb-load days");
  t(g[0] >= 6.5 && g[0] <= 7.5 && g[1] >= 8 && g[2] >= 8 && g.every(v => v <= 12), name + ": " + g.map(v => v.toFixed(1)).join(", ") + " g per kg");
  t(f.every((z, i) => /race/i.test(z.loadWhy) && z.loadWhy.length <= 140 && z.loadWhy.includes(i === 2 ? "tomorrow" : (3 - i) + " days")), name + ": a short plain note says why (\"" + f[2].loadWhy + "\")");
  t(F(pl, HP.addDays(pl.raceDate, -4)).load !== "load" && F(pl, pl.raceDate).load !== "load", name + ": not 4 days out, not on race day");
}
for (const [name, goal, x] of [["5K", "5k", {}], ["10K", "10k", {}], ["HYROX", "hyrox", {}], ["sprint tri", "tri_sprint", {}]]) t(loadDays(plan(goal, x)).every(z => z.load !== "load"), name + ": no carb load");
{ const lv = {beginner: {weekly: 5, hours: 4, fitLevel: "new"}, middle: {}, experienced: {weekly: 40, hours: 12, fitLevel: "regular"}};
  const c = Object.fromEntries(Object.entries(lv).map(([k, x]) => [k, loadDays(plan("marathon", x))[2].carb]));
  t(c.beginner < c.middle && c.middle < c.experienced, "carb load goes up with training: " + JSON.stringify(c));
  const heavy = loadDays(plan("marathon", {...lv.beginner, weight: 280}))[2], light = loadDays(plan("marathon", {...lv.beginner, weight: 110, sex: "f"}))[2];
  t(heavy.carb <= 760, "a heavy beginner isn't told to eat 1,000 g (" + heavy.carb + " g)");
  t(light.carb >= 380 && light.carb <= 420, "a 110 lb beginner: " + light.carb + " g");
  const cp = plan("marathon", {goalWeight: 150, bodyGoal: "lose"}, 14), cut = loadDays(cp), same = loadDays(plan("marathon", {bodyGoal: "maintain"}, 14));   // 14 weeks: week 16 would be a diet break
  t(cut.every((z, i) => !z.cut && z.deficit === 0 && z.why === "" && z.carb === same[i].carb && z.cal === same[i].cal), "losing weight: the cut pauses on the 3 carb-load days, full load (" + cut.map(z => z.carb).join(", ") + " g)");
  t(cut.every(z => /calorie cut is paused/i.test(z.loadWhy)) && same.every(z => !/paused/.test(z.loadWhy)), "and the note says so, only to them (\"" + cut[2].loadWhy + "\")");
  t([4, 0, 7, 10].every(k => { const z = F(cp, HP.addDays(cp.raceDate, -k)); return z.cut && z.deficit > 0 && !/paused/.test(z.loadWhy); }), "the cut is on 4 days out, on race day and every other day");
  const off = plan("marathon"); off.weeks.forEach(w => w.days.forEach(d => d.sessions.forEach(s => { if (s.type === "race") s.skipped = true; })));
  t(loadDays(off).every(z => z.load !== "load"), "a race marked skipped: no carb load"); }

// 4. one in-race carb number
const RF = (min, x = {}) => (HP.raceFuel || (() => ({})))({...base, ...x}, min);
const NEW = {weekly: 5, hours: 4, fitLevel: "new"}, REG = {weekly: 45, hours: 12};
t([30, 60, 74].every(m => RF(m).perHour === 0 && RF(m).gels === 0), "under 75 min: none needed");
for (const m of [150, 200, 240, 360, 700]) for (const [n, x] of [["beginner", NEW], ["middle", {}], ["experienced", REG]]) t(RF(m, x).perHour >= 60 && RF(m, x).perHour <= 90, n + ", " + m + " min: " + RF(m, x).perHour + " g an hour is within 60 to 90");
t([90, 200, 300, 700].every(m => RF(m, NEW).perHour <= 60), "beginners never above 60 g an hour");
t((HP.raceFuel || (() => ({})))({goal: "marathon"}, 300).perHour <= 60, "nothing known about training: treated as a beginner");
t([NEW, {}, REG].every(x => { let p = 0; for (let m = 0; m <= 900; m += 5){ const v = RF(m, x).perHour; if (v < p) return false; p = v; } return true; }), "never drops as the race gets longer");
for (const [name, goal, x] of [["marathon", "marathon", {}], ["70.3", "tri_half", {}], ["century", "bike", {bikeEvent: "100"}], ["half", "half", {}]]){
  const pl = plan(goal, x), s = HP.dayOf(pl, pl.raceDate).sessions.find(z => z.type === "race"), tip = HP.fuelTip(pl, s), rf = (HP.raceFuel || (() => ({})))(pl.profile, tip.minutes);
  t(tip.during.includes(rf.perHour + " g of carbs an hour") && tip.grams === rf.grams, name + ": the workout card says the Race fueling number (" + tip.during + ")"); }
{ const pl = plan("tri_half"), s = pl.weeks.flatMap(w => w.days.flatMap(d => d.sessions)).find(z => z.type === "bike" && z.min >= 150);
  t(HP.fuelTip(pl, s).during.includes(RF(s.min).perHour + " g of carbs an hour"), "long rides practice the same number"); }
{ const pl = plan("tri_full"), tip = HP.fuelTip(pl, HP.dayOf(pl, pl.raceDate).sessions[0]); t(tip.gels === 0 && !/\d+ gels/.test(tip.during) && tip.during.includes(tip.grams + " g in all"), "a 12 h race gives grams, not a count of 40 gels"); }
t(HP.fuelTip(plan("marathon"), ses("easy", 45)).during === "" && HP.fuelTip(plan("marathon"), ses("lift", 90)).during === "" && HP.fuelTip(plan("swim", {swimEvent: "10000"}), ses("swim", 120)).during === "", "short runs, lifts and swims: no in-session carbs, as before");
// the target's own explanation has to add up (fuelCard and foodTrainLine in index.html, run with stand-in helpers)
const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), fph = html.slice(html.indexOf("function fuelPlanHtml()"), html.indexOf("barcode scanning (ZXing"));
t(/HP\.raceFuel\(/.test(fph) && !/v\.min < 150 \? 45/.test(fph), "the Race fueling screen reads the same helper");

const cut2 = (a, z) => html.slice(html.indexOf("function " + a), html.indexOf(z, html.indexOf("function " + a)));
const UI = new Function("HP", "F", "planX", "dateX", "actsX", `const TODAY = dateX, fdate = dateX, plan = planX, food = {}, dayOf = d => HP.dayOf(planX, d), comma = HP.comma, esc = x => String(x), escU = esc, ic = () => "", eaten = () => ({cal: 0, protein: 0, carbs: 0, fat: 0}),
  fuelSt = () => ({k: ""}), milesetLock = () => "", srcBtn = () => "", gBy = () => "", gIn = () => false, feedActs = () => actsX, fuelFor = () => F(planX, dateX, actsX), TYPE = {bike: "Ride", easy: "Easy run", race: "Race", lift: "Strength", swim: "Swim"};
  ${cut2("foodTrainLine", "function recentFoods")} ${cut2("fuelCard", "function foodCard")}
  return {card: fuelCard(fuelFor()).replace(/<[^>]+>/g, " ").replace(/\\s+/g, " "), line: (foodTrainLine(dateX) || {}).t};`);
const num = x => +String(x).replace(/,/g, "");
{ const pl = plan("tri_half"), d = pl.weeks[9].days.find(z => z.sessions.some(s => s.long)), f = F(pl, d.date), u = UI(HP, F, pl, d.date, []), more = f.base + f.planned - f.cal;
  const m = /Base ([\d,]+) \+ ([\d,]+) for today's training = ([\d,]+)\. Logging it adds about \+([\d,]+) more/.exec(u.card);
  t(m && num(m[1]) + num(m[2]) === num(m[3]) && num(m[3]) === f.cal && num(m[4]) === more, "ride day: the card's sum adds up, and only the rest is still to come (" + (m && m[0]) + ")");
  t(u.line.includes("+" + HP.comma(more) + " cal once it's done"), "ride day, Food tab line: " + u.line);
  const acts = [{date: d.date, type: "bike", minutes: 170}], fl = F(pl, d.date, acts), ul = UI(HP, F, pl, d.date, acts);
  t(ul.card.includes("Base " + HP.comma(fl.base) + " + training " + HP.comma(fl.train) + " = " + HP.comma(fl.cal)) && fl.base + fl.train === fl.cal, "ride logged: base + training = target, as before"); }
{ const pl = plan("marathon", {goalWeight: 150, bodyGoal: "lose"}, 14);
  for (const k of [3, 2, 1]){ const d = HP.addDays(pl.raceDate, -k), f = F(pl, d), u = UI(HP, F, pl, d, []);
    t(u.card.includes(f.loadWhy) && u.card.includes("Base " + HP.comma(f.base) + " + " + HP.comma(f.cal - f.base) + " to carb load = " + HP.comma(f.cal)) && !/once you log|more\./.test(u.card) && /^Carb-load day/.test(u.line), k + " days out: the card says why (" + u.line + ")"); }
  const d = HP.addDays(pl.raceDate, -1), acts = [{date: d, type: "run", mi: 2, minutes: 20}], f = F(pl, d, acts), u = UI(HP, F, pl, d, acts);
  t(u.card.includes("Base " + HP.comma(f.base) + " + training " + HP.comma(f.train) + " + " + HP.comma(f.cal - f.base - f.train) + " to carb load = " + HP.comma(f.cal)), "shakeout logged on a load day: the sum still adds up");
  const n = pl.weeks[5].days[0], un = UI(HP, F, pl, n.date, []); t(!/Carb load/i.test(un.card + un.line), "an ordinary day shows no carb-load note"); }
{ const pl = plan("everyday", {cardio: "bike", bodyGoal: "maintain"}, 0), d = pl.weeks[3].days.find(z => !z.sessions.length); t(/on a rest day/.test(UI(HP, F, pl, d.date, []).card) && /^Rest day/.test(UI(HP, F, pl, d.date, []).line), "rest day wording unchanged");
  const f = {...F(pl, d.date), cal: 2300, base: 2000, planned: 0, load: "rest", logged: false}, c = UI(HP, () => f, pl, d.date, []).card; t(/2,000 \+ 300 in carbs for the day = 2,300/.test(c) && !/training/.test(c), "a rest day never says the extra is for training"); }

// 5. privacy: the coach gets the same target fields as before, nothing new
const wk = fs.readFileSync(path.join(root, "api/worker.js"), "utf8");
t(!/loadWhy|raceFuel|\.load\b[^A-Za-z(]*(why|,)/i.test(wk), "no new food fields are sent to the coach");

if (process.argv.includes("--table")){
  console.log("\n| Plan | Day | Session | Calories | Carbs |\n|---|---|---|---|---|");
  for (const [name, goal, x, w] of KINDS){ const pl = plan(goal, x, w); for (const d of pl.weeks[9].days){ const f = F(pl, d.date); console.log("| " + [name, HP.DAYS[HP.dow(d.date)], d.sessions.map(s => s.title).join(" + ") || "Rest", f.cal, f.carb].join(" | ") + " |"); } }
  console.log("\n| Race | 4 days before | 3 | 2 | 1 | Race day |\n|---|---|---|---|---|---|");
  for (const [name, goal, x] of [["Marathon", "marathon", {}], ["70.3", "tri_half", {}], ["Full tri", "tri_full", {}], ["Century", "bike", {bikeEvent: "100"}]]) for (const [n, l] of [["beginner", NEW], ["middle", {}], ["experienced", REG]]){ const pl = plan(goal, {...x, ...l}); console.log("| " + name + ", " + n + " | " + [4, 3, 2, 1, 0].map(k => { const f = F(pl, HP.addDays(pl.raceDate, -k)); return f.cal + " cal / " + f.carb + " g"; }).join(" | ") + " |"); }
  console.log("\n| Race | Minutes | Workout card |\n|---|---|---|");
  for (const [name, goal, x] of [["Half", "half", {}], ["Marathon", "marathon", {}], ["70.3", "tri_half", {}], ["Full tri", "tri_full", {}], ["Century", "bike", {bikeEvent: "100"}]]) for (const [n, l] of [["beginner", NEW], ["middle", {}], ["experienced", REG]]){ const pl = plan(goal, {...x, ...l}), f = HP.fuelTip(pl, HP.dayOf(pl, pl.raceDate).sessions.find(s => s.type === "race")); console.log("| " + [name + ", " + n, f.minutes, f.during || "none"].join(" | ") + " |"); }
}
console.log(bad ? bad + " failed" : "all good");
export default bad;
if (process.argv[1] && process.argv[1].endsWith("fuel_days.mjs")) process.exit(bad ? 1 : 0);
