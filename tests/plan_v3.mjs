// Plan engine v3 (Dec 10, 2026): ramp, cutbacks, peak hold, taper, short-day caps, pace zones, lifting around key runs,
// older profiles (only future weeks change), re-planning after a missed or extra week, and carbs by the day's load.
//   node tests/plan_v3.mjs     (also run from tests/plan_features.mjs)
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const T0 = "2026-12-14";
const base = {goal: "marathon", raceDate: "2027-04-18", weekly: 60, peak: 90, longest: 14, days: [0, 1, 2, 3, 4, 6], longDay: 6, lifts: 2, liftExp: "Some", prDist: "half", prSec: 85 * 60, pv: 3};
const runMi = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0);
const isTaper = w => /Taper|Race week/.test(w.phase), isCut = w => /lighter/.test(w.phase);

// 1. the member's case: 60 -> 90 mi before the race, never a jump
const m = HP.buildPlan(base, T0), W = m.weeks;
t(m.v3 && m.v3.current === 60 && m.v3.top === 90 && !m.v3.capped, "60 to 90 mi marathon: climbs to the full 90 (" + W.map(w => w.miles).join(" ") + ")");
t(W[0].miles >= 57 && W[0].miles <= 63, "week 1 starts at what you run now, not the peak (" + W[0].miles + ")");
let jump = [];
for (let i = 1; i < W.length; i++){ const prevHigh = Math.max(...W.slice(0, i).filter(w => !isCut(w) && !isTaper(w)).map(w => w.target)); if (!isCut(W[i]) && !isTaper(W[i]) && W[i].target > prevHigh * 1.105 + .5) jump.push(W[i].n + ":" + W[i].target); }
t(!jump.length, "no build week climbs more than about 10% over the highest week before it" + (jump.length ? ": " + jump : ""));
const cuts = W.filter(isCut);
t(cuts.length >= 2 && cuts.every(w => { const i = W.indexOf(w); return w.target <= W[i - 1].target * .82; }), "lighter weeks about 20% under the week before (" + cuts.map(w => w.n).join(",") + ")");
const buildIdx = W.map((w, i) => !isTaper(w) && /Base|Build/.test(w.phase) ? i : -1).filter(i => i >= 0);
let gapOk = true; for (let i = 0, run = 0; i < buildIdx.length; i++){ run = isCut(W[buildIdx[i]]) ? 0 : run + 1; if (run > 3) gapOk = false; }
t(gapOk, "a lighter week at least every 4th week while building");
const peaks = W.filter(w => /^Peak/.test(w.phase));
t(peaks.length === 3 && peaks.every(w => w.target === 90), "marathon holds the peak 3 weeks");
const tap = W.filter(isTaper);
t(tap.length === 3 && /Race week/.test(W[W.length - 1].phase) && tap[0].miles < 90 && tap[1].miles < tap[0].miles, "marathon tapers 3 weeks, getting lighter");
t(W.flatMap(w => w.days).some(d => d.date === "2027-04-18" && d.sessions.some(s => s.type === "race")), "race on race day");
for (const [goal, n] of [["half", 2], ["10k", 1], ["5k", 1]]){
  const pl = HP.buildPlan({...base, goal, peak: null, raceDate: "2027-03-28"}, T0);
  t(pl.weeks.filter(isTaper).length === n, goal + ": " + n + " taper week" + (n > 1 ? "s" : ""));
}
const fit = HP.buildPlan({...base, goal: "fitness", raceDate: null, peak: null}, T0);
t(fit.weeks.length === 12 && /Base/.test(fit.weeks[0].phase) && fit.weeks.some(w => /Build/.test(w.phase)) && !fit.weeks.some(w => /Peak|Race/.test(w.phase)), "no race: base and build blocks, no race week");

