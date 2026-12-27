// "How much do you run now?" at sign-up (Dec 22, 2026): the plan each answer gives is safe. Plan logic only: no server, no member data.
// Every goal the question shows for x 0 to 80 miles a week x longest run (not sure, short, long) x 3 to 6 days x a race 3 to 36 weeks out x lifting.
// The profile is the one sign-up saves (index.html d1Profile). Checks: it builds, week 1 isn't above what they run now, no week jumps,
// no long run jumps, a rest day every week, and the answer really changes the plan.
// Run: node tests/signup_miles_plans.mjs
import "../plan.js";
import fs from "node:fs";
const HP = globalThis.HP, today = "2026-12-23", mon = HP.mondayOf(today), kinds = {}; let n = 0, bad = 0;
const src = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8"), m = src.match(/const obRunSave = [^\n]+/);
if (!m){ console.log("FAIL sign-up has no obRunSave"); process.exit(1); }
const obRunSave = new Function(m[0].replace(/\s+\/\/ .*$/, "") + "; return obRunSave")();
const fail = (k, tag, d) => { bad++; (kinds[k] = kinds[k] || {n: 0, e: []}).n++; if (kinds[k].e.length < 4) kinds[k].e.push(tag + " " + d); };
const DAYS = {3: [1, 3, 6], 4: [0, 2, 4, 6], 5: [0, 1, 2, 4, 6], 6: [0, 1, 2, 3, 4, 6]};
const goals = (process.env.GOALS || "5k,10k,half,marathon,50k,fitness").split(",");
const mi = w => Math.round(w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0) * 10) / 10;
const long = w => Math.max(0, ...w.days.flatMap(d => d.sessions.filter(s => s.type !== "race").map(s => s.mi || 0)));
const mins = (pl, w) => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : HP.sessionMinutes(pl, s) || 0), 0), 0);
const show = {};
for (const goal of goals) for (const weekly of [null, 0, 3, 8, 15, 30, 45, 60, 70, 80]) for (const lk of ["none", "short", "far"]) for (const nd of [3, 4, 5, 6]) for (const wk of [3, 6, 11, 16, 24, 36]) for (const lifts of [0, 2]){
  if (weekly == null && lk !== "none") continue;
  const longest = lk === "none" ? null : lk === "short" ? Math.round(weekly * .15) : Math.min(30, Math.round(weekly * .8) + 5);
  const p = Object.assign({name: "", goal, raceDate: goal === "fitness" ? null : HP.addDays(mon, wk * 7 - 2), goalSec: null, weekly: 15, longest: 6, prDist: "none", prSec: null, easyPace: null, paceUnknown: true, days: DAYS[nd], longDay: 6, lifts, start: mon, built: today, pv: HP.PLAN_V, rwFit: 1},
    lifts ? {} : {noLift: true}, obRunSave({weekly, longest}));
  const tag = [goal, "weekly", weekly, "longest", longest, nd + "d", wk + "wk", lifts + "lift"].join(" ");
  let pl; try { pl = HP.buildPlan(p, today); } catch (e){ fail("throws", tag, e.message); continue; } n++;
  const race = w => w.days.some(d => d.sessions.some(s => s.type === "race")), weeks = pl.weeks.filter(w => w.days.every(d => !d.pre)), full = weeks.filter(w => !race(w));
  if (!weeks.length || !pl.weeks.some(w => w.days.some(d => d.sessions.length))){ fail("empty", tag, ""); continue; }
  if (JSON.stringify(pl).match(/NaN|undefined|Infinity/)) fail("NaN", tag, "");
  if (weeks.some(w => w.days.every(d => d.sessions.length))) fail("no rest day", tag, "");
  const w = +p.weekly; if (!full.length) continue;
  if (mi(full[0]) > Math.max(w * 1.1, w + 3, 5) + .5) fail("week 1 over now", tag, mi(full[0]));
  const L0 = Math.max(+p.longest || 0, w * .3); if (long(full[0]) > Math.max(L0 + 2, 5) + .1) fail("first long run", tag, long(full[0]) + " vs " + p.longest);
  let top = Math.max(w, mi(full[0])), tl = long(full[0]), tm = mins(pl, full[0]);   // the biggest week so far, or what they already run: coming back from a lighter week isn't a jump
  for (let i = 1; i < full.length; i++){ const a = tm, b = mins(pl, full[i]), M = mi(full[i]), L = long(full[i]);
    if (b > Math.max(a * 1.3, a + 60) + 1) fail("time jump", tag, "wk" + full[i].n + " " + a + "->" + b);
    if (M > Math.max(top * 1.2, top + 4) + .1) fail("mile jump", tag, "wk" + full[i].n + " " + top + "->" + M);
    if (L > Math.max(tl + 3, p.longest || 0) + .1) fail("long jump", tag, "wk" + full[i].n + " " + tl + "->" + L); top = Math.max(top, M); tl = Math.max(tl, L); tm = Math.max(tm, b);
    if (nd >= 4 && M >= 20 && L > M * .52 && L > 12) fail("long run over half the week", tag, "wk" + full[i].n + " " + L + " of " + M); }
  if (lk === "none" && nd === 5 && wk === 11 && lifts === 2) (show[goal] = show[goal] || []).push((weekly == null ? "skip" : weekly) + ": wk1 " + mi(full[0]) + ", top " + Math.max(...full.map(mi)) + ", long " + tl);
}
for (const g in show) console.log(g.padEnd(12) + show[g].join(" | "));
for (const k in kinds) console.log("FAIL " + k + " x" + kinds[k].n + "\n   " + kinds[k].e.join("\n   "));
console.log(bad ? bad + " problems in " + n + " plans" : "ALL PASS (" + n + " plans)"); process.exit(bad ? 1 : 0);
