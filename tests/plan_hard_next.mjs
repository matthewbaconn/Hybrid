// After a hard workout, the next day's session follows (Dec 30, 2026, Build 13, held as `hardnext`). Made-up members, no member data.
// Boss: "It should be for every hard workout too like we should be aware of the next training session".
//   node tests/plan_hard_next.mjs        SHOW=1 prints what changed on every goal
import "../units.js"; import "../plan.js"; const HP = globalThis.HP;
let n = 0, bad = 0; const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 600))); if (!ok) bad++; };
const st = "2026-12-28", add = HP.addDays, GOALS = Object.keys(HP.RACES), prof = o => ({name: "T", age: 34, sex: "f", weight: 150, height: 66, weekly: 24, longest: 8, days: [0, 1, 2, 3, 5, 6], longDay: 5, lifts: 2, hours: 7, fitLevel: "some", swimLevel: "ok", longRide: 25, start: st, built: st, pv: 6, rwFit: 1,
  raceDate: ["fitness", "everyday", "lose"].includes(o.goal) ? undefined : add(st, 7 * 16 - 1), ...o});
const build = p => HP.buildPlan(p, st), kind = s => s.type === "lift" ? "lift" : s.type === "bike" ? "bike" : s.type === "swim" ? "swim" : ["hyrox", "walk", "cardio"].includes(s.type) ? "other" : "run";
let id = 0; const did = (pl, d, s, o) => ({id: "a" + ++id, source: "manual", date: d, type: kind(s), name: s.title, minutes: HP.sessionMinutes(pl, s) || 40, mi: s.mi || 0, ...o});
// everything before `date` done as planned, with the ratings people usually give
const USUAL = {easy: 3, long: 5, workout: 7, lift: 6, bike: 4, swim: 4, hyrox: 7, walk: 2, cardio: 4};
const past = (pl, date, o) => pl.weeks.flatMap(w => w.days).filter(d => d.date < date && d.date >= add(date, -40)).flatMap(d => d.sessions.filter(s => !s.skipped).map(s => did(pl, d.date, s, {rpe: USUAL[s.type] || 5, ...o})));
const at = (pl, date) => HP.dayOf(pl, date).sessions, hard = (pl, date, acts, o) => HP.hardEase(pl, {date, acts, ...o});
const set = (acts, date, f) => acts.map(a => a.date === date ? {...a, ...f(a)} : a);