// 2. long run: about 1 mi a week, at most ~30% (35% under 30 mi a week)
let longBad = [];
W.forEach((w, i) => { const L = w.days.flatMap(d => d.sessions).find(s => s.type === "long"); if (!L) return; const frac = w.target < 30 ? .35 : .3;
  if (L.mi > w.target * frac + .5 && !isTaper(w)) longBad.push(w.n + " " + L.mi + "/" + w.target);
  const prevL = W.slice(0, i).filter(x => !isCut(x) && !isTaper(x)).map(x => (x.days.flatMap(d => d.sessions).find(s => s.type === "long") || {}).mi || 0);
  if (prevL.length && !isCut(w) && !isTaper(w) && L.mi > Math.max(...prevL) + 1) longBad.push(w.n + " +" + (L.mi - Math.max(...prevL))); });
t(!longBad.length, "long run grows at most 1 mi a week and stays under ~30% of the week" + (longBad.length ? ": " + longBad : ""));
t(Math.max(...W.map(w => (w.days.flatMap(d => d.sessions).find(s => s.type === "long") || {}).mi || 0)) === 20, "marathon long run tops out at 20");

// 3. session mix: mostly easy, quality by phase
const kindsIn = ph => W.filter(w => w.phase === ph).flatMap(w => w.days.flatMap(d => d.sessions)).filter(s => s.type === "workout");
t(kindsIn("Base").every(s => s.base && /Hill/.test(s.title)), "base: hill sprints (and strides on easy runs)");
t(kindsIn("Build").some(s => s.k === "T") && kindsIn("Build").some(s => s.k === "I"), "build: threshold and intervals");
t(kindsIn("Peak").some(s => s.k === "M"), "peak: marathon-pace work");
let hardShare = W.filter(w => !isTaper(w)).map(w => { const work = w.days.flatMap(d => d.sessions).filter(s => s.type === "workout" && !s.base).reduce((a, s) => a + (s.steps[1] && s.steps[1][1] || 0), 0); return work / w.miles; });
t(hardShare.every(x => x <= .2), "hard running stays at or under 20% of the week (max " + Math.round(Math.max(...hardShare) * 100) + "%)");

// 4. capped peak: too little time says so in one plain line
const short = HP.buildPlan({...base, raceDate: "2027-02-14", weekly: 30, peak: 70}, T0);
t(short.v3.capped && short.v3.top < 70 && /tops out at \d+ mi a week instead of 70/.test(short.v3.note) && !/\n/.test(short.v3.note), "not enough weeks: tops out lower and says why (" + short.v3.note + ")");
t(!m.v3.note, "enough weeks: no note");
t(HP.peakDefault("marathon", 60) === 90 && HP.peakDefault("half", 10) === 30 && HP.peakDefault("5k", 0) === 20, "suggested peak from goal + current");
t(HP.peakDefault("marathon", 30, 9) < HP.peakDefault("marathon", 30), "suggested peak is no more than the weeks allow");

// 5. short days keep their cap; their miles go to open days
const sd = HP.buildPlan({...base, goal: "half", raceDate: "2027-03-14", weekly: 30, peak: 40, days: [0, 1, 2, 3, 4, 6], shortDays: [{d: 0, mi: 3}, {d: 2, min: 30}, {d: 4, mi: 4}]}, T0);
const capMi = HP.cleanShort(sd.profile), eMid = (sd.P.E[0] + sd.P.E[1]) / 2;
let capBad = [];
sd.weeks.forEach(w => w.days.forEach((d, i) => { const c = capMi[i]; if (!c) return; const lim = Math.min(c.mi || 99, c.min ? c.min * 60 / eMid : 99); const mi = d.sessions.reduce((a, s) => a + (s.mi || 0), 0); if (mi > lim + .01) capBad.push(d.date + " " + mi + ">" + lim.toFixed(1)); }));
t(!capBad.length, "short days never go over their mile or time cap" + (capBad.length ? ": " + capBad.slice(0, 3) : ""));
const sdBuild = sd.weeks.filter(w => !isTaper(w));
t(sdBuild.every(w => Math.abs(w.miles - w.target) <= 1.5), "the week still reaches its miles from the open days (" + sdBuild.map(w => w.miles + "/" + w.target).join(" ") + ")");
t(sd.weeks.every(w => w.days.every((d, i) => !capMi[i] || !d.sessions.some(s => s.type === "long"))), "no long run on a short day");

