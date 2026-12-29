// The Monday "Last week" push ("Week done" until Dec 28) fits the plan (Dec 7, 2026). Members who don't run used to get "Week done: 0 of 0 mi".
//   - running plans keep miles, word for word as before (checked against a copy of the old function)
//   - cycling plans: time on the bike; swim plans: yards; everyday, lifting and own-sport plans: sessions + minutes
//   - no plan ever says "0 of 0 mi"
//   node tests/weekly_push_goal.mjs
import "../plan.js";
import "../units.js";
import { weeklySummary, weeklyPush, weekUnit, hm } from "../api/weekly_push.mjs";
import { tidy } from "../api/member_push.mjs";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

// the function as it was before Dec 7, to prove running plans did not change
function oldSummary(U, today){
  const end = HP.addDays(today, -1), start = HP.addDays(end, -6), fbk = HP.feedback(U.plan, U.acts, today);
  let plannedMi = 0, done = 0, total = 0; const v = {ok: 0, easy: 0, hard: 0};
  for (let d = start; d <= end; d = HP.addDays(d, 1)){
    const day = HP.dayOf(U.plan, d); if (!day) continue; const m = HP.dayMatches(U.plan, U.acts, d);
    day.sessions.forEach((s, i) => { total++; plannedMi += s.mi || 0; if (m[i]){ done++; const a = fbk.assess[d + "-" + i]; if (a && v[a.verdict] != null) v[a.verdict]++; } });
  }
  const extraMi = U.acts.filter(a => a.date >= start && a.date <= end && a.type === "run").reduce((t, a) => t + (a.mi || 0), 0);
  const a1 = HP.avgW(U.weights, end), a0 = HP.avgW(U.weights, HP.addDays(end, -7));
  const days = []; for (let d = start; d <= end; d = HP.addDays(d, 1)) if (U.eaten[d]) days.push([U.eaten[d], HP.fuel(U.plan, U.weights, U.acts, d).cal]);
  const ce = days.length ? Math.round(days.reduce((t, x) => t + x[0], 0) / days.length) : null, ct = days.length ? Math.round(days.reduce((t, x) => t + x[1], 0) / days.length) : null;
  const wk = HP.weekIdx(U.plan, today), w = U.plan.weeks[wk];
  const key = w ? w.days.flatMap(d => d.sessions.filter(s => s.type === "workout" || s.type === "long" || s.type === "race").map(s => HP.DAYS[HP.dow(d.date)] + " " + s.title)).slice(0, 3) : [];
  const lines = [
    done + " of " + total + " sessions done" + (v.ok + v.easy + v.hard ? " · " + v.ok + " on target" + (v.easy ? ", " + v.easy + " fast" : "") + (v.hard ? ", " + v.hard + " too hard" : "") : ""),
    a1 && a0 ? "Weight " + a1.toFixed(1) + " lb avg (" + (a1 - a0 <= 0 ? "−" : "+") + Math.abs(a1 - a0).toFixed(1) + " this week)" : null,
    ce ? "Calories " + ce.toLocaleString("en-US") + " avg vs " + ct.toLocaleString("en-US") + " target (" + days.length + " days logged)" : null,
    w ? "This week: " + (key.length ? key.join(", ") : w.miles + " mi") : null
  ].filter(Boolean);
  return {title: "Week done: " + Math.round(extraMi * 10) / 10 + " of " + Math.round(plannedMi * 10) / 10 + " mi", body: lines.join("\n"), tag: "weekly-" + today};
}

const built = "2026-11-16", today = "2026-12-07";   // a Monday, three weeks in; last week is Nov 30 – Dec 6
const end = HP.addDays(today, -1), start = HP.addDays(end, -6);
const base = {name: "T", weight: 180, days: [0, 1, 3, 4, 5, 6], longDay: 6, age: 30, sex: "m", heightIn: 70};
// a member who did every planned session of last week, in the plan's own sport
function member(profile, opt = {}){
  const plan = HP.buildPlan(profile, built), acts = [];
  const weights = {}, eaten = {};
  for (let d = start; d <= end; d = HP.addDays(d, 1)){
    const day = HP.dayOf(plan, d); if (!day) continue;
    day.sessions.forEach((s, i) => {
      if (opt.skip && i === 0 && HP.dow(d) === 0) return;    // missed Monday's first session
      const type = s.type === "lift" ? "lift" : s.type === "bike" ? "bike" : s.type === "swim" ? "swim" : s.type === "walk" || s.type === "cardio" || s.type === "hyrox" || (s.type !== "race" && !s.mi && s.min) ? "other" : "run";
      const min = s.min || HP.sessionMinutes(plan, s) || 45;
      acts.push({id: d + i, source: "garmin", date: d, type, name: s.title, mi: type === "run" ? s.mi : type === "bike" ? Math.round(min / 60 * 15 * 10) / 10 : type === "swim" ? (s.yd || 1000) / 1760 : 0, minutes: min});
    });
  }
  return {plan, acts, weights, eaten, dev: {}, checkins: {}};
}

