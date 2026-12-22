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
const cell = t => n(t.cal) + "<br><small>" + n(t.carb) + " g carbs</small>";
const table = (head, rows) => "<table><thead><tr>" + head.map(h => "<th>" + h + "</th>").join("") + "</tr></thead><tbody>\n" + rows.map(r => "  <tr>" + r.map((c, i) => "<td>" + (i ? c : "<b>" + c + "</b>") + "</td>").join("") + "</tr>").join("\n") + "\n</tbody></table>";
const dayTable = table(["Day", "Man, 175 lb", "Woman, 140 lb"], DAYS.map(([l, mi, li]) => [l, cell(targets(MAN, mi, li)), cell(targets(WOMAN, mi, li))]));
const m0 = targets(MAN, 0, 0), m1 = targets(MAN, 6, 45), w0 = targets(WOMAN, 0, 0), w1 = targets(WOMAN, 6, 45);
const who = "Both are 30, on their feet some of the day and holding their weight. He's 5'10\", she's 5'5\".";
export const BLOCKS = {
  "calorie-calculator-for-runners.html": {
    short: `<p class="note"><b>Short answer:</b> a 175 lb man needs about ${n(m0.cal)} calories on a rest day and about ${n(m1.cal)} on a day with a 6-mile run and 45 minutes of lifting. A 140 lb woman needs about ${n(w0.cal)} and ${n(w1.cal)}. ${who}</p>`,
    days: `<h2>How many calories runners need, by day</h2>
<p class="note">Worked examples from the calculator above. ${who} Protein stays the same every day: about ${m0.pro} g for him and ${w0.pro} g for her.</p>
${dayTable}`,
    burn: `<h2>Calories burned running, by weight and distance</h2>
<p class="note">About 0.72 calories per pound of body weight per mile. Pace barely changes it: running a mile faster burns it sooner, not more of it.</p>
${table(["Weight"].concat(MILES.map(m => m === 13.1 ? "Half" : m + " mi")), WEIGHTS.map(w => [w + " lb"].concat(MILES.map(m => n(burn(w, m))))))}`,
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
