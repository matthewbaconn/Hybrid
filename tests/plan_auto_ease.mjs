// A low recovery day changes itself, on every plan type (Dec 22, 2026, Build 11). Made-up members, no member data.
// Matthew: "plans should change by themselves, thats the whole point of it being adaptive".
//   node tests/plan_auto_ease.mjs        SHOW=1 prints every kind of session next to its easier versions
import "../units.js"; import "../plan.js"; const HP = globalThis.HP;
let n = 0, bad = 0; const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) bad++; };
const st = "2026-12-28", D = k => HP.addDays(st, k), GOALS = Object.keys(HP.RACES), R = level => ({level, score: [82, 61, 41][level]});
const prof = o => ({name: "T", age: 34, sex: "f", weight: 150, height: 66, weekly: 24, longest: 8, days: [0, 1, 2, 3, 5, 6], longDay: 5, lifts: 2, hours: 7, fitLevel: "some", swimLevel: "ok", longRide: 25, start: st, built: st, pv: 4, raceDate: ["fitness", "everyday"].includes(o.goal) ? null : D(7 * 16 - 2), ...o});
const build = p => HP.buildPlan(p, st), mins = (pl, s) => HP.sessionMinutes(pl, s) || 0;
const VARIANTS = {everyday: [{}, {cardio: "own", otherSport: "Soccer", cardioDays: [1, 3]}, {cardio: "own", otherSport: "BJJ", cardioDays: [1, 3]}], bike: [{bikeEvent: "62"}, {bikeEvent: "100"}], swim: [{swimEvent: "1500"}, {}]};

// 1 every session of every plan, both levels: easier, sane, never a race, never the member's own sport practice
const none = {}, kinds = {}; let days = 0, wrong = [];
for (const goal of GOALS) for (const v of VARIANTS[goal] || [{}]) for (const fitLevel of ["new", "some", "fit"]) for (const age of [22, 61]) for (const pv of [3, 4]){
  const p = prof({goal, fitLevel, age, pv, weekly: {new: 8, some: 24, fit: 55}[fitLevel], hours: {new: 4, some: 7, fit: 12}[fitLevel], ...v}), pl = build(p);
  for (const w of pl.weeks) for (const d of w.days){ days++; for (const level of [1, 2]){
    const race = d.sessions.some(s => s.type === "race"), list = HP.easeList(pl, d.date, level), own = v.cardio === "own";
    if (race && list.length) wrong.push(goal + " race day eased");
    d.sessions.forEach((s, i) => { const e = list.find(x => x[2] === i), k = goal + (own ? " own" : "") + " " + s.type;
      if (race) return;
      if (!e){ (none[k + " L" + level] = none[k + " L" + level] || new Set()).add(s.title); return; }
      const x = e[1], a = mins(pl, s), b = mins(pl, x); (kinds[k] = kinds[k] || {})[level] = 1;
      if (process.env.SHOW && !kinds[k]["x" + level + s.title.replace(/[\d.]+/g, "#")]){ kinds[k]["x" + level + s.title.replace(/[\d.]+/g, "#")] = 1; console.log(goal + " L" + level + ": " + s.title + " (" + a + ") -> " + x.title + " (" + b + ") " + JSON.stringify(x.steps.map(z => z[0]))); }
      if (b > a + 1) wrong.push(k + " L" + level + " longer: " + s.title + " " + a + " -> " + x.title + " " + b);
      if (b < 10 && s.type !== "easy") wrong.push(k + " too short: " + x.title);
      if ((x.mi || 0) > (s.mi || 0)) wrong.push(k + " more miles: " + s.title + " -> " + x.title);
      if (level === 2 && x.type === "workout") wrong.push(k + " L2 still a workout: " + x.title);
      if (own && s.type === "cardio" && !/^Circuit/.test(s.title)) wrong.push("own practice eased: " + s.title);
      if (!HP.isEased(x) || !x.why.includes(s.title)) wrong.push(k + " doesn't say what the plan had");
      if (/hYROX|NaN|undefined/.test(JSON.stringify(x))) wrong.push("bad text " + JSON.stringify(x));
      { const m = / · (\d+) min$/.exec(x.title); if (m && +m[1] !== b) wrong.push(k + " title and minutes differ: " + x.title + " " + b); }
      if (x.type !== "lift" && x.mi > 0 && Math.abs(x.steps.reduce((q, z) => q + (z[1] || 0), 0) - x.mi) > .3) wrong.push(k + " steps don't add up: " + JSON.stringify(x)); }); } } }
t(!wrong.length, days + " plan days on " + GOALS.length + " goals, both levels: every change is easier, adds up and says what the plan had", [...new Set(wrong)].slice(0, 6).join(" | "));
for (const goal of GOALS){ const got = Object.keys(kinds).filter(k => k.split(" ")[0] === goal); t(got.length > 0 && got.every(k => kinds[k][2]), goal + ": a low day changes " + got.map(k => k.split(" ").pop()).join(", ")); }
{ const big = Object.entries(none).filter(([k]) => / L2$/.test(k) && !/ own cardio/.test(k)).flatMap(([k, v]) => [...v].map(x => k + ": " + x)).filter(x => !/walk ·? ?(1[05]|2[05]) min|· (1(\.5)?|2(\.5)?) mi$|(Technique swim|Swim set) · [5-8]\d\d yd/i.test(x)); t(!big.length, "a recovery day leaves only short easy runs, short walks and swims under 20 minutes alone", big.slice(0, 8).join(" | ")); }