// 6. lifting: never heavy legs the day before a hard run
const hardDay = s => s.type === "long" || s.type === "race" || (s.type === "workout");
let legBad = [];
for (const pr of [base, {...base, lifts: 3}, {...base, lifts: 4}, {...base, liftDays: [5, 2], lifts: 2}, {...base, ownWeek: 1, liftDays: [1, 5]}]){
  const pl = HP.buildPlan(pr, T0), days = pl.weeks.flatMap(w => w.days);
  days.forEach((d, i) => { const next = days[i + 1]; if (!next) return; if (d.sessions.some(s => s.type === "lift" && /lower|running legs|full body/i.test(s.title) && !/light/.test(s.title)) && next.sessions.some(hardDay)) legBad.push(d.date); });
}
t(!legBad.length, "no heavy leg day before a long run, workout or race" + (legBad.length ? ": " + legBad.slice(0, 4) : ""));
const pin = HP.buildPlan({...base, liftDays: [1, 4], lifts: 2}, T0);
t(pin.weeks.filter(w => !/Race week/.test(w.phase)).every(w => [1, 4].every(d => w.days[d].sessions.some(s => s.type === "lift"))), "lifting stays on the member's days");
t(HP.buildPlan({...base, liftExp: "New"}, T0).weeks[1].days.flatMap(d => d.sessions).filter(s => s.type === "lift").every(s => /full body/.test(s.title)), "new lifters get the dumbbell full-body sessions");

// 7. paces from a recent result (VDOT zones)
const z = HP.zonesFromRace("half", 85 * 60), P = m.P;
t(Math.abs(P.T - z.T) < 2 && Math.abs(P.I - z.I) < 2 && Math.abs(P.M - z.M) < 3, "paces come from the recent race's VDOT zones (T " + HP.fmtPace(P.T) + ", I " + HP.fmtPace(P.I) + ", M " + HP.fmtPace(P.M) + ")");
t(P.E[0] < P.E[1] && P.E[0] > P.M && P.R < P.I && P.I < P.T && P.T < P.M, "zones in order: repetition < interval < threshold < marathon < easy");
const est = HP.buildPlan({...base, prDist: "none", prSec: null}, T0);
t(est.v3.estPace && est.P.E[0] > 0 && isFinite(est.P.G), "no race result: paces estimated from current miles");
const faster = HP.applyAuto(HP.buildPlan(base, T0), [{id: "r1", date: "2026-12-19", type: "run", mi: 13.109, minutes: 80, name: "Half marathon race", tag: "race"}], "2026-12-21");
t(faster.P.M < m.P.M - 3 && faster.P.E[0] < faster.P.E[1], "a faster logged race moves the paces (M " + HP.fmtPace(m.P.M) + " -> " + HP.fmtPace(faster.P.M) + ")");