// ---------- 1. every goal, level and age: what it may and may not touch
const wrong = [], shown = {}; let days = 0, changed = 0, plainChanged = 0, foods = 0;
for (const goal of GOALS) for (const fitLevel of ["new", "some", "fit"]) for (const age of [22, 61]) for (const pv of [3, 6]){
  const p = prof({goal, fitLevel, age, pv, weekly: {new: 8, some: 24, fit: 55}[fitLevel], hours: {new: 4, some: 7, fit: 12}[fitLevel]}), pl = build(p), all = pl.weeks.flatMap(w => w.days), tag = goal + " " + fitLevel + " " + age + " pv" + pv;
  for (const d of all.slice(1)){
    const y = add(d.date, -1), acts = past(pl, d.date), w = pl.weeks[HP.weekIdx(pl, d.date)]; days++;
    if (hard(pl, d.date, acts)){ plainChanged++; wrong.push(tag + " " + d.date + " changed after an ordinary day"); }
    const x = hard(pl, d.date, set(acts, y, () => ({rpe: 10}))); if (!x) continue; changed++;
    const race = d.sessions.some(s => s.type === "race"), near = all.some(z => z.date >= d.date && z.date <= add(d.date, 7) && z.sessions.some(s => s.type === "race"));
    if (race || near || /Taper|Race week/.test(w.phase)) wrong.push(tag + " " + d.date + " changed next to a race");
    const q = build(x.profile);
    if (!q.weeks.every((ww, i) => ww.days.every((z, j) => z.date === d.date || JSON.stringify(z) === JSON.stringify(pl.weeks[i].days[j])))) wrong.push(tag + " another day changed too");
    for (const m of [{}, {bodyGoal: "lose", weight: 200, goalWeight: 170}, {bodyGoal: "gain"}]) for (const F of ["fuel", "fuelFree"]){   // the food: never cut by more than the easier session saves
      const f = z => { const l = {...z, profile: {...z.profile, ...m}}; return F === "fuel" ? HP.fuel(l, {}, [], d.date) : HP.fuelFree(l, {}, d.date, []); }, a = f(pl), b = f(q), T = v => Math.max(v.cal, v.base + v.planned), save = Math.max(0, a.planned - b.planned);
      if (T(a) - T(b) > save + 10 || a.cal - b.cal > save + 10 || T(b) < b.base || b.load !== a.load || T(b) > T(a) + 10) wrong.push(tag + " " + d.date + " food " + JSON.stringify([m.bodyGoal, F, T(a), T(b), a.cal, b.cal, save])); foods++; }
    for (const [key, e, i] of x.list){ const s = d.sessions[i], a = HP.sessionMinutes(pl, s), b = HP.sessionMinutes(pl, e);
      if (s.type === "long" || s.long || s.type === "race" || s.back || s.adj || s.adapt || s.custom || s.cls) wrong.push(tag + " touched a protected session: " + s.title);
      if (b > a || b < a * .5) wrong.push(tag + " size " + s.title + " " + a + " -> " + e.title + " " + b);
      if (e.type === s.type && e.title === s.title && JSON.stringify(e.steps) === JSON.stringify(s.steps)) wrong.push(tag + " nothing changed: " + s.title);
      if (!HP.isHardEased(e) || !HP.isEased(e) || HP.isLowEased(e) || !e.why.endsWith("The plan had: " + s.title + ".")) wrong.push(tag + " reason: " + e.why);
      if (/NaN|undefined|null/.test(JSON.stringify([e.title, e.why, e.steps.map(z => z[0])]))) wrong.push(tag + " text " + JSON.stringify(e));
      { const m = / · (\d+) min$/.exec(e.title); if (m && +m[1] !== b) wrong.push(tag + " title and minutes differ: " + e.title + " " + b); }
      if (s.mi > 0 && Math.abs(e.steps.reduce((g, z) => g + (z[1] || 0), 0) - e.mi) > .3) wrong.push(tag + " steps don't add up: " + JSON.stringify(e));
      const k = goal + ": " + s.title.replace(/[\d.,]+/g, "#"); if (!shown[k]){ shown[k] = 1; if (process.env.SHOW) console.log("   " + goal + ": after " + x.why.code + ", " + s.title + " (" + a + ") -> " + e.title + " (" + b + ")"); } }
  }
}
t(!wrong.length, days + " days on " + GOALS.length + " goals, 3 levels, 2 ages, old and new plans: " + changed + " would change after a 10 out of 10, all of them safely", [...new Set(wrong)].slice(0, 8).join(" | "));
t(plainChanged === 0, "a planned week done as planned changes nothing, on any plan");
t(changed > 100, "and the rule does fire (" + changed + ")");
t(foods > 600, "the day's food never drops by more than the easier session saves, losing, holding or gaining, Free or Pro (" + foods + " looked at)");

// ---------- 2. the cases Boss was shown
const find = (pl, a, b) => { const all = pl.weeks.slice(1).flatMap(w => w.days); for (let i = 1; i < all.length; i++) if (all[i - 1].sessions.some(a) && all[i].sessions.some(b)) return all[i].date; return null; };
const withDay = (p, date, ss) => { const pl = build(p), d = HP.dayOf(pl, date); d.sessions = ss.map((s, i) => ({...s, o: date + "-" + i})); return pl; };
const run = build(prof({goal: "half"})), tri = build(prof({goal: "tri_olympic"})), S = (pl, f) => pl.weeks.slice(1, 8).flatMap(w => w.days.flatMap(d => d.sessions)).find(f);
const tempo = S(run, s => s.type === "workout" && !s.base && s.mi >= 5), easy = S(run, s => s.type === "easy"), long = S(run, s => s.type === "long"), legs = S(run, s => s.type === "lift" && /lower|full body/i.test(s.title) && !/light/i.test(s.title)) || {type: "lift", title: "Lower body strength · 50 min", min: 50, steps: [["Back squat 4 × 6"], ["Romanian deadlift 3 × 8"]]};
const upper = {type: "lift", title: "Upper body strength · 50 min", min: 50, steps: [["Bench press 4 × 6"], ["Pull-ups 3 × 8"]]}, ride = S(tri, s => s.type === "bike" && HP.isHard(s) && !s.long) || {type: "bike", title: "Hard ride · 60 min", min: 60, steps: [["5 × 4 min hard, 3 min easy"]]}, swim = S(tri, s => s.type === "swim");
const T = add(st, 16), Y = add(T, -1), p0 = prof({goal: "half"});
const two = (first, next, f, o) => { const pl = withDay(p0, Y, [first]); HP.dayOf(pl, T).sessions = [{...next, o: T + "-0"}]; const acts = past(run, Y).concat([did(pl, Y, first, {rpe: USUAL[first.type], ...f})]); return {pl, acts, x: hard(pl, T, acts, o)}; };
const say = r => r.x ? r.x.why.lead + ". " + r.x.why.why + " " + r.x.list.map(l => l[1].title).join() : "nothing";
let r = two(legs, tempo, {rpe: 9}); t(r.x && r.x.why.code === "legs" && r.x.list[0][1].mi < tempo.mi, "heavy legs, then a tempo: " + say(r), say(r));
r = two(long, legs, {minutes: Math.round(HP.sessionMinutes(run, long) * 1.6), mi: long.mi * 1.6}); t(r.x && r.x.why.code === "bigrun" && /^Lighter/.test(r.x.list[0][1].title), "a long run that went much longer, then heavy legs: " + say(r), say(r));
r = two(long, legs, {rpe: 9}); t(r.x && r.x.why.code === "bigrun", "a long run that felt 9 out of 10, then heavy legs: " + say(r));
r = two(long, legs, {}); t(!r.x, "a long run done as planned, then heavy legs: nothing");
r = two(ride, swim, {rpe: 9}); t(!r.x, "a hard ride, then a swim: nothing, it's a different part of the body");
r = two(ride, legs, {rpe: 9}); t(r.x && r.x.why.code === "ride", "a hard ride, then heavy legs: " + say(r));
r = two(legs, easy, {rpe: 10}); t(!r.x, "heavy legs, then an easy run: nothing");
r = two(legs, long, {rpe: 10}); t(!r.x, "heavy legs, then the long run: the week's key session stays");
r = two(legs, upper, {rpe: 10}); t(!r.x, "heavy legs, then upper body: nothing");
r = two(upper, tempo, {rpe: 10}); t(!r.x, "hard upper body, then a tempo: nothing");
r = two(upper, upper, {rpe: 9}); t(r.x && r.x.why.code === "upper", "hard upper body two days running: " + say(r));