// 2 autoEase: what gets saved, and when it does nothing
const p0 = prof({goal: "half"}), pl0 = build(p0), hardDay = pl0.weeks[2].days.find(d => d.sessions.some(s => s.type === "workout" && s.mi >= 5 && !/Hill/.test(s.title))) || pl0.weeks.flatMap(w => w.days).find(d => d.sessions.some(s => s.type === "workout" && s.mi >= 5 && !/Hill/.test(s.title))), dt = hardDay.date, key = hardDay.sessions.find(s => s.type === "workout").o;
const go = (p, r, o) => HP.autoEase(build(p), {date: dt, r, ...o}), a1 = go(p0, R(1)), a2 = go(p0, R(2));
t(a1 && a1.kind === "ease" && a1.profile.autoEz[0][0] === dt && a1.profile.autoEz[0][1] === 1 && a1.profile.custom[key], "a 61 changes the day and records it");
const s1 = HP.dayOf(build(a1.profile), dt).sessions.find(s => s.o === key), s2 = HP.dayOf(build(a2.profile), dt).sessions.find(s => s.o === key), s0 = hardDay.sessions.find(s => s.o === key);
t(s1.type === "workout" && s1.mi < s0.mi && s2.type === "easy" && s2.mi < s1.mi, "61: a shorter workout; 41: easy and about half (" + [s0.title, s1.title, s2.title].join(" -> ") + ")");
t(!p0.custom && !p0.autoEz, "the profile passed in isn't touched");
t(!go(p0, R(0)) && !go(p0, null), "a good score, or no score, changes nothing");
t(!go({...p0, autoAdj: false}, R(2)) && !go({...p0, adapt: false}, R(2)) && !go({...p0, sample: 1}, R(2)), "switched off: nothing changes by itself");
t(!go(a1.profile, R(1)), "it runs once: the same score again changes nothing");
const deeper = go(a1.profile, R(2)); t(deeper && HP.dayOf(build(deeper.profile), dt).sessions.find(s => s.o === key).title === s2.title && deeper.profile.autoEz.length === 1, "a lower score later goes from the plan's own session, not from the eased one");
const back = go(a1.profile, R(0)); t(back && back.kind === "back" && !back.profile.custom && JSON.stringify(build(back.profile).weeks) === JSON.stringify(pl0.weeks), "a check-in that says ready puts the plan back");
const un = HP.easeUndo(build(a1.profile), dt); t(!un.custom && un.autoEz[0][2] === 1 && JSON.stringify(build(un).weeks) === JSON.stringify(pl0.weeks), "undo puts the plan's own session back");
t(!go(un, R(1)) && !go(un, R(2)), "and the day is left alone after an undo");
t(!HP.easeList(pl0, dt, 2, i => hardDay.sessions[i].o !== key).some(x => x[0] === key) && !go(a1.profile, R(0), {isOpen: () => false}), "a workout already done never changes");
const mine = {...p0, custom: {[key]: {type: "easy", title: "Easy run · 2 mi", mi: 2, k: "E", steps: [["Easy", 2, "E"]]}}}; t(!((go(mine, R(2)) || {list: []}).list.some(x => x[0] === key)), "a workout the member picked stays theirs");
t(!go({...p0, pauses: [{from: HP.addDays(dt, -1), to: HP.addDays(dt, 3), why: "sick"}]}, R(2)), "time off: nothing to change");
{ const run = (levels) => { let p = p0, c = 0; levels.forEach((l, k) => { const x = HP.autoEase(build(p), {date: HP.addDays(D(14), k), r: R(l)}); if (x){ p = x.profile; c++; } }); return [c, p]; };
  const [c1, p1] = run([1, 1, 1, 1, 1, 1, 1]), [c2] = run([2, 2, 2, 2, 2, 2, 2]);
  t(c1 === 3, "a little low all week: 3 days change by themselves, then it only suggests (" + c1 + ")"); t(c2 >= 5, "very low all week: every training day changes (" + c2 + ")");
  t(JSON.stringify(p1).length < 12000 && Object.keys(p1.custom).length <= 14, "what is saved stays small"); }
// 3 food follows the eased day
{ const f = pl => HP.fuel(pl, {}, [], dt); t(f(build(a2.profile)).planned < f(pl0).planned && f(build(a2.profile)).carb <= f(pl0).carb, "the food target follows the easier day"); }
// 4 a moved day keeps its change with it, and older saved plans change today only
{ const old = prof({goal: "marathon", pv: 1, built: "2026-11-02", start: "2026-12-07"}), a = HP.buildPlan(old, st), d = a.weeks[4].days.find(x => x.sessions.some(s => s.type === "workout" || s.type === "long")), x = HP.autoEase(a, {date: d.date, r: R(2)}), b = HP.buildPlan(x.profile, st);
  t(x && a.weeks.every((w, i) => w.days.every((y, j) => y.date === d.date || JSON.stringify(y) === JSON.stringify(b.weeks[i].days[j]))), "an older plan: only the low day changes, every other day stays exactly as it was"); }
console.log("\n" + (n - bad) + "/" + n + " checks pass"); process.exit(bad ? 1 : 0);
