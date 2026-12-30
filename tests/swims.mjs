// A swim's distance, swimming time and pace (Dec 29, 2026), api/swims.mjs. Made-up members; the shapes are the ones Garmin sends.
// Run: node tests/swims.mjs   (also run from tests/plan_features.mjs, so the PR checks run it)
import {garminDist, garminSwim, poolOf, swimOf, swimWords, swimNumbers, swimForCoach, swimAsk, showSwims} from "../api/swims.mjs";
let bad = 0; const t = (ok, name, got) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : " " + JSON.stringify(got))); if (!ok) bad++; };
const is = (got, want, name) => t(JSON.stringify(got) === JSON.stringify(want), name, got);
const G = {source: "garmin", type: "swim", sport: "LAP_SWIMMING", name: "Pool Swim"}, YD = "imperial", M = "metric";
// the member's swim: 80 lengths of 25 yd, 32:02 of swimming inside 58:00
const a = {...G, id: "a", mi: 1.14, minutes: 58, avg_hr: 111}, sum = garminSwim({distanceInMeters: 1828.8, durationInSeconds: 3480, averageSpeedInMetersPerSecond: 1828.8 / 1922});
const x = {len: 80, m: sum.swimM, t: sum.swimT, v: sum.swimV, el: 3480, laps: 48};
is(swimWords(a, x, YD), {distance: "2,000 yd", time: "32:02", pace: "1:36/100 yd"}, "2,000 yd, 32:02 and 1:36 per 100 yd");
is(swimForCoach(a, x, YD), {distance: "2,000 yd", time: "32:02", avg_pace: "1:36/100 yd"}, "the coach gets the same numbers and no miles");
t(/yards/.test(swimAsk(YD)) && /metres/.test(swimAsk(M)), "the coach is asked for the member's units");
is(swimWords(a, {len: 80, el: 3469, laps: 48}, YD), {distance: "2,000 yd", time: "58 min", pace: ""}, "saved before this fix: 2,000 yd, the total time and no pace");
is(swimForCoach(a, {len: 80, el: 3469, laps: 48}, YD), {distance: "2,000 yd", total_time_with_rests: "58 min"}, "and the coach is told the time has rests in it");
is(swimWords(a, {...x, v: 1828.8 / 3480}, YD).pace, "", "an average speed that still counts the rest gives no pace");
is(swimNumbers(a, null, YD), "2,010 yd · 58 min · avg HR 111", "no details at all: the saved miles, to the nearest 10 yd");
// other pools
is(swimWords({...G, mi: 1.3, minutes: 48}, {len: 42, m: 2100, t: 2880, v: 2100 / 2400, laps: 23}, M), {distance: "2,100 m", time: "40:00", pace: "1:54/100 m"}, "a 50 m pool");
is(swimWords({...G, mi: 0.93, minutes: 33}, {len: 60, el: 1984}, M), {distance: "1,500 m", time: "33 min", pace: "2:12/100 m"}, "a 25 m pool, swum without a stop: the whole time is the swim");
is([[1.14, 80], [.93, 60], [1.3, 42], [.81, 57], [.76, 49], [3.95, 127], [0, 0], [1.14, 7]].map(([m, l]) => poolOf(m, l)), [22.86, 25, 50, 22.86, 25, 50, null, null], "the pool is worked out from the lengths, or left alone");
// open water, Strava, typed in, Apple Health
is(swimWords({...G, sport: "OPEN_WATER_SWIMMING", mi: 1.4, minutes: 39}, {m: 2253, t: 2340, v: 2253 / 1100, laps: 5, gps: 1}, M), {distance: "2,253 m", time: "39 min", pace: "1:44/100 m"}, "open water keeps the watch's own time");
is(swimWords({source: "strava", type: "swim", mi: 1.14, minutes: 32}, {}, YD).pace !== "", true, "Strava's time is moving time, so its pace stays");
is(swimWords({source: "manual", type: "swim", mi: .62, minutes: 35}, {}, YD).pace !== "", true, "a swim typed in by hand keeps its pace");
is(swimWords({source: "apple", type: "swim", mi: .57, minutes: 33}, {pool: 22.86}, YD).pace, "", "Apple Health's time has rests in it: no pace");
is(garminSwim({distanceInMeters: "x", durationInSeconds: -1, averageSpeedInMetersPerSecond: 40}), {}, "junk is left out"); is(swimOf({mi: 0, minutes: 13, source: "whoop"}, "not json").m, 0, "no distance, bad details: nothing breaks");
// on the way to the app
const rv = {a: {headline: "Steady", numbers: "1.14 mi · 58 min · 50:53/mi", meaning: "You held 50:53/mi.", next: "Tomorrow is an easy 3.5 mile run."}, r: {numbers: "4 mi", meaning: "4 miles done."}};
const run = {id: "r", type: "run", mi: 4, minutes: 36, swim_x: null}, out = showSwims([{...a, swim_x: JSON.stringify(x)}, run], rv, YD);
t(out[0].mi === 1.13636 && out[0].minutes === 58 && out[0].swim_sec === 1922 && !("swim_x" in out[0]), "the app gets the exact distance and the seconds swum; the minutes stay (training load)", out[0]);
t(rv.a.numbers === "2,000 yd · 32:02 · 1:36/100 yd · avg HR 111" && rv.a.meaning === "" && /3.5 mile run/.test(rv.a.next), "an older coach note shows yards, and tomorrow's run keeps its miles", rv.a);
t(run.mi === 4 && !("swim_sec" in run) && rv.r.numbers === "4 mi" && rv.r.meaning === "4 miles done.", "runs are untouched");
t(Math.round(out[0].mi * 1760 / 10) * 10 === 2000, "app versions already on phones read 2,000 yd from it");
// a run in km (Dec 29): the metres are kept beside the miles, so 5,000 m is 5 km and not 5.01
is(garminDist({distanceInMeters: 5000.04}), {distM: 5000}, "a run's metres are kept"); is([garminDist({}), garminDist({distanceInMeters: 0}), garminDist({distanceInMeters: "x"})], [{}, {}, {}], "none without a distance");
const km = (mi, x, u = M) => HU.dist(showSwims([{id: "k", type: "run", mi, minutes: 25, swim_x: x}], {}, u)[0].mi, M, 2);
is([km(3.11, null), km(3.11, '{"m":5000}'), km(6.21, '{"m":10000}'), km(3.11, '{"m":null}'), km(3.5, '{"m":5000}'), km(3.11, "junk")], [5.01, 5, 10, 5.01, 5.63, 5.01], "5,000 m reads 5 km; without metres, or when the miles were corrected since, the saved miles stay");
is(showSwims([{id: "k", type: "run", mi: 3.11, swim_x: '{"m":5000}'}], {}, YD), [{id: "k", type: "run", mi: 3.11}], "a member on miles gets what was saved");
console.log(bad ? bad + " failed" : "all passed"); if (bad) process.exit(1);
