// Km everywhere (Dec 15, 2026: a member with Kilometers picked still saw miles on the Calendar's day labels).
// Takes the short labels straight from index.html and checks them in both units:
//   - a Calendar day says "Easy 4.8" for a metric member (3 mi) and "Easy 3" for imperial, never the raw miles
//   - the day and move-a-workout labels (dayLabel, sessShort) say km for metric and mi for imperial
//   - the places that print a workout's full title ("Easy run · 3 mi") pass it through the units helper
// Run: node tests/km_labels.mjs   (also run from tests/plan_features.mjs, so the PR checks run it)
import "../units.js";
import {readFileSync} from "node:fs";
const HU = globalThis.HU, html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const grab = re => { const m = html.match(re); return m ? m[0] : ""; };
const calSrc = grab(/function calLabel\(s\)\{[\s\S]*?\n\}/), dayLSrc = grab(/const dayLabel = [^\n]*/), shortSrc = grab(/const sessShort = [^\n]*/);
t(!!calSrc && !!dayLSrc && !!shortSrc, "found calLabel, dayLabel and sessShort in index.html");
const make = u => new Function("HU", "u", "const units = () => u, uDn = (mi, dp) => HU.dist(mi, units(), dp), uX = s => HU.text(s, units());\n" +
  calSrc + "\n" + dayLSrc.replace(/^const /, "var ") + "\n" + shortSrc.replace(/^const /, "var ") + "\nreturn {calLabel, dayLabel, sessShort};")(HU, u);
const M = make("metric"), I = make("imperial");
const easy = {type: "easy", title: "Easy run · 3 mi", mi: 3}, long = {type: "long", title: "Long run · 10 mi", mi: 10}, hills = {type: "workout", title: "Hills · 3 mi", mi: 3}, lift = {type: "lift", title: "Lower body", mi: 0};
t(M.calLabel(easy) === "Easy 4.8", "metric Calendar easy day reads Easy 4.8 (got " + M.calLabel(easy) + ")");
t(M.calLabel(long) === "Long 16.1", "metric Calendar long run reads Long 16.1 (got " + M.calLabel(long) + ")");
t(M.calLabel(hills) === "Hills 4.8", "metric Calendar hills day reads Hills 4.8 (got " + M.calLabel(hills) + ")");
t(I.calLabel(easy) === "Easy 3" && I.calLabel(long) === "Long 10", "imperial Calendar keeps miles (Easy 3, Long 10)");
t(M.calLabel(lift) === "Lift" && I.calLabel(lift) === "Lift", "a lift day reads Lift in both");
const day = {sessions: [easy, lift]};
t(/4\.8 km/.test(M.dayLabel(day)) && !/\bmi\b/.test(M.dayLabel(day)), "metric day label says km (" + M.dayLabel(day) + ")");
t(/3 mi/.test(I.dayLabel(day)), "imperial day label says mi");
t(/4\.8 km/.test(M.sessShort([easy])) && !/\bmi\b/.test(M.sessShort([easy])), "metric move-a-workout label says km");
t(M.dayLabel({sessions: []}) === "Rest day" && M.sessShort([]) === "Rest", "rest days stay Rest");
// full titles carry " · 3 mi": printed through escU / uX, never bare esc
t(/class="sess-t">' \+ escU\(s\.title\) \+ ' <span class="chip">Skipped/.test(html), "a skipped workout's title is in the member's units");
t(/class="gt-ttl">' \+ escU\(s\.title\)/.test(html), "the guided workout's title is in the member's units");
t(/escU\(w\.first\.t\)/.test(html), "the plan preview's first workout is in the member's units");
t(/mi = s\.mi \? uDn\(s\.mi, 1\) : null/.test(html) && /'<small>' \+ uDU\(\) \+ '<\/small><\/b><span>Distance/.test(html), "the first-workout card's distance and unit follow the setting");
t(!/<small>mi<\/small>/.test(html), "no screen hard-codes a mi unit label");
// swims (plans count yards): metric reads meters, in titles, steps and the numbers
t(HU.text("Long swim · 1500 yd", "metric") === "Long swim · 1375 m" && HU.text("Long swim · 1500 yd", "imperial") === "Long swim · 1500 yd", "swim titles read meters for metric, yards for imperial");
t(HU.swimStr(2000, "metric") === "1,825 m" && HU.swimStr(2000, "imperial") === "2,000 yd", "swim totals read 1,825 m or 2,000 yd");
t(!/comma\(s\.yd\) \+ ' yd'/.test(html) && !/comma\(ls\.mi \* 1760\) \+ ' yd'/.test(html), "no swim distance hard-codes yd");
t(/'<span>' \+ escU\(note\) \+ '<\/span>/.test(html), "a workout's coaching note (paces per mile) follows the setting");
console.log(bad ? bad + " failed" : "km labels: all pass"); if (process.argv[1] && process.argv[1].endsWith("km_labels.mjs")) process.exit(bad ? 1 : 0);
export default bad;
