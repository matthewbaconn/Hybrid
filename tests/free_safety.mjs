// The rules that protect a member stay free once charging starts (Dec 22, 2026, Boss: "yes, keep any rules like that free"):
//   food: the cut stops at the goal weight, every 8th week is maintenance, losing too fast makes the cut smaller, never under resting
//   burn or 1,500 while cutting. Training: the plan builds back after missed weeks, trims after too many miles, shortens the next ride or
//   swim after a bad one, keeps its lighter weeks, and time off still eases back in.
//   Food that rises on long and hard days is free for everyone (Dec 24, Boss: "Free for everyone").
//   And what Pro sells stays Pro: a bigger cut on a stall, race-week carb loads, faster paces, longer rides.
//   node tests/free_safety.mjs   (the server half is in tests/pro_free_leak.mjs)
import assert from "node:assert/strict"; import fs from "node:fs";
import "../units.js"; import "../plan.js";
const HP = globalThis.HP, st = "2027-01-04", D = n => HP.addDays(st, n); let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log("ok " + m); };
const base = {name: "T", age: 30, sex: "m", weight: 200, heightIn: 70, goalWeight: 180, daily: "some", goal: "half", weekly: 25, longest: 9, days: [1, 3, 5, 6], longDay: 6, lifts: 2, prDist: "10k", prSec: 2910, pv: 4, start: st, built: st, raceDate: D(7 * 15 - 1)};
const build = p => { HP.setFree("0000-01-01"); try { return HP.buildPlan({...p}, st); } finally { HP.setFree(null); } };
const line = (a, b, days) => Object.fromEntries(Array.from({length: days + 7}, (_, i) => [D(i - 7), a + (b - a) * i / (days + 6)]));
const P = build(base), F = (w, d, pl = P, a = []) => HP.fuelFree(pl, w, D(d), a);

const start = F({}, 2); ok(start.deficit === 400 && start.cut, "Free starts with the same 400 a day cut");
{ // the same as Pro on every day, until race week, whatever the goal
  const days = pl => pl.weeks.flatMap(w => w.days).filter(d => d.date >= st), idx = d => HP.daysBetween ? HP.daysBetween(st, d.date) : Math.round((Date.parse(d.date) - Date.parse(st)) / 864e5);
  const wk3 = P.weeks[2].days, rest = wk3.find(d => !d.sessions.length), lng = wk3.find(d => d.sessions.some(s => s.type === "long" || s.long));
  const fr = F({}, idx(rest)), fl = F({}, idx(lng)); ok(fl.cal >= fr.cal + 100 && fl.carb > fr.carb && fr.deficit === 400 && fl.deficit === 250, "losing weight: the long day asks for more (" + fr.cal + " to " + fl.cal + " cal, " + fr.carb + " to " + fl.carb + " g carbs)");
  const run = [{id: "r", source: "manual", date: lng.date, type: "run", mi: 9, minutes: 90}], lg = F({}, idx(lng), P, run); ok(lg.cal > fl.cal + 300 && lg.logged, "and logging the run adds to it (" + lg.cal + ")");
  const key = f => [f.cal, f.pro, f.carb, f.fat].join(); ok(days(P).every(d => key(F({}, idx(d))) === key(HP.fuel(P, {}, [], d.date))), "with no weigh-ins it is Pro's target on every day of a half marathon plan");
  const mar = build({...base, goal: "marathon", weekly: 35, longest: 14, raceDate: D(7 * 18 - 1)}), before = HP.addDays(mar.raceDate, -1), i = Math.round((Date.parse(before) - Date.parse(st)) / 864e5);
  ok(HP.fuel(mar, {}, [], before).load === "load" && F({}, i, mar).load !== "load" && F({}, i, mar).deficit > 0, "the race-week carb load stays Pro");
  for (const [n, x] of [["holding", {bodyGoal: "maintain"}], ["no goal weight", {goalWeight: null}], ["building", {bodyGoal: "gain", goalWeight: 215}], ["a century ride", {goal: "bike", bikeEvent: "100", goalWeight: null, longRide: 40, hours: 7}], ["HYROX", {goal: "hyrox", goalWeight: null}]]){
    const pl = build({...base, ...x}), all = days(pl).filter(d => HP.fuel(pl, {}, [], d.date).load !== "load"), r = all.find(d => !d.sessions.length), l = all.find(d => d.sessions.some(s => s.type === "long" || s.long || s.min >= 90)), f = d => F({}, idx(d), pl);
    ok(all.length > 60 && all.every(d => key(f(d)) === key(HP.fuel(pl, {}, [], d.date))) && f(l).cal > f(r).cal && f(l).carb > f(r).carb, n + ": Free gets Pro's number every day, " + f(r).cal + " on a rest day and " + f(l).cal + " on a long one");
    const a = [{id: "r", source: "manual", date: l.date, type: "run", mi: 9, minutes: 90}]; ok(key(F({}, idx(l), pl, a)) === key(HP.fuel(pl, {}, a, l.date)) && F({}, idx(l), pl, a).cal > f(r).cal + 300, n + ": and logged training counts"); }
  const at = line(200, 179, 100), L9 = P.weeks[12].days.find(d => d.sessions.some(s => s.type === "long")), R9 = P.weeks[12].days.find(d => !d.sessions.length), at9 = line(200, 179, 88); ok(!F(at, 99).cut && F(at9, idx(L9)).cal > F(at9, idx(R9)).cal, "and it still rises once the goal weight is reached"); }
