// Sample weeks for /triathlon-training-plan, built by the real plan builder (plan.js buildPlan) for the example athlete named on the
// page. Keeps the page's own choice of training days and rewrites its two data lines, so each ride's and swim's steps add up to its
// title (Jan 1, 2027: a 45-minute ride listed 69 minutes of steps). Re-run after a change to plan.js: node tools/seo-tri-weeks.mjs
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), file = path.join(root, "home/triathlon-training-plan.html");
const ctx = {}; ctx.globalThis = ctx; ctx.self = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(root, "plan.js"), "utf8"), ctx);
const HP = ctx.HP, START = "2027-01-04", PHASE = {base: "Base", build: "Build", peak: "Peak"};   // 16 weeks, Monday start, the race on the long ride day
const html = fs.readFileSync(file, "utf8"), old = JSON.parse(html.match(/^var T=(\[.*\]);$/m)[1]), W0 = JSON.parse(html.match(/^var W=(\{.*\});$/m)[1]);
const T = [], ix = s => { let i = T.indexOf(s); if (i < 0){ i = T.length; T.push(s); } return i; }, W = {}; let changed = 0;
for (const [key, w0] of Object.entries(W0)){
  const [goal, n, longDay, lifts, ph] = key.split("-"), base = W0[[goal, n, longDay, 0, "base"].join("-")][2], days = base.map((d, i) => d.length ? i : -1).filter(i => i >= 0);
  const plan = HP.buildPlan({goal, raceDate: +longDay === 5 ? "2027-04-24" : "2027-04-25", start: START, weekly: 15, longest: 6, easyPace: 600, days, longDay: +longDay, lifts: +lifts, liftExp: "Some", weight: 175, pv: HP.PLAN_V, rwFit: 1}, START);
  const w = ph === "race" ? plan.weeks[plan.weeks.length - 1] : plan.weeks.find(x => x.phase === PHASE[ph]);
  const min = w.days.reduce((t, d) => t + d.sessions.reduce((a, s) => a + (s.type === "race" ? 0 : s.min || 0), 0), 0);
  W[key] = [ph === "race" ? w0[0] : w.hours || w0[0], w0[1], w.days.map(d => d.sessions.map(s => [s.type, ix(s.title), s.min || 0, s.steps.map(x => ix(x[0]))]))];
  const name = (TT, x) => x[2].map(d => d.map(s => TT[s[1]]).join("+")).join("|"); if (name(old, w0) !== name(T, W[key])){ changed++; if (process.env.V) console.log(key, w0[0], w.hours, min, "\n  " + name(old, w0) + "\n  " + name(T, W[key])); }
}
if (!process.env.DRY) fs.writeFileSync(file, html.replace(/^var T=\[.*\];$/m, () => "var T=" + JSON.stringify(T) + ";").replace(/^var W=\{.*\};$/m, () => "var W=" + JSON.stringify(W) + ";"));
console.log(Object.keys(W).length + " weeks, " + changed + " with a different session title");
