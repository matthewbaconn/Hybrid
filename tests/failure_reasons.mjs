// Dec 24, 2026 (incidents fail-health_import, fail-garmin_workout): a failed import or Garmin send logged only "HTTP 401" or
// "cron error", so the cause could not be told from the log. Each failure now says its reason and step, in fixed code words only.
//   node tests/failure_reasons.mjs
import {whyOf, refusalWhy, safeDetail, REMOVED} from "../api/events_safe.mjs";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const http = (status, step, msg = "Jane Doe's link is no good") => Object.assign(new Error(msg), {status, step});
ok(refusalWhy(http(401)) === "HTTP 401 invalid link", "a dead link says why");
ok(refusalWhy(http(400)) === "HTTP 400 unreadable" && refusalWhy(http(402)) === "HTTP 402 paused" && refusalWhy(http(413)) === "HTTP 413 too large", "other refusals say why");
ok(refusalWhy(http(418)) === "HTTP 418", "an unlisted status still logs its code");
ok(refusalWhy(new TypeError("x")) === "error TypeError", "a crash inside the import logs its error name");
ok(whyOf(http(502, "token")) === "Error HTTP 502 token", "a Garmin failure names the step and status");
ok(whyOf(new RangeError("x")) === "RangeError" && whyOf(Object.assign(new Error("x"), {step: "secret stuff"})) === "Error", "an unknown step is left out");
const logged = [refusalWhy(http(401)), refusalWhy(http(413)), refusalWhy(new TypeError("x")), "cron " + whyOf(http(502, "token")), "connect " + whyOf(http(500, "create")),
  "create net TypeError", "schedule net error", "cron " + whyOf(http(500, "takeoff")), "cron " + whyOf(http(500, "load")), "cron " + whyOf(http(500, "permissions"))];
for (const d of logged) ok(safeDetail(d) === d && d !== REMOVED, "kept by the privacy filter: " + d);
ok(!JSON.stringify(logged).includes("Jane"), "no message text reaches the detail");
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
