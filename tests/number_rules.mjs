// The rules for numbers nobody can do (Dec 30, 2026), by themselves. Runs with the plan tests on every pull request; tests/number_sense.mjs
// sends the same mistakes through the real API.
import {tooFast, checkLift, checkWorkout} from "../api/number_sense.mjs";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
for (const [k, mi, min, is] of [["run", 3, 3, true], ["run", 2, 1, true], ["run", 13.11, 5, true], ["run", 1, 4, false], ["run", 3.11, 13, false], ["run", 26.2, 121, false], ["run", .06, 0, false], ["run", .25, 1, false], ["run", 5, 0, false],
  ["bike", 25, 48, false], ["bike", 40, 20, true], ["swim", .93, 15, false], ["swim", 2.4, 45, false], ["swim", 1, 5, true], ["other", 40, 45, false]]) t(tooFast(k, mi, min) === is, k + " " + mi + " mi in " + min + " min is " + (is ? "caught" : "fine"));
t(checkLift("Bench press", 1310) && !checkLift("Bench press", 1200) && !checkLift("Leg press", 1310) && !checkLift("Plank", null), "1,310 lb is caught on a bench press, never on a leg press");
t(checkWorkout({type: "run", mi: 3, minutes: 3}, {auto: true, route: true}).mi === 3, "a distance GPS measured is left alone");
export default bad;
