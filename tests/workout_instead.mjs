// A workout that isn't exactly the planned one (Dec 22, 2026). Matthew: someone starting her workouts on an Oura Ring, with an
// Apple Watch linked too, still saw "not completed" on Today. Pure checks, no server:
//   1. what counts as the planned lift (Pilates, circuits, "Other" from a ring), and what is shown as done instead (yoga, a ride)
//   2. pushes and the week row never call such a day missed; a hard-enough swap isn't moved, a light one still is
//   3. every activity name Oura or Apple Health sends lands on the same type
//   4. one workout from the ring and the watch is one workout, even when each calls it something else
//   5. Apple Health times: UTC from the iPhone app lands on the member's own day and clock, and one workout is saved once
//   6. "What was this?": when it's asked, what a class counts for, what it never replaces, and remembering the answer
//   node tests/workout_instead.mjs
import {fileURLToPath} from "node:url";
import "../units.js";
import "../plan.js";
import {SPORT, sameWorkout, keepKind} from "../api/devices.mjs";
import {wType, sameHealthKitWorkout, sameAppleCopy, normalize} from "../api/apple_health.mjs";
import {eveningCopy, comebackLine} from "../api/member_push.mjs";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-12-22";
const plan = HP.buildPlan({goal: "half", raceDate: "2027-03-28", days: [1, 3, 5, 6], longDay: 6, weekly: 22, longest: 9, age: 30, lifts: 2, liftDays: [0, 2], start: "2026-12-07", built: "2026-12-07", pv: 4}, today);
const find = type => plan.weeks.flatMap(w => w.days).find(d => d.sessions.length === 1 && d.sessions[0].type === type);
const act = (date, sport, minutes, o = {}) => ({id: "a1", source: "oura", date, type: SPORT(sport), sport, name: sport.replace(/_/g, " "), minutes, mi: 0, ...o});
const lift = find("lift"), long = find("long"), easy = find("easy");
t(lift && long && easy, "the test plan has a lift, a long run and an easy run alone on a day");

// 1. the lift day
for (const s of ["strength_training", "crossTraining", "functionalStrengthTraining", "HighIntensityIntervalTraining", "core_training", "pilates", "barre", "other", "workout"]) {
  const a = act(lift.date, s, 45), m = HP.dayMatches(plan, [a], lift.date);
  t(m[0] && m[0].id === "a1", "lift day: 45 min of " + s + " counts as done");
}
t(!HP.dayMatches(plan, [act(lift.date, "pilates", 10)], lift.date)[0], "lift day: 10 min of Pilates doesn't");
for (const s of ["yoga", "walking", "cycling", "running", "boxing", "swimming", "dance", "cardio_training"]) {
  const a = act(lift.date, s, 45), x = HP.insteadOf(plan, [a], lift.date);
  t(!HP.dayMatches(plan, [a], lift.date)[0] && x[0] && x[0].id === "a1", "lift day: 45 min of " + s + " is what they did instead, not the lift");
}
t(!HP.dayMatches(plan, [act(long.date, "cycling", 90)], long.date)[0] && HP.insteadOf(plan, [act(long.date, "cycling", 90)], long.date)[0].enough, "long run day: a 90 min ride is shown instead, and is enough work for the day");
t(!HP.insteadOf(plan, [act(long.date, "walking", 15)], long.date)[0], "long run day: a 15 min walk is just a walk");
t(!HP.insteadOf(plan, [act(lift.date, "yoga", 45)], lift.date)[0].enough, "45 min of yoga is lighter than the lift, so the lift can still move");
t(HP.dayMatches(plan, [act(easy.date, "pickleball", 70)], easy.date)[0].sub === "Racquet sport", "the easy day rule is unchanged");
{ const both = [act(lift.date, "strength_training", 50, {id: "real"}), act(lift.date, "yoga", 30, {id: "y"})];
  t(HP.dayMatches(plan, both, lift.date)[0].id === "real" && !Object.keys(HP.insteadOf(plan, both, lift.date)).length, "the real lift wins and the yoga stays an extra"); }
{ const p = [act(lift.date, "pilates", 50, {id: "p"}), act(lift.date, "strength_training", 40, {id: "real"})];
  t(HP.dayMatches(plan, p, lift.date)[0].id === "real", "the real lift wins over Pilates listed before it"); }
{ const race = plan.weeks.flatMap(w => w.days).find(d => d.sessions.some(s => s.type === "race"));
  t(!Object.keys(HP.insteadOf(plan, [act(race.date, "cycling", 120)], race.date)).length, "nothing is ever shown instead of a race"); }
