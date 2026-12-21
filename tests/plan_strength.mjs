// Strength that progresses (Dec 21, 2026, Build 11; launch/plan-grid-dec21.md "Every sport" gap 1). New plans (p.pv 4):
//   1 every planned lift changes over the plan: foundation (lighter, more reps) -> build (more sets) -> peak (heaviest), for running,
//     triathlon, HYROX, cycling, swimming and everyday plans
//   2 lighter weeks and the taper keep the block's reps with one set less; a level "New" member never gets more than 3 sets or under 8 reps
//   3 equipment: "No equipment" has no barbell, dumbbell or machine moves; "Dumbbells" has no barbell or machine; no exercise twice in a session
//   4 session length: 30 min keeps 3 exercises, 60 min adds one, the session's minutes (and a "· 40 min" title) follow
//   5 every step stays "Name sets × reps" so the app can track it; titles never change (heavy-leg and light rules read them)
//   6 pv 3 plans: lifts exactly as before
// Run: node tests/plan_strength.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0, n = 0;
const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 300))); if (!ok) bad++; };
const mon = "2026-12-21", add = HP.addDays;
const prof = o => ({name: "T", age: 34, sex: "f", weight: 150, height: 66, weekly: 20, longest: 7, days: [0, 1, 2, 4, 5, 6], longDay: 5, lifts: 2, liftExp: "Some",
  hours: 8, fitLevel: "some", swimLevel: "ok", longRide: 25, start: mon, built: mon, pv: 4, raceDate: add(mon, 16 * 7 - 2), ...o});
const GOALS = [["half"], ["marathon"], ["5k"], ["tri_sprint"], ["tri_half"], ["tri_full"], ["hyrox"], ["bike", {bikeEvent: "62"}], ["swim", {swimEvent: "1500"}],
  ["everyday", {raceDate: null, cardio: "mix", bodyGoal: "maintain"}], ["everyday", {raceDate: null, cardio: "own", otherSport: "soccer", bodyGoal: "maintain"}]];
const lifts = pl => pl.weeks.map(w => ({w, ls: w.days.flatMap(d => d.sessions.filter(s => s.type === "lift"))}));
const sets = st => +((/ (\d+) × /.exec(st) || [])[1] || 0), reps = st => +((/ × (\d+)(?! s)\b/.exec(st) || [])[1] || 0);
const STEP = /^.+ \d+ × (\d+|max)\b/;

// 1 progression in every kind of plan
for (const [g, x] of GOALS) for (const lvl of ["New", "Some", "Lots"]){
  const pl = HP.buildPlan(prof({goal: g, liftExp: lvl, ...(x || {})}), mon), L = lifts(pl);
  const byT = {}; L.forEach(({w, ls}) => !/lighter|Taper|Race week/.test(w.phase) && ls.forEach(s => (byT[s.title] = byT[s.title] || new Set()).add(JSON.stringify(s.steps))));
  t(Object.values(byT).some(v => v.size > 1), "1 " + g + (x && x.otherSport ? " (" + x.otherSport + ")" : "") + " · " + lvl + ": lifts change over the plan", JSON.stringify(Object.keys(byT)));
  const all = L.flatMap(({ls}) => ls).filter(s => /^(Strength|HYROX strength|Dryland strength)\b/.test(s.title));
  const badStep = all.flatMap(s => s.steps.map(z => z[0])).find(z => !STEP.test(z) && !/ m$| m,|lower slowly/.test(z));
  t(!badStep, "5 " + g + " · " + lvl + ": every step reads Name sets × reps", badStep);
  if (lvl === "New"){ const over = all.flatMap(s => s.steps.map(z => z[0])).find(z => /^Strength/.test(z) ? false : sets(z) > 3 && !/wall ball|sled|sandbag/i.test(z));
    t(!over, "2 " + g + " · New: never more than 3 sets", over); }
}