// ---------- 3. what counts as hard
r = two(legs, tempo, {rpe: null}); t(!r.x, "a lift only checked off, with no rating: nothing");
r = two(legs, tempo, {rpe: 7}); t(!r.x, "7 out of 10 when lifts are usually 6: nothing");
r = two(legs, tempo, {rpe: null, avg_hr: 175}); t(!r.x, "heart rate alone never makes a lift hard");
r = two(legs, tempo, {rpe: null, feel: "very hard"}); t(r.x, "\"very hard\" counts like a 9");
r = two(easy, tempo, {rpe: null, avg_hr: 175}); t(r.x && /heart rate averaged 175/.test(r.x.why.why), "an easy run at a very high heart rate: " + say(r));
{ const acts = past(run, Y, {rpe: 8}); const pl = withDay(p0, Y, [legs]); HP.dayOf(pl, T).sessions = [{...tempo, o: T + "-0"}];
  t(!hard(pl, T, acts.concat([did(pl, Y, legs, {rpe: 8})])), "someone who rates everything 8 isn't eased every day"); t(hard(pl, T, acts.concat([did(pl, Y, legs, {rpe: 10})])), "but a 10 always counts"); }
{ const go = o => { const pl = withDay(p0, Y, []); HP.dayOf(pl, T).sessions = [{...tempo, o: T + "-0"}]; return hard(pl, T, past(run, Y).concat([{id: "x", source: "manual", date: Y, type: "other", minutes: 90, ...o}])); };
  let x = go({name: "Soccer"}); t(x && /on top of your plan/.test(x.why.why), "90 min of soccer that wasn't planned: " + (x && x.why.why));
  t(!go({name: "Yoga"}) && !go({name: "Walk"}) && !go({name: "Golf"}) && !go({name: "Yard work"}), "yoga, a walk, golf and yard work never count"); t(!go({name: "Soccer", minutes: 30}), "30 min of soccer doesn't either");
  x = go({type: "run", name: "Local 10K", mi: 6.2, minutes: 52, tag: "race"}); t(x && x.why.code === "race", "a race that wasn't on the plan: " + (x && x.why.lead)); }

// ---------- 4. whose data it may use
r = two(legs, tempo, {rpe: 10, source: "strava"}); t(!r.x, "a workout that came through Strava never counts");
r = two(legs, tempo, {rpe: 10, source: "garmin"}); t(r.x, "a Garmin workout counts once Garmin's part is open"); r = two(legs, tempo, {rpe: 10, source: "garmin"}, {garmin: false}); t(!r.x, "and doesn't before that");
r = two(legs, tempo, {rpe: 10, source: "strava", wear: JSON.stringify({src: "garmin", type: "lift", minutes: 50})}, {garmin: false}); t(!r.x, "nor through the copy kept beside a Strava row");
r = two(legs, tempo, {rpe: 10}, {garmin: false}); t(r.x, "a workout logged in Mileset works without Garmin");

