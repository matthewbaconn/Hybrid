// Bedtime push sleep average (Dec 6, 2026): api/sleep_week.mjs. Plain logic test, no API needed.
//   node tests/sleep_week.mjs
import { weekSleepAvg } from "../api/sleep_week.mjs";

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const T = "2026-12-06", d = n => new Date(Date.parse(T + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10);
const near = (a, b) => a != null && Math.abs(a - b) < 1e-9;

// check-ins in the order a database without ORDER BY might hand them back: old ones last
const ci = {}; for (const n of [0, 1, 2, 3, 4, 5, 6]) ci[d(n)] = {sleep_h: 7}; for (const n of [7, 8, 9, 10, 11, 12, 13]) ci[d(n)] = {sleep_h: 4};
ok(near(weekSleepAvg({}, ci, T), 7), "only the 7 nights ending last night count, whatever order the rows came in (" + weekSleepAvg({}, ci, T) + ")");

ok(weekSleepAvg({}, {[d(0)]: {sleep_h: 8}, [d(1)]: {sleep_h: 6}}, T) === null, "2 nights: no average (the sentence is left out)");
ok(near(weekSleepAvg({}, {[d(0)]: {sleep_h: 8}, [d(1)]: {sleep_h: 6}, [d(6)]: {sleep_h: 7}}, T), 7), "3 nights: averaged");
ok(weekSleepAvg({}, {[d(0)]: {sleep_h: 8}, [d(1)]: {sleep_h: 6}, [d(7)]: {sleep_h: 7}, [d(-1)]: {sleep_h: 7}}, T) === null, "a night 8 days ago or tomorrow doesn't count");

// the tracker wins a night it has hours for; a check-in fills the nights it doesn't
const dev = {[d(0)]: {sleep_h: 6}, [d(1)]: {sleep_h: 6, sleep_score: 70}, [d(2)]: {sleep_score: 80}};
const c2 = {[d(0)]: {sleep_h: 9}, [d(2)]: {sleep_h: 8}, [d(3)]: {sleep_h: 7}};
ok(near(weekSleepAvg(dev, c2, T), (6 + 6 + 8 + 7) / 4), "tracker hours first, check-in for nights the tracker has no hours (" + weekSleepAvg(dev, c2, T) + ")");

ok(weekSleepAvg({[d(0)]: {sleep_h: 0}, [d(1)]: {sleep_h: null}}, {[d(2)]: {sleep_h: 0}}, T) === null, "zero or missing hours are not nights");
ok(weekSleepAvg(null, null, T) === null && weekSleepAvg(undefined, {}, T) === null, "no data: no average");

console.log(failed ? failed + " sleep week check(s) failed" : "sleep week: all checks pass");
process.exit(failed ? 1 : 0);
