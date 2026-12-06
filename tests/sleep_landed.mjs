// Morning push honesty (Dec 6, 2026). Matthew got "Your readiness and sleep are in" while nothing had synced: the push only
// checked for any watch data in the last 3 days. HP.sleepLanded says whether last night really came in, from any tracker.
//   node tests/sleep_landed.mjs
import "../plan.js";
const HP = globalThis.HP; let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const day = "2026-12-06";
ok(HP.sleepLanded({[day]: {sleep_h: 7.2, source: "garmin"}}, day), "last night's sleep saved today: in");
ok(HP.sleepLanded({[day]: {sleep_score: 81, source: "oura"}}, day), "a sleep score alone (Oura, WHOOP) counts as in");
ok(!HP.sleepLanded({[day]: {hrv: 58, source: "garmin"}}, day), "HRV alone is NOT in: there is no readiness to show yet");
ok(HP.sleepLanded({[day]: {sleep_h: 7}}, day) === !!HP.readiness(null, HP.devSignals({[day]: {sleep_h: 7}}, day)), "agrees with readiness() on a night with sleep");
ok(HP.sleepLanded({[day]: {sleep_h: 6.5, source: "apple"}}, day), "Apple Health sleep counts as in");
ok(!HP.sleepLanded({"2026-12-03": {sleep_h: 6.6, hrv: 126}}, day), "data from 3 days ago is NOT in (the Dec 6 bug)");
ok(!HP.sleepLanded({[day]: {steps: 900, stress: 30, sleep_h: null, hrv: null}}, day), "today's steps or stress alone are NOT in");
ok(!HP.sleepLanded({[day]: {sleep_h: 0}}, day), "a zero night is NOT in");
ok(!HP.sleepLanded({}, day) && !HP.sleepLanded(null, day), "no data at all is NOT in");
console.log(failed ? failed + " failed" : "sleep landed: all checks pass"); process.exit(failed ? 1 : 0);
