// What each kind of workout becomes on a watch (Dec 21, 2026): Garmin (garminWorkout) and Apple Watch (appleWorkout, appleWeek).
// Only plan.js, no server. Apple's own answer to the same workouts comes from tools/watch-test on a Mac. Run: node tests/watch_steps.mjs
import assert from "node:assert/strict";
import "../units.js"; import "../plan.js";
const HP = globalThis.HP; let bad = 0; const t = (ok, n) => { console.log((ok ? "ok   " : "FAIL ") + n); if (!ok) bad++; };
const plan = (goal, o = {}) => HP.buildPlan({name: "C", goal, raceDate: "2027-04-04", weekly: 20, longest: 8, prDist: "5k", prTime: 1500, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 170,
  start: "2026-12-14", built: "2026-12-14", pv: 4, hours: 8, fitLevel: "some", swimLevel: "ok", longRide: 25, cardio: 3, ...o}, "2026-12-21");
const P = Object.fromEntries(["5k", "marathon", "hyrox", "tri_olympic", "swim", "bike", "everyday"].map(g => [g, plan(g)]));
P.new5k = plan("5k", {weekly: 0, longest: 0, liftExp: "New"});
const all = Object.entries(P).flatMap(([g, p]) => p.weeks.flatMap(w => w.days.flatMap(d => d.sessions.map(s => ({g, p, s, date: d.date})))));
const find = (type, re) => all.find(x => x.s.type === type && re.test(x.s.title)), G = x => HP.garminWorkout(x.p, x.s, {}, null, x.date), A = (x, u) => HP.appleWorkout(x.p, x.s, {}, null, x.date, u);
const gs = x => G(x).segments[0].steps, kids = b => (b || {}).steps || [];

{ const x = find("lift", /full body|lower|upper/), g = G(x), s = gs(x), a = A(x);
  t(g.sport === "STRENGTH_TRAINING" && s.length === x.s.steps.length && s.every(b => b.repeatValue > 1), "lift, Garmin: a repeat for each exercise (" + s.length + ")");
  t(s.every(b => /REST/.test(kids(b)[1].intensity)), "lift, Garmin: a rest after every set");
  t(a.act === "strength" && a.loc === "indoor" && a.blocks.length === s.length && a.blocks.every((b, i) => b.n === s[i].repeatValue), "lift, Apple: the same sets");
  t(a.blocks.every(b => b.steps[0].work && / · /.test(b.steps[0].name) && !b.steps[0].sec && !b.steps[1].work), "lift, Apple: the set is named with its reps and waits for the athlete (" + a.blocks[0].steps[0].name + ")"); }
{ const x = find("workout", /800s|repeats/), a = A(x), b = a.blocks.find(b => b.n > 1);
  t(a.act === "running" && a.loc === "outdoor" && a.warm && a.cool, "intervals, Apple: warm-up and cool-down");
  t(b && (b.steps[0].m || b.steps[0].sec) && (b.steps[0].mps || b.steps[0].hr) && !b.steps[1].work, "intervals, Apple: reps with a distance, a target and a recovery (" + JSON.stringify(b && b.steps[0]) + ")");
  t(!b.steps[0].mps || b.steps[0].mps[0] < b.steps[0].mps[1], "a pace target runs slow to fast, as Apple wants"); }
{ const x = find("workout", /km at race effort/), b = gs(x).find(s => s.steps); t(b.repeatValue === 8 && kids(b)[0].durationValue === 1000, "8 × 1 km: eight reps of 1000 m, not one of 8 km"); }
{ const x = find("workout", /Fartlek/), s = gs(x), i = s.findIndex(b => b.steps); t(i > 0 && i < s.length - 1, "fartlek: the pick-ups sit inside the run"); }
{ const x = find("swim", /Technique|Threshold/), s = gs(x), a = A(x); t(G(x).sport === "LAP_SWIMMING" && s.some(b => kids(b).some(k => k.durationType === "FIXED_REST")), "swim, Garmin: reps with timed wall rests");
  t(a.act === "swimming" && a.blocks.some(b => b.n > 1 && b.steps[0].m > 0 && b.steps[1].sec > 0), "swim, Apple: the same reps and rests"); }
{ const m = (o, u) => { const a = A(o, u); return [a.warm, ...a.blocks.flatMap(b => b.steps), a.cool].filter(Boolean); }, f = find("workout", /Fartlek/), w = find("swim", /Technique/), k = find("workout", /km at race effort/);
  t(m(f, "imperial").every(s => !s.m || s.mi) && m(f, "metric").every(s => !s.mi) && !/\d/.test(m(f, "imperial")[0].name), "Apple: miles for a member on miles, metres for one on km, and the name never says another distance");
  t(m(w, "imperial").some(s => s.yd === 50) && m(w, "metric").every(s => !s.yd), "Apple: a 50 yard rep says 50 yards"); t(m(k, "imperial").some(s => s.m === 1000 && !s.mi), "Apple: a 1 km rep stays 1 km"); }
{ const x = find("bike", /intervals · 1 h 10|intervals · 55/) || find("bike", /intervals/), a = A(x); t(G(x).sport === "CYCLING" && a.act === "cycling" && a.blocks.some(b => b.n > 1 && b.steps[0].sec > 0), "ride: work and easy blocks on both"); }
{ const x = find("easy", /Brick run/), r = all.find(y => y.date === x.date && y.s.type === "bike"); t(r && A(r).act === "cycling" && A(x).act === "running", "brick: the ride and the run go as two workouts, in order"); }
{ const x = find("hyrox", /intervals/), a = A(x), r = find("race", /HYROX/), ra = A(r); t(a.act === "mixed" && a.blocks.length === 8, "HYROX intervals: run and station take turns");
  t(gs(r).length === 16 && ra.blocks.length === 16 && ra.blocks.every(b => b.steps[0].name), "HYROX race day: 8 runs and 8 stations by name"); }
{ const x = find("cardio", /Circuit/), a = A(x); t(a.act === "hiit" && a.blocks.some(b => b.n > 1 && b.steps.length > 3), "circuit: rounds of named moves"); }
{ const x = {p: P["5k"], date: "2026-12-22", s: {type: "walk", title: "Brisk walk · 30 min", min: 30, why: "x", steps: [["Brisk walk for 30 min", null, null]]}}, a = A(x); t(a.act === "walking" && a.blocks[0].steps[0].sec === 1800, "walk: 30 minutes"); }
t(["swim", "bike"].every(g => all.some(x => x.g === g && x.s.type === "race" && G(x))) && !all.some(x => x.g === "tri_olympic" && x.s.type === "race" && G(x)), "swim and bike race days go over; a triathlon race day doesn't");

