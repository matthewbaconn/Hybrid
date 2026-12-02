// D1 busy exporting (Dec 2, 2026; api/d1_busy.mjs). While the nightly backup exports the database, D1 answers
// "D1_ERROR: Currently processing a long-running export". HQ's reads try again (3 tries over about 2 s), then get a 503
// with Retry-After instead of a 500, and that is never sent to Sentry. HQ's polls treat a 503 as "try again later".
//   node tests/d1_busy.mjs        (plain Node, no network, no database)
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {isD1Busy, whileExportRuns, retriesWhenBusy, BUSY_WAITS, BUSY_RETRY_AFTER} from "../api/d1_busy.mjs";

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const here = p => fileURLToPath(new URL(p, import.meta.url));
const BUSY = "D1_ERROR: Currently processing a long-running export";

// which errors count as busy
ok(isD1Busy(new Error(BUSY)), "the export error is busy");
ok(isD1Busy(new Error("D1_ERROR: Currently processing a Long-Running Export.")), "case doesn't matter");
ok(isD1Busy(Object.assign(new Error("D1_ERROR"), {cause: new Error(BUSY)})), "busy when wrapped as the cause");
ok(isD1Busy(BUSY), "a bare string counts too");
ok(!isD1Busy(new Error("D1_ERROR: no such table: hq_box")) && !isD1Busy(new Error("UNIQUE constraint failed")), "other D1 errors aren't busy");
ok(!isD1Busy(null) && !isD1Busy(undefined) && !isD1Busy(new Error("")), "nothing isn't busy");

// which requests are tried again: only HQ's reads
ok(retriesWhenBusy("GET", "/api/hq-state") && retriesWhenBusy("GET", "/api/hq/tel/" + "a".repeat(64)) && retriesWhenBusy("GET", "/api/hq/box/" + "b".repeat(64)) && retriesWhenBusy("GET", "/api/hq/ok/" + "c".repeat(64)), "HQ's GET reads are tried again");
ok(!retriesWhenBusy("POST", "/api/hq/box/" + "b".repeat(64)) && !retriesWhenBusy("POST", "/api/hq/ok/answer") && !retriesWhenBusy("POST", "/api/hq-state"), "HQ's writes are never run twice");
ok(!retriesWhenBusy("GET", "/api/me") && !retriesWhenBusy("GET", "/api/hqx") && !retriesWhenBusy("GET", "/api/unsubscribe"), "member routes aren't tried again");

// the retry loop
ok(BUSY_WAITS.length === 2 && BUSY_WAITS.reduce((a, b) => a + b, 0) <= 2500, "3 tries over about 2 seconds (waits " + BUSY_WAITS.join(", ") + " ms)");
ok(BUSY_RETRY_AFTER > 0 && BUSY_RETRY_AFTER <= 30, "Retry-After is a few seconds");
{ const slept = []; let n = 0;
  const v = await whileExportRuns(async () => { if (++n < 3) throw new Error(BUSY); return {fine: true}; }, {sleep: async ms => { slept.push(ms); }});
  ok(v && v.fine && n === 3 && slept.join() === BUSY_WAITS.join(), "busy twice, then the read works: the answer comes back after the two waits"); }
{ const slept = []; let n = 0, err = null;
  try { await whileExportRuns(async () => { n++; throw new Error(BUSY); }, {sleep: async ms => { slept.push(ms); }}); } catch(e){ err = e; }
  ok(err && isD1Busy(err) && n === 3 && slept.length === 2, "still busy after 3 tries: the busy error is thrown (and becomes the 503)"); }
{ let n = 0, err = null;
  try { await whileExportRuns(async () => { n++; throw new Error("D1_ERROR: no such column"); }, {sleep: async () => { throw new Error("must not wait"); }}); } catch(e){ err = e; }
  ok(err && /no such column/.test(err.message) && n === 1, "any other error is thrown at once, never retried"); }
{ let n = 0; const v = await whileExportRuns(async () => { n++; return 7; }, {sleep: async () => { throw new Error("must not wait"); }});
  ok(v === 7 && n === 1, "a read that works runs once"); }
{ const t = Date.now(); let n = 0;
  await whileExportRuns(async () => { if (++n < 2) throw new Error(BUSY); return 1; }, {waits: [20, 20]});
  ok(n === 2 && Date.now() - t >= 15, "the real wait is used when no sleep is given"); }

// the Worker uses it: retries only HQ's reads, answers 503 + Retry-After, logs d1_busy, doesn't report to Sentry
const w = readFileSync(here("../api/worker.js"), "utf8");
ok(/import \{[^}]*isD1Busy[^}]*whileExportRuns[^}]*retriesWhenBusy[^}]*\} from "\.\/d1_busy\.mjs"/.test(w), "the Worker imports the busy helpers");
const handler = w.slice(w.indexOf("async fetch(req, env, ctx){"));
ok(/retriesWhenBusy\(req\.method, path\) \? await whileExportRuns\(go\) : await go\(\)/.test(handler), "the Worker retries only when retriesWhenBusy says so");
const busyAt = handler.indexOf("if (isD1Busy(e) && retriesWhenBusy(req.method, path))"), errAt = handler.indexOf('console.log("server error"'), sentryAt = handler.indexOf("reportError(env, e, req.method");
ok(busyAt > 0 && errAt > busyAt && sentryAt > errAt, "the busy answer comes before the server-error log and the Sentry report");
const busyBlock = handler.slice(busyAt, errAt);
ok(/503\)/.test(busyBlock) && /"Retry-After": String\(BUSY_RETRY_AFTER\)/.test(busyBlock) && /return reply/.test(busyBlock), "busy returns a 503 with Retry-After");
ok(/logEvent\(env, "db_busy"/.test(busyBlock) && !/reportError|server_error/.test(busyBlock), "busy is logged as db_busy, not as a server error or to Sentry");
ok(/console\.log\("db busy/.test(busyBlock), "busy also leaves a console line (the db_busy row can't be written while the export runs)");
ok(busyAt > 0, "only HQ's reads get the busy 503; any other route keeps the 500 and the Sentry report");

// HQ's polls: a 503 is "try again later" (the next poll), never "this read isn't live, stop asking for 10 minutes"
const core = readFileSync(here("../hq/core.js"), "utf8");
const stops = [...core.matchAll(/e\.status === (\d{3})/g)].map(m => +m[1]);
ok(stops.length > 0 && !stops.includes(503) && !stops.includes(500), "HQ never switches a read off for a 503 (it switches off only for " + [...new Set(stops)].join(", ") + ")");

console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