const runner = member({...base, goal: "half", raceDate: "2027-03-07", weekly: 20, longest: 8, prDist: "none", easyPace: 600, lifts: 2, liftExp: "Some"});
const rider = member({...base, goal: "bike", bikeEvent: "62", raceDate: "2027-04-04", hours: 6});
const swimmer = member({...base, goal: "swim", swimEvent: "1500", raceDate: "2027-03-14", hours: 4, swimLevel: "ok"});
const lifter = member({...base, goal: "everyday", bodyGoal: "lose", goalWeight: 170, fitLevel: "some", cardio: "walk", lifts: 3, liftExp: "Some"}, {skip: true});
const own = member({...base, goal: "everyday", bodyGoal: "maintain", fitLevel: "some", cardio: "own", otherSport: "Pilates", lifts: 2, liftExp: "Some"});
const tri = member({...base, goal: "tri_olympic", raceDate: "2027-05-02", hours: 7, swimLevel: "ok", weekly: 15, longest: 6, easyPace: 600});
const idle = {...member({...base, goal: "everyday", bodyGoal: "maintain", fitLevel: "some", cardio: "bike", lifts: 2, liftExp: "Some"}), acts: []};

const words = x => JSON.stringify([x.title, x.body, x.tag]);
const S = {runner, rider, swimmer, lifter, own, tri, idle}, out = {};
for (const k in S) out[k] = weeklySummary(S[k], today);
for (const k in out) console.log("     " + k.padEnd(8) + out[k].title + "  |  " + out[k].body.replace(/\n/g, " / "));

// running: word for word as before
t(words(out.runner) === words(oldSummary(runner, today)), "running plan: same push as before, word for word");
t(/^Week done: [\d.]+ of [\d.]+ mi$/.test(out.runner.title) && !/ 0 of 0 /.test(out.runner.title), "running plan: miles");
t(words(out.tri) === words(oldSummary(tri, today)) && / mi$/.test(out.tri.title), "triathlon plan (has running): miles, as before");
// cycling
t(/^Week done: \d+ h( \d+ min)? of \d+ h( \d+ min)? riding$/.test(out.rider.title), "cycling plan: time on the bike (" + out.rider.title + ")");
t(/Rides: [\d.]+ mi/.test(out.rider.body), "cycling plan: ride miles in the body");
t(/This week: .* of riding/.test(out.rider.body), "cycling plan: this week's riding time");
// swimming
t(/^Week done: [\d,]+ of [\d,]+ yd$/.test(out.swimmer.title), "swim plan: yards (" + out.swimmer.title + ")");
const [dy, py] = out.swimmer.title.match(/[\d,]+/g).map(x => +x.replace(/,/g, ""));
t(py > 0 && Math.abs(dy - py) <= 50 * 8, "swim plan: a member who swam every set gets about the planned yards");
// everyday / lifting / own sport
t(/^Week done: \d+ of \d+ sessions, (\d+ h)?( ?\d+ min)?$/.test(out.lifter.title), "everyday lifting plan: sessions + time (" + out.lifter.title + ")");
const [ld, lt] = out.lifter.title.match(/(\d+) of (\d+)/).slice(1).map(Number);
t(ld === lt - 1, "everyday plan: a missed session counts as missed");
t(/^Week done: (\d+) of \1 sessions, /.test(out.own.title), "own-sport plan: all sessions done (" + out.own.title + ")");
t(!/sessions done/.test(out.lifter.body), "everyday plan: the body doesn't repeat the session count");
t(/This week: \d+ sessions/.test(out.own.body), "everyday plan: this week as sessions");
t(/^Week done: 0 of \d+ sessions$/.test(out.idle.title), "everyday plan with nothing done: 0 of N sessions, no minutes (" + out.idle.title + ")");
// nobody gets 0 of 0 mi, and no plan except running ones says miles in the headline
for (const k in out){ t(!/0 of 0/.test(out[k].title) && !/\b0 mi\b/.test(out[k].title + out[k].body), k + ": no '0 of 0' and no '0 mi'"); t(out[k].tag === "weekly-" + today, k + ": same tag as before"); }
t(["rider", "swimmer", "lifter", "own", "idle"].every(k => !/ mi$/.test(out[k].title)), "plans without running never get miles in the headline");
// Dec 15 (Matthew: "Swims in the weekly push follow the member's units"): a metric swimmer gets meters, an imperial one yards as before
const swimKm = weeklySummary(swimmer, today, "metric"), swimMi = weeklySummary(swimmer, today, "imperial");
t(JSON.stringify(swimMi) === JSON.stringify(out.swimmer), "swim plan, imperial: exactly as before");
t(/^Week done: [\d,]+ of [\d,]+ m$/.test(swimKm.title) && !/yd/.test(swimKm.title + swimKm.body), "swim plan, metric: meters, never yards (" + swimKm.title + " | " + swimKm.body.replace(/\n/g, " / ") + ")");
const [dm, pm] = swimKm.title.match(/[\d,]+/g).map(x => +x.replace(/,/g, ""));
t(Math.abs(pm - py * 0.9144) <= 60 && Math.abs(dm - dy * 0.9144) <= 60, "the meters match the yards (" + dm + " of " + pm + " m vs " + dy + " of " + py + " yd)");
t(/This week: [\d,]+ m, \d+ session/.test(swimKm.body), "next week's swim line is in meters too");
// units
t(weekUnit({multi: "fit"}, {mi: 6, bikeMin: 0, yd: 0}) === "sessions", "everyday plan that keeps some running miles still counts sessions");
t(weekUnit({multi: false}, {mi: 0, bikeMin: 0, yd: 0}) === "sessions", "a running plan week with no planned miles falls back to sessions");
t(weekUnit({multi: "bike"}, {mi: 0, bikeMin: 0, yd: 0}) === "sessions" && weekUnit({multi: "swim"}, {mi: 0, bikeMin: 0, yd: 0}) === "sessions", "bike/swim weeks with nothing planned fall back to sessions");
t(hm(45) === "45 min" && hm(120) === "2 h" && hm(190) === "3 h 10 min" && hm(0) === "0 min", "time reads 45 min / 2 h / 3 h 10 min");