// 8. older profiles: weekly = current, only weeks from V3_FROM change, and nothing jumps
const old = {goal: "marathon", raceDate: "2027-04-18", weekly: 60, longest: 14, days: [0, 1, 2, 3, 4, 6], longDay: 6, lifts: 2, liftDays: [1, 3], pv: 2, start: "2026-11-16", built: "2026-11-16"};
const before = HP.buildPlan(old, "2026-12-14"), after = HP.buildPlan(old, HP.V3_FROM);
const k0 = after.weeks.findIndex(w => w.start >= HP.V3_FROM);
t(k0 > 0 && JSON.stringify(before.weeks.slice(0, k0)) === JSON.stringify(after.weeks.slice(0, k0)), "older plan: every week before " + HP.V3_FROM + " is exactly as it was");
t(!before.weeks.some(w => w.v3) && after.weeks.slice(k0).every(w => w.v3) && after.v3.migrated, "older plan: weeks from " + HP.V3_FROM + " on are rebuilt");
const oldTop = Math.max(...before.weeks.slice(k0).map(w => w.miles));
t(oldTop < 60 && after.v3.top >= 85, "older 60 mi/week marathon no longer stuck under 60 (future weeks were up to " + oldTop + ", now up to " + after.v3.top + ")");
t(after.weeks[k0].target <= Math.max(before.weeks[k0 - 1].miles, before.weeks[k0 - 2].miles) * 1.001, "older plan: first rebuilt week carries on from the weeks before, no jump");
t(after.weeks.filter(w => !/Race week/.test(w.phase)).every(w => [1, 3].every(d => w.days[d].sessions.some(s => s.type === "lift"))), "older plan: lifting days kept");
t(JSON.stringify(after.weeks.map(w => w.days.map((d, i) => d.sessions.some(s => s.mi > 0) ? i : -1).filter(i => i >= 0))).indexOf("5") < 0, "older plan: run days kept (no Saturday added)");
const oldHalf = HP.buildPlan({goal: "half", raceDate: "2027-02-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, age: 30}, "2026-11-14");
t(!oldHalf.weeks.some(w => w.v3), "a plan built before " + HP.V3_FROM + " is the old one (tests and past builds unchanged)");
const hy = HP.buildPlan({goal: "hyrox", raceDate: "2027-03-07", days: [0, 1, 3, 4, 6], longDay: 6, weekly: 15, longest: 6, hours: 6, lifts: 2, pv: 3}, T0);
t(!hy.v3 && !hy.weeks.some(w => w.v3), "HYROX and triathlon plans are not touched");

// 9. re-planning after a missed week (and extra runs)
const pl0 = HP.buildPlan(base, T0), wk2 = pl0.weeks[1], wk3 = pl0.weeks[2];
const runsOf = (w, frac) => w.days.flatMap(d => d.sessions.filter(s => s.mi > 0 && s.type !== "race").map((s, i) => ({id: d.date + i, date: d.date, type: "run", mi: s.mi * frac, minutes: s.mi * frac * 8.5})));
const week1Runs = runsOf(pl0.weeks[0], 1);
const missed = HP.applyAuto(HP.buildPlan(base, T0), week1Runs.concat([]), wk2.start);   // ran week 1, nothing yet in week 2: no change
t(!missed.adapt, "on plan: nothing changes");
const today3 = wk3.start, skipW2 = HP.applyAuto(HP.buildPlan(base, T0), week1Runs, today3);   // week 2 missed entirely
t(skipW2.adapt && skipW2.adapt.kind === "missed", "a missed week is noticed (" + (skipW2.adapt && skipW2.adapt.why) + ")");
t(skipW2.weeks[2].miles <= wk3.miles * .65 && skipW2.weeks[2].miles >= wk3.miles * .55, "the week after a missed week starts lighter, not straight back to the plan (" + wk3.miles + " -> " + skipW2.weeks[2].miles + ")");
t(skipW2.weeks[3].miles < pl0.weeks[3].miles && skipW2.weeks[3].miles <= skipW2.weeks[2].miles * 1.25 + 1, "the next week climbs back partway (" + pl0.weeks[3].miles + " -> " + skipW2.weeks[3].miles + ")");
t(JSON.stringify(skipW2.weeks[4]) === JSON.stringify(pl0.weeks[4]) || skipW2.weeks[4].miles <= skipW2.weeks[3].miles * 1.25 + 1, "then it keeps climbing about 25% a week until it meets the plan as built (Dec 21; was: straight back to the plan)");
t(skipW2.weeks.slice(5).every((w, i) => JSON.stringify(w) === JSON.stringify(pl0.weeks[5 + i])), "and from there the plan carries on as built");
t(JSON.stringify(skipW2.weeks.slice(0, 2)) === JSON.stringify(pl0.weeks.slice(0, 2)), "past weeks never change");
const again = HP.applyAuto(skipW2, week1Runs, today3);
t(again.weeks[2].miles === skipW2.weeks[2].miles, "running it again doesn't shrink the week twice");
const back = HP.applyAuto(skipW2, week1Runs.concat(runsOf(wk2, 1)), today3);
t(!back.adapt && back.weeks[2].miles === wk3.miles, "when the runs sync in after all, the week goes back to plan");
const synced = runsOf(wk2, 1).map(r => ({...r, source: "garmin"})).concat(runsOf(wk2, 1).map(r => ({...r, id: r.id + "s", source: "strava", strava_id: 1})));
t(!HP.applyAuto(HP.buildPlan(base, T0), week1Runs.concat(synced), today3).adapt, "Garmin and Strava copies of the same runs count once");
const tue = HP.addDays(wk3.start, 1), extra = runsOf(wk2, 1).concat([{id: "x1", date: wk3.start, type: "run", mi: 16, minutes: 140}, {id: "x2", date: tue, type: "run", mi: 22, minutes: 190}]);
const ex = HP.applyAuto(HP.buildPlan(base, T0), week1Runs.concat(extra), HP.addDays(wk3.start, 2));
t(ex.adapt && ex.adapt.kind === "extra" && ex.weeks[2].days.slice(2).reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0) < wk3.days.slice(2).reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0), "extra runs trim the rest of the week instead of adding to it");
const sk = HP.buildPlan({...base, pauses: [{from: wk2.start, to: HP.addDays(wk2.start, 6)}]}, T0), skA = HP.applyAuto(sk, week1Runs, today3);
t(skA.weeks[2].days.flatMap(d => d.sessions).every(s => !s.adapt || s.back !== 1), "after a pause, easing back isn't cut a second time");