t(/instead of/i.test(HP.actSummary(plan, [act(lift.date, "yoga", 45)], act(lift.date, "yoga", 45), lift.date).lines.join(" ")), "the workout's own summary says what it was instead of");

// 1b. strength on a walk or cardio day (Dec 28, a member's report: it showed as "Brisk walk, done, on target")
{ const wp = HP.buildPlan({goal: "everyday", days: [0, 3, 6], longDay: 6, lifts: 3, liftExp: "Some", cardio: "walk", fitLevel: "some", start: "2026-12-14", built: "2026-12-15", pv: 3}, today);
  const w = wp.weeks.flatMap(x => x.days).find(d => d.sessions.length === 1 && d.sessions[0].type === "walk"), D = w.date;
  const L = (minutes, o = {}) => act(D, "traditional_strength_training", minutes, {id: "l", type: "lift", ...o}), W = act(D, "walking", 50, {id: "w"});
  const m = HP.dayMatches(wp, [L(71)], D);
  t(m[0] && m[0].id === "l" && m[0].sub === "Strength", "walk day: strength still covers the day, and is called strength");
  t(HP.dayMatches(wp, [L(20)], D)[0], "walk day: a day a short lift already ticked off stays ticked off");
  t(["l", "w"].every(first => { const x = HP.dayMatches(wp, first === "l" ? [L(71), W] : [W, L(71)], D)[0]; return x.id === "w" && !x.sub; }), "walk day: a real walk is the planned walk, whichever synced first");
  t(!HP.dayMatches(wp, [W], D)[0].sub, "walk day: a walk is still simply done");
  const said = act(D, "other", 60, {id: "s", said: "lift"}); t(HP.dayMatches(wp, [said], D)[0].sub === "Strength", "walk day: a workout they named strength is called strength too");
  const sum = HP.actSummary(wp, [L(71)], L(71), D).lines.join(" "); t(/in place of today's/.test(sum) && !/same aerobic/.test(sum), "its own summary says what it took the place of");
  const f = HP.feedback(wp, [L(71)], HP.addDays(D, 1), {}); t(!f.assess[D + "-0"], "strength is never graded on target as a walk");
  const circ = {...wp, weeks: wp.weeks.map(x => ({...x, days: x.days.map(d => d.date === D ? {...d, sessions: [{type: "cardio", title: "Circuit · 25 min", min: 25, steps: []}]} : d)}))};
  t(HP.dayMatches(circ, [L(40)], D)[0] && !HP.dayMatches(circ, [L(40)], D)[0].sub, "a circuit done as strength is the circuit"); }

// 2. pushes and the week row
const none = new Set(), next = HP.addDays(lift.date, 1), yoga = [act(lift.date, "yoga", 45)];
t(eveningCopy(plan, [], lift.date, none) && !eveningCopy(plan, yoga, lift.date, none), "no 'still open' reminder after another workout");
t(comebackLine(plan, [], next, none) && !comebackLine(plan, yoga, next, none), "no 'Yesterday got away' after another workout");
t(HP.dayBlocks(plan, lift.date, [], next)[0].state === "missed" && HP.dayBlocks(plan, lift.date, [], next, HP.insteadOf(plan, yoga, lift.date))[0].state === "instead", "the week row says instead, not missed");

// 3. one name, one type
for (const s of ["Traditional Strength Training", "Functional Strength Training", "Cross Training", "High Intensity Interval Training", "HIIT", "Core Training", "Pilates", "Yoga", "Running", "Cycling", "Swimming", "Walking", "Cross Country Skiing", "Elliptical", "Rowing", "Other"])
  t(SPORT(s) === wType(s) && SPORT(s.replace(/ /g, "_").toLowerCase()) === SPORT(s), s + " is the same type from Oura and Apple Health (" + SPORT(s) + ")");
t(SPORT("Cross Country Skiing") === "other", "cross country skiing isn't strength");

// 4. ring + watch
const D = "2026-12-21", ring = {source: "oura", date: D, type: "other", sport: "other", name: "Other", mi: 0, minutes: 46, start_local: D + "T17:02"}, watch = {source: "apple", date: D, type: "lift", sport: "Traditional Strength Training", name: "Traditional Strength Training", mi: 0, minutes: 44, start_local: D + "T17:04"};
t(sameWorkout(ring, watch) && sameWorkout(watch, ring) && sameHealthKitWorkout(ring, watch), "ring says Other, watch says Strength, same start: one workout");
t(keepKind(ring, watch).type === "lift" && keepKind(ring, watch).minutes === 46 && keepKind(watch, ring).type === "lift", "the more exact name is kept");
t(!sameWorkout(ring, {...watch, start_local: D + "T18:30"}) && !sameHealthKitWorkout(ring, {...watch, start_local: D + "T18:30"}), "a second workout later that day stays its own workout");
t(!sameWorkout({...ring, start_local: null}, watch), "without start times different kinds are never joined");
t(!sameWorkout({...ring, type: "bike"}, {...watch, type: "run"}), "a ride and a run are never joined");
t(!sameWorkout(ring, {...watch, source: "strava"}), "a Strava copy is only joined with the same kind");
t(keepKind({...ring, sport: "rowing", name: "Rowing"}, watch).name === "Rowing", "a workout the ring could name keeps its name");

// 5. the clock
{ const wk = (start, o = {}) => ({uuid: "11111111-2222-3333-4444-555555555555", start, duration: "80 min", type: "Cycling", ...o}), one = async (w, tz) => (await normalize({workouts: [w]}, tz)).workouts[0], NY = "America/New_York";
  for (const [z, tz, want, what] of [["2026-12-20T15:09:00Z", NY, "2026-12-20T10:09", "a morning ride"], ["2026-12-19T01:52:00Z", NY, "2026-12-18T20:52", "an evening workout stays on its own day"],
    ["2026-07-10T01:00:00Z", NY, "2026-07-09T21:00", "summer time"], ["2026-12-19T20:00:00Z", "Australia/Sydney", "2026-12-20T07:00", "a member 11 hours ahead of UTC"], ["2026-12-20T10:00:00Z", "Europe/London", "2026-12-20T10:00", "a member on UTC"]]){
    const w = await one(wk(z), tz); t(w.start_local === want && w.date === want.slice(0, 10), "UTC time from the iPhone app, " + what + ": " + z + " is " + want + " (" + w.start_local + ")"); }
  const off = await one(wk("2026-12-20T10:09:00-05:00"), "Europe/London"), utc = await one(wk("2026-12-20T15:09:00Z"), NY);
  t(off.start_local === "2026-12-20T10:09" && off.uid === utc.uid, "a time with its own offset is read as sent, and keeps the same id either way");
  const oura = {source: "oura", date: "2026-12-20", type: "bike", sport: "cycling", name: "Cycling", mi: 0, minutes: 80, start_local: "2026-12-20T10:09"};
  t(sameHealthKitWorkout(oura, utc) && sameWorkout(oura, utc), "the ring's ride and the watch's ride are one workout");
  const night = (await normalize({hrv: [{date: "2026-12-20T03:30:00Z", value: 60}], sleep: [{start: "2026-12-20T04:00:00Z", end: "2026-12-20T12:00:00Z", value: "core"}]}, NY)).samples;
  t(night.find(x => x.kind === "hrv").date === "2026-12-19" && night.find(x => x.kind === "sleep").date === "2026-12-20", "late-evening HRV stays on its day, the night counts for the morning");
  const again = await one(wk("2026-12-20T15:09:00Z", {uuid: "99999999-2222-3333-4444-555555555555"}), NY), old = {source: "apple", ext_id: utc.uid, type: "bike", minutes: 80};
  t(sameAppleCopy({...old, start_local: utc.start_local}, again) && sameAppleCopy({...old, start_local: "2026-12-20T15:09"}, again), "a second Apple copy is the same workout, also beside a row saved with the UTC clock");
  t(!sameAppleCopy({...old, start_local: utc.start_local, minutes: 40}, again) && !sameAppleCopy({...old, start_local: "2026-12-20T17:00"}, again) && !sameAppleCopy({...old, type: "run", start_local: utc.start_local}, again), "a different length, start or kind is a different workout"); }

// 6. "What was this?" An easy ride and an upper body lift on one day, and a 56 minute "rowing" from the ring that was a class
{ const mk = (sessions, race) => ({...plan, raceDate: race ? plan.raceDate : null, weeks: plan.weeks.map(w => ({...w, days: w.days.map(d => d.date === lift.date ? {...d, sessions} : d)}))});
  const RIDE = {type: "bike", title: "Easy ride · 20 min", min: 20, steps: []}, UP = {type: "lift", title: "Upper body", min: 45, steps: []}, LONG = {type: "bike", title: "Long ride · 60 min", min: 60, steps: []}, TEMPO = {type: "bike", title: "Tempo ride · 45 min", min: 45, steps: []};
  const D = lift.date, row = (o = {}) => act(D, "rowing", 56, {start_local: D + "T05:02", ...o}), P = mk([RIDE, UP], true), M = (p, a) => HP.dayMatches(p, [a], D);
  t(!M(P, row())[0] && HP.insteadOf(P, [row()], D)[0] && HP.askWhat(P, [row()], row()) && HP.guessSaid(row()) === "cardio", "unanswered: shown as done instead, still counted, and the sheet asks");
  const c = row({said: "class", rpe: 7}), m = M(P, c), op = HP.optionalOn(P, [c], D);
  t(m[0] && m[0].sub === "Class" && !m[1] && op[1] && !op[0], "a class takes the place of the easy ride and makes the lift optional");
  t(HP.loadOf(c) === 56 * 7 && HP.loadOf(row({said: "class"})) === 56 * 6, "its effort is the one they gave, or a class's usual effort");
  t(!eveningCopy(P, [c], D, none), "no 'still open' reminder for the optional lift");
  for (const race of [true, false]) t(!M(mk([LONG], race), c)[0] && HP.insteadOf(mk([LONG], race), [c], D)[0], "a class never replaces a long ride (" + (race ? "race" : "no race") + ")");
  t(!M(mk([TEMPO], true), c)[0] && M(mk([TEMPO], false), c)[0], "in a race plan it doesn't replace a tempo ride either; without a race it can");
  for (const type of ["long", "race", "brick"]) t(!M(mk([{type, title: "Key day", mi: 3, k: "L", min: 30, steps: []}], false), c)[0], "a class never replaces a " + type + " session");
  { const real = act(D, "cycling", 25, {id: "real"}); t(HP.dayMatches(P, [c, real], D)[0].id === "real", "the real ride wins over the class"); }
  t(!M(P, row({said: "class", minutes: 10, rpe: 3}))[0], "a 10 minute class is too short to stand in for the ride");
  t(M(P, row({said: "lift"}))[1] && !M(P, row({said: "lift"}))[0], "\"Strength\" checks off the lift");
  t(M(P, row({said: "bike"}))[0] && !M(P, row({said: "bike"}))[0].sub, "\"Ride\" checks off the ride");
  t(!Object.keys(M(P, row({said: "yoga"}))).length, "\"Yoga\" checks off neither");
  for (const s of ["house_work", "yard_work", "gardening"]) for (const p of [P, mk([{type: "cardio", title: "Cardio", min: 30, steps: []}], false), mk([{type: "walk", title: "Brisk walk", min: 30, steps: []}], false)]){ const a = act(D, s, 60);
    t(!Object.keys(HP.dayMatches(p, [a], D)).length && !Object.keys(HP.insteadOf(p, [a], D)).length && !HP.askWhat(p, [a], a), s + " never checks off, replaces or asks about " + p.weeks.flatMap(w => w.days).find(d => d.date === D).sessions[0].title); }
  { const a = act(D, "dance", 60), p = mk([{type: "cardio", title: "Cardio", min: 30, steps: []}], false); t(!HP.dayMatches(p, [a], D)[0] && HP.askWhat(p, [a], a) && HP.dayMatches(p, [{...a, said: "class"}], D)[0], "dancing doesn't check off by itself; a dance class they name does"); }
  const asks = (a, p = P) => HP.askWhat(p, [a], a);
  t(!asks(act(D, "walking", 20)) && !asks(act(D, "other", 10)) && !asks(act(D, "strength_training", 45)) && !asks(act(D, "cycling", 25)) && !asks({...row(), source: "manual"}), "never asks about short walks, short workouts, the planned workout or one logged by hand");
  t(asks(act(D, "running", 40)) && asks(act(D, "yoga", 40)), "asks about a run or yoga on that day");
  t(!HP.askWhat(P, [act(D, "cycling", 25, {id: "x"}), act(D, "strength_training", 45, {id: "y"}), act(D, "running", 30, {id: "z"})], act(D, "running", 30, {id: "z"})), "the plan is done: a run the watch could name isn't asked about");
  const told = [row({id: "old", date: HP.addDays(D, -7), start_local: HP.addDays(D, -7) + "T05:05", said: "class"})], R = (o, l = told) => HP.rememberSaid(l, row({id: "new", ...o}));
  t(R({}) === "class" && R({minutes: 20}) === null && R({start_local: D + "T12:00"}) === null && R({name: "Yoga", sport: "yoga"}) === null && R({}, [{...told[0], said_auto: 1}]) === null, "the next one like it is remembered; a shorter one, another time of day or another name isn't, and a filled-in answer doesn't repeat itself");
  t(HP.rememberSaid([...told, {...told[0], id: "o2", date: HP.addDays(D, -2), start_local: HP.addDays(D, -2) + "T05:00", said: "cardio"}], row({id: "new"})) === "cardio", "their newest answer wins"); }
/* the title follows the answer (Matthew, Dec 22: "fix title"), never over a name they typed */
{ const S = o => { const x = HP.showName({type: "other", ...o}); return x.name + "|" + (x.src_name || "") + "|" + (x.name_auto || ""); }, eq = (o, want, n) => t(S(o) === want, "title: " + n, S(o));
  eq({name: "Rowing", sport: "rowing", said: "class"}, "Class|Rowing|1", "Rowing answered Class");
  eq({name: "Workout", sport: "Workout", said: "yoga"}, "Yoga|Workout|1", "a bare Workout takes the answer");
  eq({name: "Morning Ride", sport: "Ride", type: "bike", said: "class"}, "Class|Morning Ride|1", "an automatic Strava name");
  eq({name: "Class", src_name: "Rowing", name_auto: 1, sport: "rowing", said: "swim"}, "Swim|Rowing|1", "a changed answer changes it again");
  eq({name: "Class", src_name: "Rowing", name_auto: 1, sport: "rowing", said: null}, "Rowing||", "no answer: the ring's name is back");
  eq({name: "Rowing", sport: "rowing", type: "lift", src_type: "other", said: "lift"}, "Strength|Rowing|1", "an answer that also sets the type");
  eq({name: "5 AM crew", src_name: "Rowing", sport: "rowing", said: "class"}, "5 AM crew|Rowing|", "a name they typed here stays");
  eq({name: "Rowing", src_name: "Rowing", sport: "rowing", said: "class"}, "Rowing|Rowing|", "the original name, chosen on purpose, stays");
  eq({name: "Tuesday with Sam", sport: "rowing", said: "class"}, "Tuesday with Sam||", "a name typed in another app stays");
  eq({name: "Pilates", sport: "pilates", said: "class"}, "Pilates||", "a name that already says it stays");
  eq({name: "Rowing", sport: "rowing", said: "other"}, "Rowing||", "Something else changes nothing");
  t(HP.rememberSaid([HP.showName({id: "o", type: "other", name: "Rowing", sport: "rowing", minutes: 56, date: "2026-12-03", start_local: "2026-12-03T05:05", said: "class"})], {id: "n", type: "other", name: "Rowing", sport: "rowing", minutes: 55, date: "2026-12-10", start_local: "2026-12-10T05:00"}) === "class", "title: the next one is still remembered by the ring's name"); }
console.log(bad ? bad + " failed" : "all passed");
export default bad;
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(bad ? 1 : 0);
