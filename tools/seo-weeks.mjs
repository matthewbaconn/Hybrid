// Sample weeks for the site's plan pages (Dec 1, 2026 SEO pages), built by the real plan builder (plan.js buildPlan),
// so what a visitor sees is what the app would build for the example athlete. Rewrites the data line between
// /*WEEKS:<page>*/ and /*END*/ in each page. Re-run after a change to plan.js: node tools/seo-weeks.mjs
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ctx = {}; ctx.globalThis = ctx; ctx.self = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "plan.js"), "utf8"), ctx);
const HP = ctx.HP;
const START = "2027-01-04", RACE = "2027-05-09";                 // an 18-week block, Monday start, Sunday race
// run days for a Sunday long run (0 = Mon); a Saturday long run shifts every day back one
const RUNS = {3: [1, 3, 6], 4: [1, 2, 4, 6], 5: [0, 1, 2, 4, 6]};
const ATHLETE = {"5k": {weekly: 15, longest: 5}, "10k": {weekly: 18, longest: 6}, "half": {weekly: 22, longest: 8}, "marathon": {weekly: 25, longest: 10}};
function weeksFor(goal, runs, lifts, longDay){
  const shift = longDay - 6, days = RUNS[runs].map(d => (d + shift + 7) % 7);
  const p = {goal, raceDate: RACE, start: START, ...ATHLETE[goal], easyPace: 600, days, longDay, lifts, liftExp: "Some", weight: 175, pv: HP.PLAN_V, rwFit: 1};
  return HP.buildPlan(p, START).weeks;
}
// first full (not lighter) week of each phase. Packed: T = strings, W[key] = [miles, phase, days[[type, title, mi, min, [steps], why]]]
const pick = (weeks, ph) => weeks.find(w => w.phase === ph) || null;
function pack(keys){
  const T = [], ix = s => { let i = T.indexOf(s); if (i < 0){ i = T.length; T.push(s); } return i; }, W = {};
  for (const [k, w] of keys){
    if (!w) continue;
    W[k] = [w.miles, w.phase, w.days.map(d => d.sessions.map(s => [s.type, ix(s.title), s.mi || 0, s.min || 0, s.steps.map(st => ix(st[0])), ix(s.why || "")]))];
  }
  return "var T=" + JSON.stringify(T) + ";\nvar W=" + JSON.stringify(W) + ";";
}
function write(file, tag, data){
  const f = path.join(root, "home", file), html = fs.readFileSync(f, "utf8");
  const re = new RegExp("(/\\*WEEKS:" + tag + "\\*/)[\\s\\S]*?(/\\*END\\*/)");
  if (!re.test(html)) throw new Error("no WEEKS:" + tag + " marker in " + file);
  fs.writeFileSync(f, html.replace(re, (m, a, b) => a + "\n" + data + "\n" + b));
  console.log(file + ": " + (data.length / 1024).toFixed(1) + " KB of weeks");
}
// 5K plan for beginners: an 8-week plan, two starting points, 3 or 4 runs (4 only from 12 miles a week), 0 to 2 lifts. Only weeks 1 to SHOWN go
// in the page (test 5k-first4, Boss Dec 23): the rest is never in its source, so readers and search engines get the same thing. This page keeps
// its own shape: W[key] = [miles, phase, days[[type, title, why, [steps]]]], key days-longDay-level-lifts-week.
{
  const SHOWN = 4, T = [], ix = s => { let i = T.indexOf(s); if (i < 0){ i = T.length; T.push(s); } return i; }, W = {};
  for (const [lv, weekly, longest, ns] of [["a", 8, 3, [3]], ["b", 12, 4, [3, 4]]]) for (const n of ns) for (const L of [5, 6]) for (const x of [0, 1, 2]){
    const p = {goal: "5k", raceDate: L === 6 ? "2027-02-28" : "2027-02-27", start: START, weekly, longest, easyPace: 660, days: RUNS[n].map(d => (d + L - 6 + 7) % 7), longDay: L, lifts: x, liftExp: "Some", weight: 175, pv: HP.PLAN_V, rwFit: 1};
    HP.buildPlan(p, START).weeks.slice(0, SHOWN).forEach((w, i) => { W[[n, L, lv, x, i + 1].join("-")] = [w.miles, w.phase, w.days.map(d => d.sessions.map(s => [s.type, ix(s.title), ix(s.why || ""), s.steps.map(st => ix(st[0]))]))]; });
  }
  write("5k-plan-for-beginners.html", "5k", "var T=" + JSON.stringify(T) + ";\nvar W=" + JSON.stringify(W) + ";");
}
// marathon plan with lifting: 4 or 5 runs, 2 to 4 lifts, Sat or Sun long run, base / build / peak / taper
{
  const keys = [];
  for (const r of [4, 5]) for (const l of [2, 3, 4]) for (const L of [5, 6]){
    const ws = weeksFor("marathon", r, l, L);
    for (const ph of ["Base", "Build", "Peak", "Taper"]) keys.push([[r, l, L, ph.toLowerCase()].join("-"), pick(ws, ph)]);
  }
  write("marathon-plan-with-lifting.html", "marathon", pack(keys));
}
// running and strength training plan: any race goal, 3 to 5 runs, 1 to 4 lifts, a build week
{
  const keys = [];
  for (const g of ["5k", "10k", "half", "marathon"]) for (const r of [3, 4, 5]) for (const l of [1, 2, 3, 4]) for (const L of [5, 6])
    keys.push([[g, r, l, L].join("-"), pick(weeksFor(g, r, l, L), "Build")]);
  write("running-and-strength-training-plan.html", "runstrength", pack(keys));
}
