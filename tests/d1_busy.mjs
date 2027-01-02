// Local Worker and D1 export retry checks. No network or live database.
import worker from "../api/worker.js";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {isD1Busy, isD1Full, withExportRetry, whileExportRuns, retriesWhenBusy, foodWrite, answersBusy, BUSY_RETRY_AFTER} from "../api/d1_busy.mjs";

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

// Route predicates now control only the existing busy response.
ok(retriesWhenBusy("GET", "/api/hq-state") && retriesWhenBusy("GET", "/api/hq/tel/" + "a".repeat(64)) && retriesWhenBusy("GET", "/api/hq/box/" + "b".repeat(64)) && retriesWhenBusy("GET", "/api/hq/ok/" + "c".repeat(64)), "HQ's GET reads get the busy response");
ok(!retriesWhenBusy("POST", "/api/hq/box/" + "b".repeat(64)) && !retriesWhenBusy("POST", "/api/hq/ok/answer") && !retriesWhenBusy("POST", "/api/hq-state"), "HQ's writes are never run twice");
ok(!retriesWhenBusy("GET", "/api/me") && !retriesWhenBusy("GET", "/api/hqx") && !retriesWhenBusy("GET", "/api/unsubscribe"), "member routes keep their original response");

// Dec 6: a member's food save/delete is tried again too (the live check's food save hit a backup export and got a 500)
const FID = "0123456789abcdef0123";
ok(foodWrite("POST", "/api/food") && foodWrite("DELETE", "/api/food/" + FID) && foodWrite("PUT", "/api/food/" + FID), "a food save, change and delete get the busy response");
ok(!foodWrite("GET", "/api/food") && !foodWrite("POST", "/api/food/analyze") && !foodWrite("DELETE", "/api/food/analyze") && !foodWrite("DELETE", "/api/food/" + FID + "x") && !foodWrite("POST", "/api/foodx"), "the paid AI food read and anything else is never run twice");
ok(foodWrite("PUT", "/api/profile") && foodWrite("PUT", "/api/done") && answersBusy("PUT", "/api/profile") && answersBusy("PUT", "/api/done"), "a plan save and a workout check-off get the busy response (Dec 11)");
ok(!foodWrite("GET", "/api/profile") && !foodWrite("POST", "/api/profile") && !foodWrite("PUT", "/api/profile/x"), "only the plan save itself, not reads or other paths");
ok(answersBusy("POST", "/api/food") && answersBusy("DELETE", "/api/food/" + FID) && answersBusy("GET", "/api/hq-state"), "food writes and HQ's reads answer busy with a 503");
ok(foodWrite("POST", "/api/account/setup-step") && foodWrite("POST", "/api/account/terms") && answersBusy("POST", "/api/account/setup-step"), "the sign-up step marker and the terms box get the busy response (Dec 15)");
ok(!foodWrite("GET", "/api/account/setup-step") && !foodWrite("POST", "/api/account/password") && !foodWrite("POST", "/api/account/email") && !foodWrite("POST", "/api/account/delete"), "password, email and delete are never run twice");
ok(!answersBusy("POST", "/api/food/analyze") && !answersBusy("GET", "/api/me") && !answersBusy("POST", "/api/activity"), "other routes keep the 500 and the Sentry report");
ok(BUSY_RETRY_AFTER > 0 && BUSY_RETRY_AFTER <= 30, "Retry-After is a few seconds");
{ const slept = []; let n = 0;
  const v = await whileExportRuns(async () => { if (++n < 3) throw new Error(BUSY); return {fine: true}; }, {remaining: () => 8000, sleep: async ms => { slept.push(ms); }});
  ok(v && v.fine && n === 3 && slept.length === 2 && slept.every(ms => ms >= 400 && ms <= 600), "busy twice, then the read works: the answer comes back after the two waits"); }
{ const slept = []; let n = 0, err = null;
  try { await whileExportRuns(async () => { n++; throw new Error(BUSY); }, {remaining: () => 8000 - slept.reduce((a,b) => a+b, 0), sleep: async ms => { slept.push(ms); }}); } catch(e){ err = e; }
  ok(err && isD1Busy(err) && n === slept.length + 1 && slept.reduce((a,b) => a+b, 0) === 8000, "still busy after eight seconds: the busy error is thrown (and becomes the 503)"); }
{ let n = 0, err = null;
  try { await whileExportRuns(async () => { n++; throw new Error("D1_ERROR: no such column"); }, {sleep: async () => { throw new Error("must not wait"); }}); } catch(e){ err = e; }
  ok(err && /no such column/.test(err.message) && n === 1, "any other error is thrown at once, never retried"); }
{ let n = 0; const v = await whileExportRuns(async () => { n++; return 7; }, {sleep: async () => { throw new Error("must not wait"); }});
  ok(v === 7 && n === 1, "a read that works runs once"); }
{ const t = Date.now(); let n = 0;
  await whileExportRuns(async () => { if (++n < 2) throw new Error(BUSY); return 1; }, {remaining: () => 20});
  ok(n === 2 && Date.now() - t >= 15, "the real wait is used when no sleep is given"); }