const done = F(line(200, 179, 100), 99); ok(done.deficit === 0 && !done.cut && /goal weight/.test(done.why) && done.cal > start.cal - 400, "at the goal weight the cut stops (" + done.cal + " cal, maintenance " + done.maint + ")");
ok(F({}, 7 * 7 + 2).brk && F({}, 7 * 7 + 2).deficit === 0, "every 8th week is a maintenance week");
const fast = F(line(200, 191, 21), 23); ok(fast.deficit === 250 && /faster than is safe/.test(fast.why), "losing 3 lb a week: the cut shrinks to " + fast.deficit);
ok(F(line(200, 197, 21), 23).deficit === 400, "a safe pace keeps the cut");
ok(F(line(200, 200, 40), 37).deficit === 400 && HP.fuel(P, line(200, 200, 40), [], P.weeks[5].days.find(d => !d.sessions.length).date).deficit > 400, "a stalled weight: only Pro makes the cut bigger");
const small = build({...base, sex: "f", weight: 120, heightIn: 62, goalWeight: 110, daily: "sit"}); ok(F({}, 2, small).cal >= Math.min(1500, F({}, 2, small).maint), "a small member's target stays at 1,500 or maintenance (" + F({}, 2, small).cal + ")");
const heavy = F(line(260, 260, 20), 15); ok(heavy.cal >= heavy.bmr && heavy.cal >= 10 * 260 / 2.2046 + 6.25 * 70 * 2.54 - 150 + 5 - 10, "never under resting burn at today's weight, even when the profile's weight is old");
const up = build({...base, bodyGoal: "gain", weight: 160, goalWeight: 175}); ok(F({}, 2, up).surplus === 300 && F(line(160, 168, 21), 22, up).surplus < 300 && F(line(160, 175.5, 70), 70, up).surplus === 0, "building: the surplus shrinks when gaining too fast and stops at the goal");
{ let bad = 0, runs = 0; for (const sex of ["m", "f"]) for (const weight of [110, 140, 180, 240, 320]) for (const cut of [.82, .9, .97]) for (const drop of [0, .5, 1, 3]) for (let d = 0; d < 98; d += 5){
    const pl = build({...base, sex, weight, goalWeight: Math.round(weight * cut)}), f = F(line(weight, weight - drop * 14, 98), d, pl); runs++;
    if (!(f.cal >= f.bmr - 10) || (f.deficit > 0 && f.cal < Math.min(1500, f.maint) - 10) || f.deficit > 400) bad++; if (runs % 40 === 0 && !pl) bad++; }
  ok(!bad, runs + " made-up members and days: never under the floor, never more than 400 under"); }

// training
const wk = 5, today = D(7 * wk), runsOf = (pl, w, f) => pl.weeks[w].days.flatMap(d => d.sessions.filter(s => s.mi > 0 && s.type !== "bike").map((s, i) => ({id: d.date + i, source: "manual", date: d.date, type: "run", mi: s.mi * f, minutes: s.mi * f * 8}))).filter(a => a.date < today);
const hist = f => { const pl = build(base), a = []; for (let w = 0; w < wk; w++) a.push(...runsOf(pl, w, typeof f === "function" ? f(w) : f)); return a; };
const after = (acts, fn) => { const pl = build(base); fn(pl, acts, today); return pl; }, mi = (pl, w) => pl.weeks[w].days.reduce((t, d) => t + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0), full = build(base);
const miss = after(hist(w => w === wk - 1 ? .1 : 1), HP.applySafe); ok(mi(miss, wk) < mi(full, wk) * .8 && miss.adapt.kind === "missed", "a missed week: Free's next week is lighter (" + mi(miss, wk) + " of " + mi(full, wk) + " mi)");
ok(JSON.stringify(miss.weeks) === JSON.stringify(after(hist(w => w === wk - 1 ? .1 : 1), HP.applyAuto).weeks), "and it is the same easing Pro gets");
const cutoff = hist(1).filter(a => a.date >= HP.addDays(today, -29)); ok(!after(cutoff, HP.applySafe).adapt, "a Free account that only holds 30 days of runs isn't taken for one that missed weeks");
ok(JSON.stringify(after(hist(w => w > wk - 3 ? .1 : 1).filter(a => a.date >= HP.addDays(today, -29)), HP.applySafe).weeks) === JSON.stringify(after(hist(w => w > wk - 3 ? .1 : 1), HP.applySafe).weeks), "the app (30 days of runs) and the server (70) reach the same plan");
{ const t = HP.addDays(today, 3), pl = build(base), big = hist(1).concat([{id: "x", source: "manual", date: today, type: "run", mi: 9, minutes: 85}, {id: "y", source: "manual", date: HP.addDays(today, 2), type: "run", mi: 8, minutes: 76}]); HP.applySafe(pl, big, t);
  ok(pl.adapt && pl.adapt.kind === "extra", "far more miles than planned: the rest of the week is trimmed"); }