// every workout of every plan
let empty = 0, long = 0, apart = 0, n = 0, metric = 0;
for (const x of all){ const g = G(x), a = A(x); if (!g !== !a){ apart++; continue; } if (!g) continue; n++;
  const st = [a.warm, ...a.blocks.flatMap(b => b.steps), a.cool].filter(Boolean); if (!a.blocks.length || st.some(s => !s.name || s.sec <= 0 || s.m <= 0 || /undefined|NaN|null/.test(JSON.stringify(s)))) empty++;
  if (st.some(s => s.name.length > 60) || a.name.length > 80) long++;
  if (/\d (mi|yd|lb)\b/.test([a.name, ...[].concat(...(A(x, "metric") ? [[A(x, "metric").warm, ...A(x, "metric").blocks.flatMap(b => b.steps)]] : [])).filter(Boolean).map(s => s.name)].slice(1).join(" "))) metric++; }
t(!apart, "both watches get the same workouts (" + n + " in 8 plans)"); t(!empty, "no step without a name or with a broken number"); t(!long, "names short enough for a watch"); t(!metric, "a member on km sees no miles, yards or lb in the steps (" + metric + ")");
const plain = x => HP.garminWorkout(x.p, x.s, {}, null, x.date, undefined, true).segments[0].steps;
t(["swim", "bike", "hyrox"].every(k => { const x = all.find(y => y.s.type === k && gs(y).length > 1); return x && plain(x).length === 1; }) && plain(find("lift", /full body|lower|upper/)).every(s => !s.steps), "the plain version Garmin always took is still there as the fallback");

{ const p = P.hyrox, w = HP.appleWeek(p, [], "2026-12-21", "imperial"), keys = w.map(x => x.key);
  t(w.length > 4 && w.every(x => x.date >= "2026-12-21" && x.date <= "2026-12-27") && new Set(keys).size === keys.length, "the week: next 7 days, each once (" + w.length + ")");
  t(HP.appleWeek(p, [], "2026-12-21", "imperial", (d, i) => d + "-" + i === keys[0]).length === w.length - 1, "a done workout is left out");
  t(JSON.stringify(HP.appleWeek(plan("hyrox"), [], "2026-12-21", "imperial")) === JSON.stringify(w), "the same plan gives exactly the same week, so nothing is sent again"); }
