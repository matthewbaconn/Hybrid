// Missed weeks and overdone weeks on the plans that aren't counted in running miles: ride, swim, triathlon, HYROX and everyday
// (Dec 22, 2026). Runners already had this (adapt3, tests/plan_adapt_safe.mjs). Made-up members, no member data.
import "../units.js"; import "../plan.js"; const HP = globalThis.HP;
let n = 0, bad = 0; const t = (ok, name, info) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) bad++; };
const st = "2026-12-28", D = k => HP.addDays(st, k), J = JSON.stringify, now = D(28);   // four full weeks in, on a Monday
const prof = o => ({name: "T", age: 34, sex: "f", weight: 150, height: 66, weekly: 24, longest: 8, days: [0, 1, 2, 3, 5, 6], longDay: 5, lifts: 2, hours: 7, fitLevel: "some", swimLevel: "ok", longRide: 25, start: st, built: st, pv: 4, raceDate: o.goal === "everyday" ? null : D(7 * 18 - 2), ...o});
const build = p => HP.buildPlan(p, now);
const wk = (pl, i) => pl.weeks[i].days.flatMap(d => d.sessions).reduce((a, s) => a + (HP.sessionMinutes(pl, s) || 0), 0);
const did = (pl, from, to, f = 1) => pl.weeks.slice(from, to).flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type !== "race").map((s, i) => ({id: "a" + d.date + i, date: d.date, type: s.mi > 0 ? "run" : s.type, minutes: Math.round((HP.sessionMinutes(pl, s) || 30) * f), mi: s.mi ? s.mi * f : 0}))));
const doneKeys = (pl, from, to) => { const o = {}; pl.weeks.slice(from, to).forEach(w => w.days.forEach(d => d.sessions.forEach((s, i) => { o[d.date + "-" + i] = "done"; }))); return o; };
const ways = {Pro: (pl, a, d) => HP.applyAuto(pl, a, now, d), Free: (pl, a, d) => HP.applySafe(pl, a, now, d)};
for (const goal of ["bike", "swim", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "hyrox", "everyday"]) for (const [who, go] of Object.entries(ways)){
  const nm = goal + " (" + who + "): ", base = build(prof({goal})), b4 = wk(base, 4);
  let pl = build(prof({goal})); go(pl, did(pl, 0, 4)); t(!(pl.adapt && pl.adapt.load) && J(pl.weeks.map(w => w.days)) === J(base.weeks.map(w => w.days)), nm + "trained as planned, nothing changes", J(pl.adapt));
  pl = build(prof({goal})); go(pl, did(pl, 0, 2)); const w4 = wk(pl, 4);
  t(pl.adapt && pl.adapt.load && w4 < b4 * .85 && w4 > b4 * .3, nm + "two missed weeks: comes back lighter, " + b4 + " to " + w4 + " min", J(pl.adapt));
  const up = [4, 5, 6, 7].map(i => wk(pl, i)); t(up.every((x, i) => x <= wk(base, 4 + i) + 1), nm + "and never above what the plan had", up.join(","));
  t(pl.weeks.slice(0, 4).every((w, i) => J(w.days) === J(base.weeks[i].days)), nm + "past weeks stay as they were");
  const once = J(pl.weeks); go(pl, did(pl, 0, 2)); t(J(pl.weeks) === once, nm + "running it twice gives the same weeks");
  pl = build(prof({goal})); go(pl, did(pl, 0, 1), doneKeys(pl, 1, 4)); t(!(pl.adapt && pl.adapt.load) && wk(pl, 4) === b4, nm + "tapping Done counts, no false easing", J(pl.adapt));
  pl = build(prof({goal})); go(pl, []); t(!(pl.adapt && pl.adapt.load), nm + "never logged anything: left alone");
  { const thu = D(31), wed = D(30), p = prof({goal}), o = HP.buildPlan(p, thu), x = HP.buildPlan(p, thu), logs = did(o, 0, 5, 1).filter(a => a.date <= wed).map(a => a.date >= now ? {...a, minutes: a.minutes * 3} : a);
    who === "Pro" ? HP.applyAuto(x, logs, thu) : HP.applySafe(x, logs, thu); const rest = q => q.weeks[4].days.filter(d => d.date >= thu).flatMap(d => d.sessions), O = rest(o), X = rest(x), cut = X.filter((s, i) => HP.sessionMinutes(x, s) < HP.sessionMinutes(o, O[i]) - 1);
    t(x.adapt && x.adapt.kind === "extra" ? cut.length > 0 && X.every((s, i) => HP.sessionMinutes(x, s) <= HP.sessionMinutes(o, O[i]) + 1) : !O.some(s => !/^Long|HYROX|intervals|Station|race effort/i.test(s.title) && HP.sessionMinutes(o, s) > 20), nm + "far more than planned by Wednesday: the easy sessions left get shorter (" + cut.map(s => s.title).join(", ") + ")", O.map(s => s.title).join(", ")); }
  const p3 = prof({goal, pv: 3}), o3 = build(p3), x3 = build(p3); go(x3, did(x3, 0, 2)); t(!(x3.adapt && x3.adapt.load), nm + "a plan on the older engine keeps its weeks");
}
{ const p = prof({goal: "marathon"}), pl = build(p), hand = build(p); HP.applyAuto(pl, did(pl, 0, 1), now, doneKeys(pl, 1, 4)); HP.applyAuto(hand, did(hand, 0, 1), now);
  t(!pl.adapt && hand.adapt, "marathon: a runner who taps Done isn't eased as if weeks were missed", J([pl.adapt, hand.adapt])); }
console.log("\n" + (n - bad) + "/" + n + " checks pass"); process.exit(bad ? 1 : 0);