// 1 the order: a running plan's main lift goes 3 × 10 -> 4 × 8 -> 4 × 6 -> 4 × 5 (Some), its light weeks one set less
{
  const pl = HP.buildPlan(prof({goal: "half", days: [0, 2, 4, 6], longDay: 6, liftDays: [1, 3]}), mon), L = lifts(pl);
  const bench = L.map(({w, ls}) => [w.phase, (ls.flatMap(s => s.steps.map(z => z[0])).find(z => /^Bench press/.test(z)) || "")]);
  const at = ph => bench.filter(([p]) => p === ph).map(([, z]) => z);
  t(at("Base")[0] === "Bench press 3 × 10", "1 half · Some: base weeks bench 3 × 10", at("Base")[0]);
  t(at("Build").includes("Bench press 4 × 8") && at("Build").includes("Bench press 4 × 6"), "1 half · Some: build weeks go 4 × 8 then 4 × 6", at("Build").join(", "));
  t(at("Peak").every(z => z === "Bench press 4 × 5"), "1 half · Some: peak weeks bench 4 × 5", at("Peak").join(", "));
  const lt = bench.map(([p, z], i) => /lighter/.test(p) ? [z, bench[i - 1][1]] : null).filter(Boolean);
  t(lt.length && lt.every(([z, y]) => sets(z) === sets(y) - 1 && reps(z) === reps(y)), "2 lighter weeks: one set less than the week before, same reps", lt.map(x => x.join(" <- ")).join(", "));
  const tp = bench.filter(([p]) => /Taper|Race week/.test(p)).map(([, z]) => z).filter(Boolean);
  t(tp.length && tp.every(z => sets(z) <= 3 && reps(z) === 5), "2 taper: peak reps, fewer sets", tp.join(", "));
  const why = L.find(({w}) => w.phase === "Build").ls[0].why;
  t(/^Build block:/.test(why), "1 the session says which block it is", why);
  const lots = lifts(HP.buildPlan(prof({goal: "half", liftExp: "Lots", days: [0, 2, 4, 6], longDay: 6, liftDays: [1, 3]}), mon));
  t(lots.some(({w, ls}) => w.phase === "Peak" && ls.some(s => s.steps.some(z => z[0] === "Bench press 5 × 3"))), "1 half · Years: peak bench 5 × 3");
}

// 3 equipment, 4 length
const BAR = /\b(back squat|front squat|deadlift|bench press|overhead press|trap-bar|leg press|lat pulldown|cable)\b/i, DB = /dumbbell|goblet/i;
for (const [g, x] of GOALS) for (const gear of ["db", "home"]) for (const len of [30, 45, 60]){
  const pl = HP.buildPlan(prof({goal: g, liftGear: gear, liftMin: len, ...(x || {})}), mon);
  const all = lifts(pl).flatMap(({ls}) => ls).filter(s => /^(Strength|Dryland strength)\b/.test(s.title));
  const names = all.flatMap(s => s.steps.map(z => z[0].replace(/ \d+ ×.*$/, "")));
  const wrong = names.filter(z => /^Romanian deadlift|^Dumbbell Romanian deadlift|^Single-leg RDL/.test(z) ? gear === "home" && /dumbbell|^Romanian/i.test(z) : (BAR.test(z) && !/^Dumbbell/.test(z)) || (gear === "home" && DB.test(z)));
  t(!wrong.length, "3 " + g + " · " + gear + " · " + len + " min: no " + (gear === "home" ? "weights" : "barbell or machine"), [...new Set(wrong)].join(", "));
  const dup = all.find(s => new Set(s.steps.map(z => z[0].replace(/ \d+ ×.*$/, ""))).size < s.steps.length);
  t(!dup, "3 " + g + " · " + gear + ": no exercise twice in one session", dup && dup.steps.map(z => z[0]).join("; "));
  const minOk = all.every(s => s.min === len && (!/· \d+ min/.test(s.title) || s.title.includes("· " + len + " min")));
  t(minOk, "4 " + g + " · " + len + " min: session minutes and title follow", all.map(s => s.title + "/" + s.min).find(Boolean));
  if (len === 30) t(all.every(s => s.steps.length === 3), "4 " + g + " · 30 min: 3 exercises", all.map(s => s.steps.length).join(","));
}
{
  const a = lifts(HP.buildPlan(prof({goal: "half", days: [0, 2, 4, 6], longDay: 6, liftDays: [1, 3]}), mon)), b = lifts(HP.buildPlan(prof({goal: "half", days: [0, 2, 4, 6], longDay: 6, liftDays: [1, 3], liftMin: 60}), mon));
  t(a.every(({ls}, i) => ls.every((s, j) => b[i].ls[j].steps.length === s.steps.length + 1 && b[i].ls[j].title === s.title)), "4 60 min: one more exercise, same titles");
}

// 6 pv 3 unchanged: no progression, no equipment swaps
{
  const pl = HP.buildPlan(prof({goal: "half", pv: 3, liftGear: "home", liftMin: 30, days: [0, 2, 4, 6], longDay: 6, liftDays: [1, 3]}), mon);
  const all = lifts(pl).filter(({w}) => !/lighter|Taper|Race week/.test(w.phase)).flatMap(({ls}) => ls);
  const by = {}; all.forEach(s => (by[s.title] = by[s.title] || new Set()).add(JSON.stringify(s.steps)));
  t(Object.values(by).every(v => v.size === 1) && all.some(s => s.steps.some(z => /^Back squat 4 × 5$|^Bench press 4 × 6$/.test(z[0]))), "6 pv 3: same lifts every week, as before");
}
console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