// ---------- 5. saving, undo, the limit, and living with the low recovery rule
{ const g = build(p0), all = g.weeks.slice(1, 9).flatMap(w => w.days), D = all.find(d => hard(g, d.date, set(past(g, d.date), add(d.date, -1), () => ({rpe: 10})))).date, acts = set(past(g, D), add(D, -1), () => ({rpe: 10})), x = hard(g, D, acts), q = build(x.profile), key = x.list[0][0], i = x.list[0][2], R = (l, s) => ({level: l, score: s});
  t(!p0.custom && !p0.autoHd, "the profile passed in isn't touched"); t(at(q, D)[i].title === x.list[0][1].title && at(q, D)[i].was === at(g, D)[i].title, "the plan shows the changed session and remembers the old one");
  t(!hard(q, D, acts), "it never eases the same session twice"); t(!HP.autoEase(q, {date: D, r: R(1, 62)}) || !HP.autoEase(q, {date: D, r: R(1, 62)}).list.some(l => l[0] === key), "a slightly low score the same day takes nothing more off it");
  const deep = HP.autoEase(q, {date: D, r: R(2, 41), build}), dq = build(deep.profile), own = build(HP.autoEase(g, {date: D, r: R(2, 41)}).profile);
  t(JSON.stringify(at(dq, D).map(s => s.title)) === JSON.stringify(at(own, D).map(s => s.title)) && at(dq, D).every(s => !HP.isHardEased(s)), "a very low score goes deeper, from the plan's own session: " + at(dq, D)[i].title);
  t(!hard(dq, D, acts), "and the hard workout adds nothing to that");
  const back = HP.autoEase(dq, {date: D, r: R(0, 84), build}), bq = build(back.profile); t(hard(bq, D, acts) && hard(bq, D, acts).list[0][1].title === x.list[0][1].title, "a better score later: the hard workout is looked at again");
  const low = build(HP.autoEase(g, {date: D, r: R(1, 62)}).profile); t(!hard(low, D, acts), "a day already eased for a low score stays as it is");
  const un = HP.easeUndo(q, D), uq = build(un); t(JSON.stringify(uq.weeks) === JSON.stringify(g.weeks) && un.autoHd[0][2] === 1, "Undo puts the plan back"); t(!hard(uq, D, acts) && !HP.autoEase(uq, {date: D, r: R(2, 41)}), "and the day is left alone, for a low score too");
  t(!hard(build({...p0, autoAdj: false}), D, acts) && HP.hardList(build({...p0, autoAdj: false}), {date: D, acts}), "automatic adjusting off: only a suggestion"); t(!HP.hardList(build({...p0, sample: 1}), {date: D, acts}) && !HP.hardList(build({...p0, adapt: false}), {date: D, acts}), "never the sample plan, or with adapting off");
  t(!hard(g, D, acts, {isOpen: () => false}), "a session already done never changes"); t(!hard(build({...p0, pauses: [{from: add(D, -1), to: add(D, 3), why: "sick"}]}), D, acts), "nor during time off");
  const mine = build({...p0, custom: {[key]: {type: "easy", title: "Easy run · 2 mi", mi: 2, k: "E", steps: [["Easy", 2, "E"]]}}}); t(!((hard(mine, D, acts) || {list: []}).list.some(l => l[0] === key)), "a session they picked stays theirs");
  const f = pl => HP.fuel(pl, {}, [], D); t(f(q).planned < f(g).planned && f(q).cal <= f(g).cal && f(q).carb <= f(g).carb, "the food target follows: " + f(g).planned + " to " + f(q).planned + " cal of training, target " + (f(g).planned + f(g).cal) + " to " + (f(q).planned + f(q).cal));
  const clean = HP.dropEased({...deep.profile, custom: {...deep.profile.custom, ...x.profile.custom, "2027-01-01-0": {type: "easy", title: "Mine · 3 mi", mi: 3, steps: [["Easy", 3, "E"]]}}, autoHd: [[D, "legs"]]}); t(Object.keys(clean.custom).join() === "2027-01-01-0" && !clean.autoEz && !clean.autoHd, "a new plan keeps only their own changes");
  t(!hard({...g, profile: {...p0, autoHd: "junk"}}, add(D, 1), []) && !HP.hardBefore(null, acts, D) && !HP.hardBefore(g, null, D) && !HP.hardList(g, {date: "2031-01-01", acts}), "bad or missing data is ignored"); }
for (const goal of GOALS){ let p = prof({goal}), pl = build(p), c = []; const all = pl.weeks.flatMap(w => w.days);
  for (const d of all.slice(1)){ const x = hard(pl, d.date, past(pl, d.date, {rpe: 10})); if (x){ p = x.profile; pl = build(p); c.push(d.date); } }
  const most = Math.max(0, ...c.map(d => c.filter(e => e <= d && e > add(d, -7)).length)); t(most <= 2 && JSON.stringify(p).length < 30000, goal + ": 10 out of 10 every single day changes at most 2 days in any 7 (" + c.length + " in " + pl.weeks.length + " weeks)", most); }
console.log("\n" + (n - bad) + "/" + n + " checks pass"); process.exit(bad ? 1 : 0);