const w = readFileSync(here("../api/worker.js"), "utf8");
ok(w.includes("withExportRetry(env,") && w.match(/env = retryExports/g)?.length === 2, "fetch and cron wrap the selected database");
const handler = w.slice(w.indexOf("async fetch(req, env, ctx){"));
ok(handler.includes("await route(req, env, path, ctx)") && !handler.includes("whileExportRuns"), "one route invocation without a second retry loop");
const busyAt = handler.indexOf("if (isD1Busy(e) && answersBusy(req.method, path))"), errAt = handler.indexOf('console.log("server error"'), sentryAt = handler.indexOf("reportError(env, e, req.method");
ok(busyAt > 0 && errAt > busyAt && sentryAt > errAt, "the busy answer comes before the server-error log and the Sentry report");
const busyBlock = handler.slice(busyAt, errAt);
ok(/503\)/.test(busyBlock) && /"Retry-After": String\(BUSY_RETRY_AFTER\)/.test(busyBlock) && /return reply/.test(busyBlock), "busy returns a 503 with Retry-After");
ok(/logEvent\(env, "db_busy"/.test(busyBlock) && !/reportError|server_error/.test(busyBlock), "busy is logged as db_busy, not as a server error or to Sentry");
ok(/console\.log\("db busy/.test(busyBlock), "busy also leaves a console line (the db_busy row can't be written while the export runs)");
ok(busyAt > 0, "only HQ's reads and the food save/delete get the busy 503; any other route keeps the 500 and the Sentry report");

// HQ's polls: a 503 is "try again later" (the next poll), never "this read isn't live, stop asking for 10 minutes"
const core = readFileSync(here("../hq/core.js"), "utf8");
const stops = [...core.matchAll(/e\.status === (\d{3})/g)].map(m => +m[1]);
ok(stops.length > 0 && !stops.includes(503) && !stops.includes(500), "HQ never switches a read off for a 503 (it switches off only for " + [...new Set(stops)].join(", ") + ")");

// A successful write must never be replayed when the next statement is refused.
{
  const writes = [], start = Date.now, timer = globalThis.setTimeout;
  let elapsed = 0, refusals = 0;
  try {
    Date.now = () => elapsed;
    globalThis.setTimeout = (fn, ms) => { elapsed += ms; fn(); };
    const {DB} = withExportRetry({DB:{prepare(sql){ return {async run(){
      if (sql === "second" && elapsed < 3000){ refusals++; throw new Error(BUSY); }
      if (sql === "third") throw new Error(BUSY);
      writes.push(sql);
    }}; }}});
    await DB.prepare("first").run();
    await DB.prepare("second").run();
    ok(refusals > 0 && writes.join() === "first,second", "only the refused write repeats");
    let err;
    try { await DB.prepare("third").run(); } catch(e){ err = e; }
    ok(isD1Busy(err) && elapsed === 8000, "later statements share the remaining time");
  } finally { Date.now = start; globalThis.setTimeout = timer; }
}
// Dec 31: the database's line is full ("overloaded"): asked again with longer and longer pauses, written down once a minute
const FULL = "D1_ERROR: D1 DB is overloaded. Too many requests queued.";
ok(isD1Full(new Error(FULL)) && isD1Full(new Error("D1_ERROR: D1 DB is overloaded. Requests queued for too long.")) && !isD1Full(new Error(BUSY)) && !isD1Full(new Error("D1_ERROR: no such table")) && !isD1Full(null), "a full line is its own kind of busy");
{ const slept = []; let n = 0, why = null;
  await whileExportRuns(async () => { if (++n < 6) throw new Error(FULL); return 1; }, {remaining: () => 8000, sleep: async ms => { slept.push(ms); }, rescued: w => { why = w; }});
  ok(n === 6 && why === "full" && slept[0] < 230 && slept[4] >= 1000 && slept.every(ms => ms <= 3000), "a full line: the pauses grow (" + slept.join(", ") + " ms)"); }
{ const notes = []; let writes = 0;
  for (let k = 0; k < 5; k++){ let n = 0; const {DB} = withExportRetry({DB: {prepare: () => ({run: async () => { if (!n++) throw new Error(FULL); writes++; }})}}, w => notes.push(w)); await DB.prepare("x").run(); }
  ok(writes === 5 && notes.join() === "full", "five saves meet a full line: each saved once, one note in all"); }
await checkWorker();
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);

async function checkWorker(){
  const original = {fetch, setTimeout}, clock = Date.now;
  const key = "a".repeat(64), hq = "/api/hq/box/" + key;
  const health = "/api/healthkit/sync", food = "/api/food";
  async function request(path, duration, error = BUSY + "."){
    let elapsed = 0, attempts = 0, reports = 0, reads = 0;
    const saved = [], pending = [];
    Date.now = () => Date.parse("2026-12-25T12:00:00Z") + elapsed;
    globalThis.setTimeout = (fn, ms) => { elapsed += ms; queueMicrotask(fn); };
    globalThis.fetch = async url => { if (String(url).includes(".sentry.io/")) reports++; return {ok:true}; };
    const payload = path === health ? {days:[{date:"2026-12-24",steps:42}]} :
      path === food ? {date:"2026-12-24", items:[{name:"Toast",cal:80}]} : null;
    // For writes start the export at the batch, after authentication and last_seen.
    function check(batch = false){
      if (payload && !batch) return;
      attempts++;
      if (elapsed < duration) throw new Error(error);
    }
    const DB = {
      prepare(sql){
        return {sql, bind(...args){ this.args = args; return this; },
          async first(){
            check();
            if (sql.includes("FROM sessions")){ reads++; return {id:path, expires:"2099-01-01", terms_at:"2026-01-01"}; }
            return sql.includes("COUNT(") ? {n:0} : null;
          },
          async all(){ check(); return {results:[]}; },
          async run(){ check(); saved.push(this); return {meta:{changes:1}}; }
        };
      },
      async batch(rows){
        check(true);
        saved.push(...rows);
        return rows.map(() => ({results:[], meta:{changes:1}}));
      }
    };
    const req = new Request("https://local.invalid" + path, {
      method: payload ? "POST" : "GET", headers:{Authorization:"Bearer " + key, "Content-Type":"application/json"},
      body: payload ? JSON.stringify(payload) : undefined
    });
    const response = await worker.fetch(req, {DB, SENTRY_DSN:"https://" + key.slice(0,32) + "@o0.ingest.sentry.io/1"},
      {waitUntil: p => pending.push(p)});
    await Promise.all(pending);
    const rescued = saved.filter(s => s.args?.[1] === "db_rescued");
    return {response, elapsed, attempts, reports, reads, saved, rescued};
  }
  try {
    for (const path of ["/api/founding", "/api/notifications", health, hq, food]){
      const r = await request(path, 3000);
      ok(r.response.status === 200 && r.elapsed >= 3000 && r.elapsed < 3600 && !r.reports, path + " survives three seconds of export");
      ok(r.rescued.length === 1 && r.rescued[0].args[2] === 1 && !r.rescued[0].args[3], "one anonymous rescue");
      if (path === health || path === food){
        const table = path === health ? "health_daily" : "food";
        ok(r.reads === 1 && r.saved.filter(s => s.sql.startsWith("INSERT INTO " + table + " ")).length === 1, table + " saved once without replaying auth");
      }
    }
    for (const path of ["/api/founding", hq, food]){
      const r = await request(path, Infinity), legacy = path !== "/api/founding";
      ok(r.elapsed === 8000 && !r.rescued.length && r.response.status === (legacy ? 503 : 500) && r.reports === (legacy ? 0 : 1), "one eight-second budget and existing reporting for " + path);
      if (legacy) ok(r.response.headers.get("Retry-After") === String(BUSY_RETRY_AFTER), "busy response includes Retry-After");
    }
    for (const path of ["/api/founding", food]){
      const r = await request(path, 3000, FULL);
      ok(r.response.status === 200 && r.elapsed < 6000 && !r.reports, path + " survives three seconds of a full line");
    }
    const r = await request(health, Infinity, "D1_ERROR: no such column");
    ok(r.response.status === 500 && r.attempts === 1 && !r.elapsed && r.reports === 1, "different write error fails immediately");
  } finally { Object.assign(globalThis, original); Date.now = clock; }
}
