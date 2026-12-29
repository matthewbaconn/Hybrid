// Plain-number answers on two food pages (Dec 21, 2026, Matthew: "optimize our seo, aeo, and geo"). Search engines and AI tools
// read a page without using its form, so the calorie calculator read as empty dashes to them. These tables put real worked
// numbers in the page itself, with the calculator's own math (plan.js bmrOf + burnOf, the same as targets() in the page).
//   node tools/seo-answers.mjs        rewrites the text between <!--ANSWER:x--> and <!--/ANSWER:x-->; tests/seo_answers.mjs
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ctx = {}; ctx.globalThis = ctx; ctx.self = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "plan.js"), "utf8"), ctx);
const HP = ctx.HP, r5 = x => Math.round(x / 5) * 5, n = x => x.toLocaleString("en-US");
export const MAN = {sex: "m", age: 30, heightIn: 70, weight: 175}, WOMAN = {sex: "f", age: 30, heightIn: 65, weight: 140};
/** Maintenance targets for a person on their feet some of the day (x 1.35), like the calculator's first settings. */
export function targets(who, mi, lift){
  const train = HP.burnOf({type: "run", mi}, who.weight) + HP.burnOf({type: "lift", minutes: lift}, who.weight);
  const cal = Math.round((HP.bmrOf(who, who.weight) * 1.35 + train) / 10) * 10, pro = r5(who.weight * .9), fat = r5(Math.max(55, who.weight * .3));
  return {cal, pro, fat, carb: r5(Math.max(100, (cal - pro * 4 - fat * 9) / 4))};
}
export const DAYS = [["Rest day", 0, 0], ["45 min strength", 0, 45], ["Easy 4-mile run", 4, 0], ["6-mile run + 45 min strength", 6, 45], ["12-mile long run", 12, 0]];
export const WEIGHTS = [120, 140, 160, 180, 200, 220], MILES = [1, 3, 6, 10, 13.1];
const burn = (lb, mi) => r5(HP.burnOf({type: "run", mi}, lb));
const cell = t => n(t.cal) + "<br><small>" + n(t.carb) + "&nbsp;g&nbsp;carbs</small>";
const table = (head, rows) => "<table><thead><tr>" + head.map(h => "<th>" + h + "</th>").join("") + "</tr></thead><tbody>\n" + rows.map(r => "  <tr>" + r.map((c, i) => "<td>" + (i ? c : "<b>" + c + "</b>") + "</td>").join("") + "</tr>").join("\n") + "\n</tbody></table>";
const dayTable = table(["Day", "Man, 175&nbsp;lb", "Woman, 140&nbsp;lb"], DAYS.map(([l, mi, li]) => [l, cell(targets(MAN, mi, li)), cell(targets(WOMAN, mi, li))]));
const m0 = targets(MAN, 0, 0), m1 = targets(MAN, 6, 45), w0 = targets(WOMAN, 0, 0), w1 = targets(WOMAN, 6, 45);
const who = "Both are 30, on their feet some of the day and holding their weight. He's 5'10\", she's 5'5\".";
const hms = s => (s >= 3600 ? Math.floor(s / 3600) + ":" + String(Math.floor(s % 3600 / 60)).padStart(2, "0") : Math.floor(s / 60)) + ":" + String(s % 60).padStart(2, "0");
export const PACES = [240, 270, 300, 330, 360, 390, 420], OTHER = [35, 40, 45, 50];
// the 5K page's own first 4 of 8 weeks (built by tools/seo-weeks.mjs): 3 run days, Sunday long run, about 8 miles a week to start, no lifting
const five = fs.readFileSync(path.join(root, "home/5k-plan-for-beginners.html"), "utf8"), T5 = JSON.parse(five.match(/var T=(\[.*\]);/)[1]), W5 = JSON.parse(five.match(/var W=(\{.*\});/)[1]);
const mk = mi => mi + "&nbsp;mi<br><small>" + Math.round(mi * 1.609344 * 2) / 2 + "&nbsp;km</small>";
export const FIVEK = [1, 2, 3, 4].map(i => { const w = W5["3-6-a-0-" + i], ss = w[2].flat(), of = k => ss.find(x => x[0] === k), mi = x => parseFloat(T5[x[1]].split(" · ")[1]);
  return {week: i, total: w[0], easy: mi(ss.filter(x => x[0] === "easy").pop()), fast: T5[of("workout") ? of("workout")[1] : ss[0][1]].split(" · ")[0], fastMi: mi(of("workout") || ss[0]), quick: !!of("workout"), long: of("long") ? mi(of("long")) : null}; });