// 10. carbs follow the day's load
const fp = HP.buildPlan({...base, weight: 160}, T0), longD = fp.weeks[1].days.find(d => d.sessions.some(s => s.type === "long")), restD = fp.weeks[1].days.find(d => !d.sessions.some(s => s.mi > 0));
const fl = HP.fuel(fp, {}, [], longD.date), fr = HP.fuel(fp, {}, [], restD.date);
t(fl.load === "long" && fr.load !== "long" && fl.carb > fr.carb + 100, "long-run day gets more carbs than a rest day (" + fl.carb + " g vs " + fr.carb + " g)");
const fo = HP.fuel(HP.buildPlan({...base, pv: 2}, "2026-11-30"), {}, [], "2026-12-06");
t(fo.load == null, "older weeks keep their food targets");

// 11. every session keeps a shape the app, Garmin push and calendar read
let shape = 0, gw = 0;
for (const goal of ["5k", "10k", "half", "marathon", "50k", "fitness"]) for (const wkly of [0, 8, 25, 45, 70]){
  const pl = HP.buildPlan({...base, goal, weekly: wkly, peak: null, longest: Math.max(2, wkly * .3), raceDate: goal === "fitness" ? null : "2027-05-02", shortDays: [{d: 1, mi: 4}]}, T0);
  pl.weeks.forEach(w => w.days.forEach(d => d.sessions.forEach(s => { if (!s.type || !s.title || !Array.isArray(s.steps) || !(s.mi >= 0) || /NaN|undefined/.test(JSON.stringify(s))) shape++;
    if (s.type !== "race" && s.mi > 0){ const g = HP.garminWorkout(pl, s, {}, false, d.date); if (!g || !g.segments || !g.segments.length || !g.segments[0].steps.length) gw++; } })));
}
t(!shape, "every session has a type, title, steps and miles, no NaN (" + shape + " bad)");
t(!gw, "every run goes to the Garmin watch as a workout (" + gw + " missing)");

console.log(bad ? bad + " FAILED" : "ALL PASS");
export default bad;
if (process.argv[1] && process.argv[1].endsWith("plan_v3.mjs")) process.exit(bad ? 1 : 0);
