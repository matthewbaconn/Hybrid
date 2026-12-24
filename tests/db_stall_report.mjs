// tools/db_stall_report.mjs prints into a PUBLIC log: nothing private may get out, and an export must stand out.
//   node tests/db_stall_report.mjs
import {ourTables, shape, slowLines, auditLines, waitLines, workLines, reason} from "../tools/db_stall_report.mjs";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "db stall report: " + m); if (!c) failed++; };
const T = ourTables(new URL("../api/migrations", import.meta.url).pathname);
ok(T.has("users") && T.has("events") && T.has("hq_box"), "knows our tables from the migrations");
const planted = ["jane", "gmail", "hunter2", "203.0.113", "vesper-read", "Lake Park"], leaks = s => planted.filter(p => s.toLowerCase().includes(p.toLowerCase()));
const sql = "SELECT name, 'jane doe' FROM users WHERE email = 'jane@gmail.com' AND note = 'Lake Park hunter2' AND id IN (SELECT ref FROM secretplan)";
const s = shape(sql, T);
ok(/^SELECT users #[0-9a-f]{6}$/.test(s), "a query shows its first word, our tables and a fingerprint: " + s);
ok(shape("jane@gmail.com", T).startsWith("OTHER (no table of ours) #"), "free text shows nothing of itself");
const slow = slowLines([{query: sql, avgDurationMs: 20133.4, numberOfTimesRun: 44}], T).join("\n");
ok(slow.startsWith("20.13 s on average, 44 runs: SELECT users #") && !leaks(slow).length, "slow query line: " + slow);
const at = (h, m) => "2026-12-23T" + h + ":" + m + ":01Z";
const item = (time, uri) => ({action: {type: "create", time, description: "jane did it"}, actor: {type: "user", context: "api_token", email: "jane@gmail.com", ip_address: "203.0.113.9", token_name: "vesper-read"},
  resource: {product: "d1", type: "database"}, raw: {uri, method: "POST"}});
const lines = auditLines([item(at("20", "10"), "/accounts/x/d1/database/y/export"), item(at("20", "20"), "/accounts/x/d1/database/y/export"),
  item(at("20", "33"), "/accounts/x/d1/database/y/query"), {action: {type: "update", time: at("20", "40")}, actor: {type: "user"}, resource: {product: "dns", type: "record"}}]);
ok(lines.length === 2 && lines[0] === "EXPORT (a full copy), by user through api_token: 2 times, 2 of them in the first minute of a ten-minute mark, 2026-12-23T20:10 to 2026-12-23T20:20 UTC", "an export stands out: " + lines[0]);
ok(!leaks(lines.join("\n")).length, "no name, email, address or key name in the account lines");
ok(slowLines(null, T).length === 0 && auditLines(undefined).length === 0, "no data: no lines, no crash");
const wl = waitLines("2026-12-24", [["2026-12-24T02:10:00Z", 20400], ["2026-12-24T03:07:00Z", 6100], ["2026-12-24T03:08:00Z", 90]].map(([datetimeMinute, queryBatchTimeMsP99]) => ({dimensions: {datetimeMinute}, quantiles: {queryBatchTimeMsP99}})));
ok(wl === "2026-12-24: 2 minutes with a wait over 5 s, 1 of them ten-minute marks; worst 12-24 02:10 20 s, 12-24 03:07 6 s", "a frozen minute stands out: " + wl);
const kl = workLines([{count: 3, sum: {queryDurationMs: 18000, rowsWritten: 7}, dimensions: {datetimeMinute: "2026-12-24T02:10:00Z", query: sql}}], T).join("\n");
ok(/^12-24 02:10  18\.00 s of work, 3 runs, 7 rows written: SELECT users #[0-9a-f]{6}$/.test(kl) && !leaks(kl).length, "the query behind a minute, nothing private: " + kl);
const why = reason('unknown field "jane" for jane@gmail.com in 0123456789abcdef0123456789abcdef'); ok(!leaks(why).length && !why.includes("0123456789"), "a refusal shows no id or quoted word: " + why);
ok(waitLines("jane", null).startsWith("?: 0 minutes") && workLines(null, T).length === 0, "no minutes: no crash");
process.exit(failed ? 1 : 0);