// goal times people ask for, with the calculator's own distances
export const GOALS = [["5K", 5, [1200, 1500, 1800, 2100]], ["10K", 10, [2400, 3000, 3600, 4200]], ["Half marathon", 21.0975, [5400, 6300, 7200, 8100]], ["Marathon", 42.195, [10800, 12600, 14400, 16200, 18000]]];
export const perMile = (km, s) => Math.round(s / km * 1.609344), perKm = (km, s) => Math.round(s / km);
const goalMi = (name, s) => hms(perMile(GOALS.find(g => g[0] === name)[1], s));
// the running and strength page's own weeks (tools/seo-weeks.mjs): 4 runs, 3 lifts, Sunday long run, a build week
const rs = fs.readFileSync(path.join(root, "home/running-and-strength-training-plan.html"), "utf8"), TR = JSON.parse(rs.match(/var T=(\[.*\]);/)[1]), WR = JSON.parse(rs.match(/var W=(\{.*\});/)[1]);
const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], cap = x => x[0].toUpperCase() + x.slice(1);
export const RUNWEEK = WR["half-4-3-6"], RUNRACES = [["5K", "5k"], ["10K", "10k"], ["Half marathon", "half"], ["Marathon", "marathon"]].map(([l, k]) => { const w = WR[k + "-4-3-6"], long = w[2][6].find(x => x[0] === "long"), hard = w[2].flat().find(x => x[0] === "workout"); return {race: l, miles: w[0], long: long[2], hard: TR[hard[1]]}; });
export const BLOCKS = {
  "running-and-strength-training-plan.html": {
    week: `<h2>What does a good running workout plan look like?</h2>
<p class="note">For most people, three or four runs a week with one or two faster runs, one long run and the rest easy, plus two or three lifts and at least one full rest day. Here's a build week for a half marathon with 4 runs and 3 lifts, about ${n(RUNWEEK[0])} miles in all.</p>
${table(["Day", "Run", "Lift"], RUNWEEK[2].map((d, i) => { const r = d.filter(x => x[0] !== "lift").map(x => TR[x[1]]), l = d.filter(x => x[0] === "lift").map(x => cap(TR[x[1]].replace(/^Strength · /, ""))); return [DAY[i], r.join(", ") || (l.length ? "No run" : "Rest"), l.join(", ") || (r.length ? "No lift" : "Rest")]; }))}
<h3>How many miles a week, by race?</h3>
<p class="note">The same build week, 4 runs and 3 lifts, for each race. Your own miles start from what you run now.</p>
${table(["Race", "Week", "Long run", "Faster run"], RUNRACES.map(r => [r.race, r.miles + "&nbsp;mi", r.long + "&nbsp;mi", r.hard.replace(/ · (\S+) mi$/, "<br><small>$1&nbsp;mi</small>")]))}`,
  },
  "5k-plan-for-beginners.html": {
    weeks: `<h2>The first 4 weeks of the 8-week 5K plan</h2>
<p class="note">If you can run 3 miles now, 8 weeks and three runs a week is enough to train for a 5K. The first two weeks are all easy running. Week 3 is lighter, and from then on there's one easy run, one faster run and one long run. A 5K is 5 km, or 3.1 miles. This is the plan above with 3 run days and no lifting, in miles and km.</p>
${table(["Week", "Easy run", "Second run", "Long run"], FIVEK.map(w => [String(w.week), mk(w.easy), w.fast + "<br><small>" + w.fastMi + "&nbsp;mi" + (w.quick && w.fast !== "Fartlek" ? " with warm-up" : "") + "</small>", mk(w.long)]))}
<p class="note"><b>Weeks 5 to 8 are in the app.</b> It's free to join, and a free account shows your whole plan.</p>
<p><a class="btn" href="https://app.milesetapp.com/?src=5k-first4&amp;goal=5k">Sign up to get the rest</a></p>`,
  },
  "race-pace-calculator.html": {
    goals: `<h2>Race pace chart: what pace do you need for each goal time?</h2>
<p class="note">A 25-minute 5K is ${goalMi("5K", 1500)} per mile. A 2-hour half marathon and a 4-hour marathon are both ${goalMi("Marathon", 14400)} per mile. These are even paces for the exact race distance, rounded to the second.</p>
${table(["Race and goal", "Per mile", "Per km"], GOALS.flatMap(([l, km, ts]) => ts.map(s => [l + " in " + hms(s), hms(perMile(km, s)), hms(perKm(km, s))])))}`,
  },
  "calorie-calculator-for-runners.html": {
    days: `<h2>How many calories runners need, by day</h2>
<p class="note">A 175 lb man needs about ${n(m0.cal)} calories on a rest day and about ${n(m1.cal)} on a day with a 6-mile run and 45 minutes of lifting. A 140 lb woman needs about ${n(w0.cal)} and ${n(w1.cal)}. ${who} Protein stays the same every day: about ${m0.pro} g for him and ${w0.pro} g for her.</p>
${dayTable}`,
    burn: `<h2>Calories burned running, by weight and distance</h2>
<p class="note">About 0.72 calories per pound of body weight per mile. Pace barely changes it: running a mile faster burns it sooner, not more of it.</p>
${table(["Weight"].concat(MILES.map(m => m === 13.1 ? "Half" : m + " mi")), WEIGHTS.map(w => [w + " lb"].concat(MILES.map(m => n(burn(w, m))))))}`,
  },
  // finish time = eight 1 km runs + everything that isn't running (Dec 22): plain addition, checked against home/hyrox-math.js in the test
  "hyrox-pace-calculator.html": {
    pace: `<h2>HYROX pace chart: what finish time does your run pace give you?</h2>
<p class="note">Eight times your 1 km pace, plus your time at the stations and in the Roxzone. The columns show that second part in minutes. At 5:30 per km with 45 minutes for everything else, that's ${hms(8 * 330 + 45 * 60)}. Being 30 seconds per km faster is worth 4 minutes.</p>
${table(["1 km pace"].concat(OTHER.map(m => m + " min")), PACES.map(p => [hms(p) + "<br><small>" + hms(Math.round(p * 1.609344)) + " per mile</small>"].concat(OTHER.map(m => hms(8 * p + m * 60)))))}`,
  },
  "training-app-with-food-tracking.html": {
    days: `<section class="blk"><span class="kicker">How it works</span><h2>Food targets that follow your training.</h2><p class="sub">Most food logs give you the same number every day. In Mileset, each run and lift adds what it burns, so a long-run day gets more food than a rest day.</p>
  <div class="ans">${dayTable}<p>Examples from our <a href="/calorie-calculator-for-runners">calorie calculator for runners</a>. ${who} Your own numbers come from your height, weight, age, day and workouts.</p></div></section>`,
  },
};
export function render(html, blocks){
  for (const [k, v] of Object.entries(blocks)){
    const a = "<!--ANSWER:" + k + "-->", b = "<!--/ANSWER:" + k + "-->", i = html.indexOf(a), j = html.indexOf(b);
    if (i < 0 || j < i) throw new Error("no ANSWER:" + k + " marker");
    html = html.slice(0, i + a.length) + "\n" + v + "\n" + html.slice(j);
  }
  return html;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  for (const [f, b] of Object.entries(BLOCKS)){ const p = path.join(root, "home", f); fs.writeFileSync(p, render(fs.readFileSync(p, "utf8"), b)); console.log(f); }
