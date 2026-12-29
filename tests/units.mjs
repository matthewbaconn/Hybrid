// Units (Dec 7, 2026: a member asked for metric). Tests the one shared utility, units.js:
//   - every conversion and its round trip (mi<->km, min/mi<->min/km, ft<->m, lb<->kg, in<->cm, F<->C)
//   - the same rounding everywhere, and bad input giving null or "", never NaN
//   - typed input in the member's unit going back to stored units
//   - plan prose converted for metric, untouched for imperial, HTML tags and race names left alone
//   - the sign-up default from the device locale (imperial only for US, LR, MM)
//   - the Garmin push: metric members get km wording, the distances and pace targets stay exact meters and m/s
// Run: node tests/units.mjs   (also run from tests/plan_features.mjs, so the PR checks run it)
import "../units.js";
import "../plan.js";
const HU = globalThis.HU, HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

// raw conversions and round trips
t(near(HU.miToKm(1), 1.609344) && near(HU.kmToMi(HU.miToKm(13.1)), 13.1), "mi <-> km round trip");
t(near(HU.secKmToMi(HU.secMiToKm(510)), 510), "sec/mi <-> sec/km round trip");
t(near(HU.mToFt(HU.ftToM(1234)), 1234) && near(HU.ftToM(1), 0.3048), "ft <-> m round trip");
t(near(HU.kgToLb(HU.lbToKg(185)), 185) && near(HU.lbToKg(1), 0.45359237), "lb <-> kg round trip");
t(near(HU.cmToIn(HU.inToCm(70)), 70) && near(HU.inToCm(1), 2.54), "in <-> cm round trip");
t(near(HU.cToF(HU.fToC(82)), 82) && HU.fToC(32) === 0 && HU.fToC(212) === 100 && HU.fToC(-40) === -40, "F <-> C round trip and fixed points");

// display numbers and strings
t(HU.distStr(6, "metric") === "9.7 km" && HU.distStr(6, "imperial") === "6 mi" && HU.distStr(26.219, "metric") === "42.2 km", "distance strings");
t(HU.dist(3.107, "metric") === 5 && HU.dist(13.109, "metric") === 21.1, "5K and half marathon distances in km");
t(HU.paceStr(480, "imperial") === "8:00/mi" && HU.paceStr(480, "metric") === "4:58/km", "8:00/mi is 4:58/km");
t(HU.paceStr(386.2, "metric") === "4:00/km", "a 6:26/mi pace is 4:00/km");
t(HU.paceRange(600, 560, "metric") === "5:48–6:13/km", "a pace range runs fast to slow");
t(HU.paceOff(5, "metric") === 3 && HU.paceOff(-10, "metric") === -6 && HU.paceOff(5, "imperial") === 5, "pace offsets in s/km");
t(HU.speedStr(6.5, "metric") === "10.5 km/h" && HU.speedStr(6.5, "imperial") === "6.5 mph", "treadmill speeds");
t(HU.elevStr(1000, "metric") === "305 m" && HU.elevStr(1200, "imperial") === "1,200 ft", "elevation");
t(HU.weightStr(185, "metric") === "83.9 kg" && HU.weightStr(45, "metric") === "20.4 kg" && HU.weightStr(185.5, "imperial") === "185.5 lb", "body and lifting weight");
t(HU.heightStr(70, "metric") === "178 cm" && HU.heightStr(70, "imperial") === "5′10″", "height");
t(HU.tempStr(82, "metric") === "28°C" && HU.tempStr(82, "imperial") === "82°F", "temperature");
t(HU.du("metric") === "km" && HU.pu("metric") === "/km" && HU.wu("metric") === "kg" && HU.du("x") === "mi" && HU.du() === "mi", "labels; anything unknown is imperial");

// bad input
t(HU.dist(null, "metric") === null && HU.dist("x", "metric") === null && HU.distStr(undefined, "metric") === "" && HU.paceStr(NaN, "metric") === "", "bad input is null or empty, never NaN");
t(HU.mss(0) === "–:––" && HU.mss(99999) === "–:––", "a zero or huge pace shows a dash");
t(HU.dist(0, "metric") === 0 && HU.weight(0, "metric") === 0, "zero stays zero");