// Include every swap, even those never picked by a stock template. Generate sport-specific
// prescriptions separately (e.g. dryland, HYROX, equipment substitutions and longer lifts).
{
  const lines = new Set(HP.exAll().map(({name}) => name + " 3 × 10"));
  for (const {steps} of Object.values(HP.LIFTS)){
    for (const line of steps) lines.add(line);
    for (const family of HP.SPORT_FAMS) for (const beginner of [true, false]){
      for (const line of HP.liftBias(steps, family, beginner, "Build").steps) lines.add(line);
    }
  }
  for (const goal of Object.keys(HP.RACES)) for (const liftExp of ["New", "Some", "Lots"]) for (const liftGear of ["gym", "home", "db"]){
    const p = plan(goal, {built: "2026-12-21", liftExp, liftGear, lifts: 4, liftMin: 60});
    for (const w of p.weeks) for (const d of w.days) for (const s of d.sessions){
      if (s.type === "lift") for (const [line] of s.steps) lines.add(line);
    }
  }
  // No verified equivalent without prescribing extra equipment, changing the move or choosing one option.
  const textOnly = new Set([
    "Nordic hamstring curl", "Landmine press", "Assisted pull-ups", "Negative pull-ups", "Band pulldown",
    "Lat pulldown or band row", "Short-lever Copenhagen plank", "Hollow hold", "Cable lateral raise", "Suitcase carry",
    "Curls + triceps", "Arms superset", "Overhead triceps extension", "Pull-ups or lat pulldown", "Pull-ups or band pulldown",
  ]);
  const seen = new Set();
  for (const line of lines){
    const name = line.split(/\s+\d+\s*×/)[0];
    seen.add(name);
    const x = {p: P.hyrox, s: {type: "lift", title: "Strength", steps: [[line]]}, date: "2026-12-21"};
    const block = gs(x)[0], active = block.steps ? block.steps[0] : block;
    for (const step of [active, plain(x)[0]]){
      assert.ok(name.trim() && step.description.startsWith(name), line);
    }
    assert.equal(!!active.exerciseCategory, !textOnly.has(name), line);
    assert.equal(!!active.exerciseName, !textOnly.has(name), line);
  }
  for (const name of [...textOnly, "Wall balls", "Walking lunges with a sandbag", "Band pull-aparts", "Push press"]) assert.ok(seen.has(name), name);
  const custom = {p: P.hyrox, s: {type: "lift", steps: ["  ", "Bench press or push-ups 2 × 5", "Unlisted hold"]}};
  for (const steps of [gs(custom), plain(custom)]){
    assert.deepEqual(steps.map(b => (b.steps || [b])[0].description), custom.s.steps.slice(1));
    assert.ok(steps.every(b => !(b.steps || [b])[0].exerciseName));
  }
  const bare = gs({...custom, s: {type: "lift", steps: [" Romanian deadlift "]}})[0];
  assert.deepEqual([bare.exerciseCategory, bare.exerciseName, bare.description], ["DEADLIFT", "ROMANIAN_DEADLIFT", "Romanian deadlift"]);
  // Dec 30: names that say the equipment only where the member has it, and a retry without the names Garmin added later
  const one = (name, liftGear, how) => { const p = {...P.hyrox, profile: {...P.hyrox.profile, liftGear}}, b = HP.garminWorkout(p, {type: "lift", title: "Strength", steps: [[name + " 3 × 10"]]}, {}, null, "2026-12-21", "imperial", how).segments[0].steps[0]; return (b.steps || [b])[0].exerciseName || null; };
  assert.deepEqual(["gym", "db", "home"].map(g => one("Hip thrust", g)), ["BARBELL_HIP_THRUST_WITH_BENCH", null, null]);
  assert.deepEqual(["gym", "db", "home"].map(g => one("Single-leg RDL", g)), ["SINGLE_LEG_ROMANIAN_DEADLIFT_WITH_DUMBBELL", "SINGLE_LEG_ROMANIAN_DEADLIFT_WITH_DUMBBELL", null]);
  assert.deepEqual([undefined, "known", true].map(h => one("Bulgarian split squat", "gym", h)), ["BULGARIAN_SPLIT_SQUAT", null, null]);
  assert.deepEqual([undefined, "known", true].map(h => one("Walking lunge", "gym", h)), ["WALKING_LUNGE", "WALKING_LUNGE", null]);
  console.log("ok   Garmin strength: " + seen.size + " distinct names, including all swaps and text-only retries");
}
console.log(bad ? bad + " FAILED" : "all ok"); process.exit(bad ? 1 : 0);