// Dec 28 (Matthew, on a Monday: "it said my week was halfway completed ... the week just started"): Monday's push is about the
// week that ended on Sunday and says so, fits the lock screen whole, and counts the week the way the app does
for (const k in S) for (const u of ["imperial", "metric"]){ const x = weeklyPush(S[k], today, u), y = tidy(x);
  t(/^Last week: /.test(x.title) && !/Week done/.test(x.title + x.body) && x.title === y.title && x.body === y.body, k + ", " + u + ": says last week, nothing cut off (" + x.title + " | " + x.body + ")"); }
const lp = weeklyPush(rider, today);
t(/^Last week: \d+ of \d+ workouts$/.test(lp.title) && !/\d+ of \d+ done/.test(lp.body), "a title too long for the lock screen becomes the workout count, said once");
{
  const p0 = {...base, goal: "everyday", bodyGoal: "lose", goalWeight: 170, fitLevel: "some", cardio: "walk", lifts: 3, liftExp: "Some"}, plan = HP.buildPlan(p0, built), none = {plan, acts: [], weights: {}, eaten: {}};
  const days = []; for (let d = start; d <= end; d = HP.addDays(d, 1)) days.push([d, HP.dayOf(plan, d).sessions.length]);
  const all = days.reduce((n, x) => n + x[1], 0), first = days.find(x => x[1])[0], of = U => { const x = weeklySummary(U, today); return x.done + "/" + x.total; };
  t(of(none) === "0/" + all, "the whole week is counted for a member who was here all week");
  t(of({...none, done: new Set([first + "-0"])}) === "1/" + all, "a workout checked off by hand counts as done");
  const skipPlan = HP.applyAuto(HP.buildPlan({...p0, skips: [first + "-0"]}, built), [], today);
  t(HP.dayOf(skipPlan, first).sessions[0].skipped && of({...none, plan: skipPlan}) === "0/" + (all - 1), "a skipped workout isn't owed");
  const fri = HP.addDays(start, 4), after = days.filter(x => x[0] >= fri).reduce((n, x) => n + x[1], 0);
  t(after < all && of({...none, joined: fri}) === "0/" + after, "joined on Friday: Monday to Thursday aren't held against them (" + after + " of " + all + ")");
  t(of({...none, joined: fri, done: new Set([first + "-0"])}) === "1/" + (after + days.find(x => x[0] === first)[1]), "unless they checked something off on one of those days, as in the app");
  const newer = weeklyPush({...none, joined: today}, today);
  t(newer.title === "Your week is set" && /^This week: /.test(newer.body), "joined today: no last week to report (" + newer.title + " | " + newer.body + ")");
}

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