// input -> stored units, and back again showing what was typed
t(HU.distIn("10", "metric") === 6.214 && HU.distIn("6.2", "imperial") === 6.2 && HU.distIn("", "metric") === null, "typed km become miles");
t(HU.dist(HU.distIn("10", "metric"), "metric") === 10 && HU.dist(HU.distIn("21.1", "metric"), "metric") === 21.1, "typed km show back the same");
t(HU.weight(HU.weightIn("80", "metric"), "metric") === 80 && HU.weight(HU.weightIn("72.5", "metric"), "metric") === 72.5, "typed kg show back the same");
t(HU.weightIn("80,5", "metric") === HU.weightIn("80.5", "metric"), "a decimal comma works");
t(HU.height(HU.heightIn("178", "metric"), "metric") === 178, "typed cm show back the same");
t(HU.paceIn(300, "metric") === 483 && HU.paceIn(300, "imperial") === 300, "a typed 5:00/km is 8:03/mi");
t(HU.pace(HU.paceIn(300, "metric"), "metric") === 300, "a typed pace shows back the same");
for (let km = 0.5; km <= 50; km += 0.1){ const k = Math.round(km * 10) / 10; if (HU.dist(HU.distIn(k, "metric"), "metric") !== k){ t(false, "round trip " + k + " km"); break; } }
for (let kg = 30; kg <= 200; kg += 0.1){ const k = Math.round(kg * 10) / 10; if (HU.weight(HU.weightIn(k, "metric"), "metric") !== k){ t(false, "round trip " + k + " kg"); break; } }
t(true, "every km from 0.5 to 50 and kg from 30 to 200 (0.1 steps) survives a round trip");

// plan prose
const M = s => HU.text(s, "metric");
t(M("Warm up 1.5 mi easy") === "Warm up 2.4 km easy", "step label distance");
t(M("Easy 9:46–10:36 /mi") === "Easy 6:04–6:35 /km", "pace range in text");
t(M("Goal 8:00/mi") === "Goal 4:58/km", "pace in text");
t(M("Reps 5 s/mi faster") === "Reps 3 s/km faster", "pace offset in text");
t(M("long runs get 2 mi shorter") === "long runs get 3.2 km shorter", "distance mid-sentence");
t(M("6 × 800 m at threshold, 90 s rest") === "6 × 800 m at threshold, 90 s rest", "metric reps stay as they are");
t(M("8 × 1 km runs") === "8 × 1 km runs" && M("Half marathon") === "Half marathon" && M("5K race") === "5K race", "race names and km stay");
t(M("3 × 1 mi at threshold") === "3 × 1.6 km at threshold", "mile reps");
t(M("Try 45 lb (5 lb more)") === "Try 20.4 kg (2.3 kg more)", "lift weights");
t(M("Speeds: Easy 5.5–6.0 mph") === "Speeds: Easy 8.9–9.7 km/h", "speed range");
t(M("310 ft of climb") === "94 m of climb" && M("82°F") === "28°C", "elevation and temperature");
t(M("Run miles this week") === "Run kilometers this week" && M("weekly mileage") === "weekly distance", "words");
t(M('<b class="a-mi">6 mi</b>') === '<b class="a-mi">9.7 km</b>', "HTML tags are never touched");
t(M("Mileset") === "Mileset" && M("10 minutes") === "10 minutes" && M("5 min") === "5 min", "Mileset and minutes stay");
t(HU.text("Warm up 1.5 mi easy", "imperial") === "Warm up 1.5 mi easy" && HU.text(null, "metric") === null, "imperial text is untouched");
t(!HU.IMPERIAL_LEFT.test(M("Warm up 1 mi easy, then 4 × 1 mi at 7:10/mi, 2 mi cool-down. Long runs 10–12 miles. 45 lb.")), "nothing imperial left after converting");

// sign-up default
t(HU.fromLocale("en-US") === "imperial" && HU.fromLocale("en_LR") === "imperial" && HU.fromLocale("my-MM") === "imperial", "US, Liberia, Myanmar are imperial");
t(HU.fromLocale("en-GB") === "metric" && HU.fromLocale("de-DE") === "metric" && HU.fromLocale("en-CA") === "metric" && HU.fromLocale("fr") === "metric" && HU.fromLocale("zh-Hans-CN") === "metric", "everywhere else is metric");
t(HU.fromLocale("en") === "imperial" && HU.fromLocale("") === "imperial", "no country: imperial");

// AI line
t(/METRIC/.test(HU.aiLine("metric")) && /km/.test(HU.aiLine("metric")) && HU.aiLine("imperial") === "" && HU.aiLine() === "", "the coach is told when the unit is metric; imperial prompts are unchanged");

