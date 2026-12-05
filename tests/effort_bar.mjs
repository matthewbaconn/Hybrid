// Today's effort bar (Dec 5, 2026). Walks every run session plan.js builds (every goal, a few mileages and day patterns,
// plus the swap options and the workout library) through the real effortBar() from index.html and checks each one gets a
// sensible bar or none: every pace key has a height, colour and name; the main part is named after its hardest pace;
// time-only reps (hill sprints, strides) are drawn from time, never as one flat "Easy"; sessions with no miles get no bar.
// No browser, no network.
//   node tests/effort_bar.mjs
import "../plan.js";
import {readFileSync} from "node:fs";
const HP = globalThis.HP;
let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const src = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const a = src.indexOf("const EFFORT_H = "), b = src.indexOf("function heroTitle(");
t(a > 0 && b > a, "found effortBar in index.html");
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const {effortBar, EFFORT_H, EFFORT_Z, EFFORT_NAME} = new Function("esc", src.slice(a, b) + "\nreturn {effortBar, EFFORT_H, EFFORT_Z, EFFORT_NAME};")(esc);

// 1. every pace key plan.js uses has a height, a zone and a name
const keys = new Set([...HP.PACE_KEYS, "E", "L"]);
for (const k of keys) t(EFFORT_H[k] > 0 && EFFORT_Z[k] >= 1 && EFFORT_Z[k] <= 5 && EFFORT_NAME[k], "pace key " + k + " has a bar height, zone and name");

// 2. collect every run session
const today = "2026-12-05", sessions = [];
const goals = ["5k", "10k", "half", "marathon", "50k", "fitness", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike", "everyday"];
for (const goal of goals) for (const weekly of [12, 25, 45]) for (const days of [[0, 2, 4], [0, 1, 3, 5, 6]]){
  const p = {name: "Test", goal, raceDate: "2027-05-02", days, longDay: days[days.length - 1], weekly, longest: Math.round(weekly / 3),
    prDist: "10k", prSec: 3000, lifts: 1, liftExp: "Some", weight: 160, age: 30, start: "2026-11-02", built: "2026-11-02", pv: 2, cardio: "run", hours: 6};
  const pl = HP.buildPlan(p, today);
  for (const w of pl.weeks) for (const d of w.days) for (const s of d.sessions){
    sessions.push({s, from: goal + " " + s.title});
    if (["easy", "long", "workout"].includes(s.type)) for (const o of HP.alternatives(pl, s) || []) sessions.push({s: o.s || o, from: goal + " swap " + (o.s || o).title});
  }
  for (const o of HP.library(pl) || []) sessions.push({s: o.s || o, from: goal + " library " + (o.s || o).title});
}
t(sessions.length > 500, "walked " + sessions.length + " sessions");

// 3. each gets a sensible bar or none
const seen = new Map();
for (const {s, from} of sessions){
  const html = effortBar(s), steps = Array.isArray(s.steps) ? s.steps.filter(Array.isArray) : [];
  const sig = s.type + "|" + steps.map(x => (x[1] > 0 ? "mi" : x[1] == null ? "-" : "bad") + x[2]).join(",") + "|" + steps.map(x => String(x[0]).replace(/[\d.]+/g, "#")).join(",");
  if (seen.has(sig)) continue; seen.set(sig, 1);
  const runMi = steps.filter(x => x[1] > 0 && x[2]), quick = steps.some(x => !(x[1] > 0) && /\d+ × \d+ s (hill sprints|strides)/i.test(x[0]));
  const brokenMi = steps.some(x => typeof x[1] === "number" && !(x[1] > 0));
  const shouldBar = ["easy", "long", "workout"].includes(s.type) && runMi.length > 0 && !brokenMi;
  if (!shouldBar){ t(html === "", "no bar: " + from); continue; }
  t(html !== "", "bar: " + from);
  const labels = [...html.matchAll(/<span><b>([^<]*)<\/b><\/span>/g)].map(m => m[1].replace(/&amp;/g, "&"));
  const hard = runMi.reduce((m, x) => EFFORT_H[x[2]] > EFFORT_H[m[2]] ? x : m, runMi[0]);
  const reps = runMi.some(x => /^\d+ × /.test(x[0]));
  const main = labels.filter(l => !/^(Warm-up|Cool-down|Hill sprints|Strides)$/.test(l));
  t(main.length === 1 && main[0], "  one main label (" + labels.join(" / ") + ")");
  if (!reps && EFFORT_Z[hard[2]] > 2) t(main[0] && main[0].toLowerCase().endsWith(EFFORT_NAME[hard[2]].toLowerCase()), "  named after its hardest pace, " + EFFORT_NAME[hard[2]] + ": " + main[0]);
  if (quick){
    t(labels.some(l => /Hill sprints|Strides/.test(l)), "  sprints or strides drawn from their time, not one flat Easy");
    t((html.match(/class="z5"/g) || []).length >= 4, "  each sprint is its own block");
  }
  t(!/NaN|undefined|Infinity/.test(html), "  no NaN or undefined in the bar");
  const flexes = [...html.matchAll(/flex:([\d.]+)/g)].map(m => +m[1]);
  t(flexes.every(f => f > 0), "  every block has a width");
}

// 4. the cases from the review, by hand
const r400 = {type: "workout", title: "400s · 5 mi", mi: 5, k: "R", steps: [["Warm up 1.5 mi easy + 4 strides", 1.5, "E"], ["10 × 400 m at fast, 200 m jog between", 2.5, "R"], ["Cool down 1 mi easy", 1, "E"]]};
t(/10 × 400 m/.test(effortBar(r400)) && (effortBar(r400).match(/class="z5"/g) || []).length === 10, "400s (pace key R) get ten fast blocks");
const prog = {type: "workout", title: "Progression run · 5 mi", mi: 5, k: "T", steps: [["Easy 3.5 mi", 3.5, "E"], ["Last 1.5 mi steady", 1.5, "T", 15]]};
t(/Easy to threshold/.test(effortBar(prog)), "a progression run reads Easy to threshold");
const mpl = {type: "long", title: "Long run · 14 mi", mi: 14, k: "L", steps: [["Easy 10 mi", 10, "L"], ["Last 4 mi at marathon pace", 4, "M"]]};
t(/Easy to marathon pace/.test(effortBar(mpl)), "a long run with a marathon-pace finish reads Easy to marathon pace");
const hill = {type: "workout", title: "Hill sprints · 4 mi", mi: 4, k: "E", steps: [["Easy 4 mi", 4, "E"], ["8 × 15 s hill sprints, walk back down", null, null]]};
t(/Hill sprints/.test(effortBar(hill)) && (effortBar(hill).match(/class="z5"/g) || []).length === 8, "hill sprints: eight short hard blocks after the easy run");
const walk = {type: "easy", title: "Walk-run · 30 min", mi: 0, k: "E", steps: [["Warm up: 5 min brisk walk", null, null], ["5 × (run 3 min easy, walk 2 min)", null, null], ["Cool down: 5 min walk", null, null]]};
t(effortBar(walk) === "", "walk-run (no miles): no bar");
const neg = {type: "long", title: "Long run · 3 mi", mi: 3, k: "L", steps: [["Easy -1 mi", -1, "L"], ["Last 4 mi at marathon pace", 4, "M"]]};
t(effortBar(neg) === "", "a step with negative miles: no bar rather than a wrong one");

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