const quick = hist(1).map(a => ({...a, minutes: a.mi * 6.6, rpe: 3})), qf = after(quick, HP.applySafe), qp = after(quick, HP.applyAuto); ok(qf.P.T === full.P.T && qp.P.T < full.P.T, "faster runs: only Pro's paces move");
{ const tri = {...base, goal: "tri_olympic", goalWeight: null, hours: 8, days: [0, 1, 2, 3, 5, 6], raceDate: D(7 * 14 - 1)}, pl0 = build(tri), t = D(30);
  let rd = null; pl0.weeks.forEach(w => w.days.forEach(d => d.sessions.forEach(s => { if (s.type === "bike" && !s.long && d.date < t && d.date >= HP.addDays(t, -9)) rd = {d: d.date, s}; }))); assert.ok(rd);
  // everything else up to that ride done as planned, so this week asks for its full size (after missed weeks it asks for less, and a short ride is what it asked)
  const rest = pl0.weeks.flatMap(w => w.days.filter(d => d.date <= rd.d).flatMap(d => d.sessions.filter(s => s.type !== "race" && !(d.date === rd.d && s === rd.s)).map((s, i) => ({id: d.date + i, source: "manual", date: d.date, type: s.mi > 0 && s.type !== "bike" ? "run" : ["lift", "bike", "swim"].includes(s.type) ? s.type : "other", mi: s.mi || 0, minutes: s.min || HP.sessionMinutes(pl0, s) || 30, rpe: 4}))));
  const go = (f, rpe, fn) => { const pl = build(tri); fn(pl, rest.concat({id: "r", source: "manual", date: rd.d, type: "bike", minutes: rd.s.min * f, rpe}), HP.addDays(rd.d, 1)); return pl.adaptMs && pl.adaptMs.filter(x => x.type === "bike")[0]; };
  ok((go(.4, 6, HP.applySafe) || {}).v === "down", "a ride cut short: Free's next one is shorter"); ok(!go(1, 1, HP.applySafe) && (go(1, 1, HP.applyAuto) || {}).v === "up", "a ride that was too easy: only Pro's next one is longer"); }
const again = after(hist(w => w === wk - 1 ? .1 : 1), (p, a, t) => { HP.applySafe(p, a, t); HP.applySafe(p, a, t); }); ok(JSON.stringify(again.weeks) === JSON.stringify(miss.weeks), "running it twice changes nothing more");
const away = build({...base, pauses: [{from: D(21), to: D(34), why: "sick"}]}); ok(away.weeks.flatMap(w => w.days).some(d => d.sessions.some(s => s.back)), "time off for sickness still eases back in on Free");
const sets = pl => pl.weeks.map(w => [/lighter/i.test(w.phase), w.days.flatMap(d => d.sessions).filter(s => s.type === "lift").reduce((t, s) => t + s.steps.reduce((a, x) => a + (+(/ (\d+) ×/.exec(x[0]) || [])[1] || 0), 0), 0)]);
{ const s = sets(full), i = s.findIndex((x, k) => x[0] && k); ok(i > 0 && s[i][1] < s[i - 1][1], "Free's lighter weeks still lift less (" + s[i - 1][1] + " to " + s[i][1] + " sets)"); }

// the app and the server both use them
const app = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8"), srv = fs.readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
ok(!/HP\.fuel\([^)]*"1970-01-01"/.test(app + srv) && /HP\.fuelFree\(/.test(app) && /HP\.fuelFree\(/.test(srv), "the old flat target without the safety rules is gone from the app and the server");
ok((app.match(/HP\.applySafe/g) || []).length >= 2 && (srv.match(/HP\.applySafe/g) || []).length >= 2, "both ease a Free plan down");
console.log("free_safety: " + n + " checks pass");
