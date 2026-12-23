// VO2 max estimate (Dec 23, 2026): agrees with the race tables, never guesses, leaves Strava out, and changes no plan. No browser.
// Run: node tests/effort_vo2.mjs
import {fileURLToPath} from "node:url";
await import("../plan.js"); const HP = globalThis.HP;
let bad = 0, n = 0; const t = (ok, name) => { n++; if (!ok){ bad++; console.log("FAIL " + name); } };
const TODAY = "2026-12-21", add = (d, k) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const prof = o => ({name: "A", goal: "half", raceDate: "2027-03-14", raceName: "X", days: [0, 2, 4, 6], longDay: 6, weekly: 22, longest: 8, lifts: 2, weight: 160, start: add(TODAY, -28), built: add(TODAY, -28), pv: 4, age: 35, sex: "m", ...o});
const run = (k, mi, sec, hr, o) => ({id: "r" + k, date: add(TODAY, -k), type: "run", name: "Morning run", mi, minutes: mi * sec / 60, avg_hr: hr, source: "garmin", ...o});
const est = (o, acts, mh) => { const plan = HP.buildPlan(prof(o)), was = JSON.stringify(plan), V = HP.vo2Est(plan, acts || [], TODAY, mh); t(JSON.stringify(plan) === was, "the plan is untouched"); return V; };
// Daniels' tables: a 20:00 5K is 49.8, a 50:00 10K is 40.0, a 4:00 marathon 37.9, a 30:00 5K 30.8
for (const [k, sec, v] of [["5k", 1200, 50], ["10k", 3000, 40], ["marathon", 14400, 38], ["5k", 1800, 31]]){ const V = est({prDist: k, prSec: sec}); t(V && V.v === v && V.by === "typed" && !V.old, k + " in " + sec + " s gives " + v + " (" + (V && V.v) + ")"); }
// nothing to go on: no number, whatever the plan guessed
t(est({}) === null, "no race, no runs: no number"); t(est({easyPace: 600}) === null, "a typed easy pace alone is not enough");
t(est({}, [run(2, 4, 600, 145), run(4, 4, 600, 146)]) === null, "two runs are not enough");
// steady runs with a heart rate: 10:00 a mile at 145 of 185
const three = [run(2, 4, 600, 145), run(4, 4, 600, 146), run(7, 5, 600, 144)], H = est({}, three, 185);
t(H && H.by === "hr" && H.n === 3 && H.v >= 38 && H.v <= 46, "three steady runs give an estimate (" + (H && H.v) + ")");
t(est({}, three, 170).v < H.v && est({}, three.map(a => ({...a, avg_hr: a.avg_hr - 12})), 185).v > H.v, "a lower heart rate at the same pace is fitter");
// a runner whose race and easy runs agree gets about the same number both ways
for (const [sec5k, easy] of [[1200, 505], [1500, 615], [1800, 725]]){ const a = est({prDist: "5k", prSec: sec5k}).v, b = est({}, [2, 4, 6].map(k => run(k, 4, easy, Math.round(185 * (.64 * .67 + .37)))), 185).v; t(Math.abs(a - b) <= 3, "race and heart rate agree for a " + sec5k + " s 5K (" + a + " and " + b + ")"); }
// what never counts
for (const [name, x] of [["Strava runs", {source: "strava"}], ["Strava copies", {origin: "strava"}], ["sample runs", {source: "sample"}], ["treadmill", {name: "Treadmill run"}], ["trails", {name: "Trail run"}], ["hills", {elev_ft: 900}], ["reps", {work_pace: 400}], ["no heart rate", {avg_hr: 0}], ["a watch slipping", {avg_hr: 80}], ["six weeks ago", {date: add(TODAY, -60)}]]) t(est({}, three.map((a, i) => ({...a, ...x, ...(x.date ? {date: add(x.date, i)} : {})})), 185) === null, name + " don't count");
t(est({}, [run(3, 3.11, 480, 170, {name: "Turkey Trot race", source: "strava"})]) === null, "a Strava race doesn't count either");
t(est({}, three.map(a => ({...a, minutes: a.mi * 18})), 185) === null, "walks don't count");
// a race run in the app beats the typed time; the fittest one wins; an old typed time gives way to runs and then says it's old
const R = est({prDist: "10k", prSec: 3300}, [run(10, 3.11, 482, 172, {name: "Parkrun"}), run(40, 3.11, 540, 170, {name: "5K race"})]); t(R.by === "race" && R.key === "5k" && R.date === add(TODAY, -10), "the best recent race wins");
const OLD = {start: add(TODAY, -200), built: add(TODAY, -200), fitAt: add(TODAY, -200), prDist: "10k", prSec: 3000}; t(est(OLD).old === true, "an old race time says so"); t(est(OLD, three, 185).by === "hr", "fresh runs beat an old race time");
// beside people their age
const C = (sex, age, prSec) => (est({sex, age, prDist: "5k", prSec}) || {}).cmp;
t(C("x", 35, 1500) === null && C("m", 19, 1500) === null && C("m", 81, 1900) === null, "no comparison without a matching group");
t(C("f", 45, 1980).word === "About average" && C("m", 45, 1980).word !== "About average", "the same time reads differently for women and men");
t(C("f", 65, 2160).word === "Above average" && C("f", 25, 2160).word === "Below average" || C("f", 65, 2160).word === "Well above average", "a 36:00 5K is above average at 65, not at 25");
for (const sex of ["m", "f"]) for (const age of [20, 29, 30, 44, 59, 60, 79]){ let prev = 0; for (let s = 3000; s >= 900; s -= 60){ const V = est({sex, age, prDist: "5k", prSec: s}); if (!V) continue; t(V.cmp.at >= prev - 1e-9 && V.cmp.at > 0 && V.cmp.at < 1, sex + age + " " + s + ": the marker only moves right as they get faster"); prev = V.cmp.at; } }
if (process.argv[1] === fileURLToPath(import.meta.url)){ console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " VO2 max checks passed"); process.exit(bad ? 1 : 0); }
export default bad;
