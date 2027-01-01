// Incident fail-nightly_audit (Jan 1, 2027): the nightly e2e run crossed midnight UTC between the Weigh-in and the
// log-out check, and the day was read after the crossing, so "Weigh-in row is missing" was thrown instead of skipped.
// The day must be read right before the Weigh-in is saved, and nowhere later. Static check: node tests/runday_order.mjs
import fs from "fs";
const s = fs.readFileSync(new URL("./e2e.mjs", import.meta.url), "utf8");
const w = s.indexOf('await check("Weigh-in"');
const reads = [...s.matchAll(/runDay\s*=\s*new Date\(\)\.toDateString\(\)/g)].map(m => m.index);
let bad = "";
if (w < 0) bad = "Weigh-in check not found";
else if (reads.length !== 1) bad = `runDay is read ${reads.length} times (want once)`;
else if (reads[0] < w || reads[0] - w > 120) bad = "runDay is not read at the start of the Weigh-in check";
if (bad) { console.error("FAIL " + bad); process.exit(1); }
console.log("ok   runDay is read at the start of the Weigh-in check");