// Garmin push: same meters and m/s, metric wording
const pl = HP.buildPlan({goal: "half", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, age: 30}, "2026-12-07");
const ses = pl.weeks.flatMap(w => w.days).flatMap(d => d.sessions).find(s => s.type === "workout" && (s.steps || []).some(x => / mi\b/.test(x[0])));
const gi = HP.garminWorkout(pl, ses, {}, null, "2026-12-10"), gm = HP.garminWorkout(pl, ses, {}, null, "2026-12-10", "metric");
const flat = w => w.segments[0].steps.flatMap(s => s.steps ? s.steps : [s]);
t(ses && gi && gm, "a run workout with mile steps gets a Garmin workout");
t(JSON.stringify(flat(gi).map(s => [s.durationType, s.durationValue, s.durationValueType, s.targetType, s.targetValueLow, s.targetValueHigh])) === JSON.stringify(flat(gm).map(s => [s.durationType, s.durationValue, s.durationValueType, s.targetType, s.targetValueLow, s.targetValueHigh])), "metric pushes the same distances (meters) and pace targets (m/s)");
t(flat(gm).some(s => / km\b/.test(s.description)) && !flat(gm).some(s => HU.IMPERIAL_LEFT.test(s.description)) && !HU.IMPERIAL_LEFT.test(gm.workoutName + gm.description), "metric Garmin step names say km, never mi");
t(flat(gi).some(s => / mi\b/.test(s.description)), "imperial Garmin step names still say mi");

// race splits per km for metric
const sp = HP.raceSplits({profile: {goal: "half", goalSec: 6300}, pred: {}}, "metric"), si = HP.raceSplits({profile: {goal: "half", goalSec: 6300}, pred: {}});
t(sp && si && sp.rows[sp.rows.length - 1].label === "21.1" && si.unit === "mi" && near(sp.rows[sp.rows.length - 1].time, si.rows[si.rows.length - 1].time, 1) && sp.unit === "km" && near(sp.rows[0].mi, 5 / 1.609344, .001), "race splits come per km for metric");

// recorded swims and rides (Dec 27, #968): 100 lengths of a 25 yd pool, stored as 1.42 mi, is 2,500 yd everywhere, never 2,499
{ const sw = {type: "swim", mi: 1.42, minutes: 50, avg_hr: 131}, pool = {len: 100, pool: 22.86}, laps = Array.from({length: 25}, () => [91.44, 108]), F = (u, st, l, tr) => HU.swimFacts(sw, u, st, l || [], tr);
  t(F("imperial", pool).distance === "2,500 yd" && F("imperial", pool).avg_pace === "2:00/100 yd", "a counted pool swim: " + F("imperial", pool).distance + ", " + F("imperial", pool).avg_pace);
  t(F("metric", pool).distance === "2,286 m" && / ?m$/.test(F("metric", pool).avg_pace), "the same swim in metric: " + F("metric", pool).distance + ", " + F("metric", pool).avg_pace);
  t(F("imperial", null, laps).avg_pace === "1:48/100 yd" && F("imperial", null, laps).rest === 300, "laps that cover the swim leave out rest at the wall");
  t(F("imperial", null).distance === "2,500 yd", "no count, laps or route: the stored miles to the nearest 10 yd");
  t(F("imperial", {len: 10, pool: 22.86}).distance === "2,500 yd", "a pool count that doesn't fit the distance isn't used");
  t(HU.sportNumbers(sw, F("imperial", pool)) === "2,500 yd · 2:00/100 yd · 131 bpm", "the coach note's numbers for a swim");
  const r = {type: "bike", mi: 20, minutes: 60}; t(/mph/.test(HU.sportNumbers(r, HU.rideFacts(r, "imperial"))) && /km\/h/.test(HU.sportNumbers(r, HU.rideFacts(r, "metric"))) && !/\/mi/.test(HU.sportNumbers(r, HU.rideFacts(r, "imperial"))), "a ride's note shows speed, never a running pace");
  const e = {type: "swim", mi: 0, minutes: 30}; t(HU.sportNumbers(e, HU.swimFacts(e, "imperial", null, [], null)) === "", "a swim with no distance shows no made-up numbers");
  const m = {type: "swim", mi: 1.13636, minutes: 58, avg_hr: 111, swim_sec: 1922}, f = HU.swimFacts(m, "imperial", {}, [], null), z = HU.swimFacts({...m, swim_sec: 0}, "imperial", {}, [], null);
  t(f.distance === "2,000 yd" && f.sec === 1922 && f.rest === 1558 && f.avg_pace === "1:36/100 yd", "80 lengths of 25 yd: 2,000 yd, 32:02 and 1:36 per 100, with the rest on its own");
  t(z.distance === "2,000 yd" && z.sec === 3480 && z.avg_pace === "", "rest not known: the whole time and no pace"); }

console.log(bad ? bad + " failed" : "ALL PASS"); if (import.meta.url.endsWith("/units.mjs") && process.argv[1] && process.argv[1].endsWith("units.mjs")) process.exit(bad ? 1 : 0);
export default bad;
