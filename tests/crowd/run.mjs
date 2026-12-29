// Crowd test: how many members Mileset holds at once, and what gives first. Everything is made up and stays on this machine.
//   node tests/crowd/run.mjs <members> routes          one of each request, alone: trips to the database, its time, server time
//   node tests/crowd/run.mjs <members> crowd 5,10,20   that many members opening the app every second, 20 s each
//   node tests/crowd/run.mjs <members> cron            the 15-minute job at a quiet time, at 7 AM and at 6 PM (ONLY=6:00 for one of them)
//   node tests/crowd/run.mjs <members> garmin          one Garmin delivery that carries half of the members
// DB_MS: one trip to the database in ms (5). AT: the clock (default Tuesday, Jan 12, 2027, charging on).
// The made-up members are kept in CROWD_DIR (the temp folder) and used again: delete them after changing seed.mjs or a migration.
// In a sandbox, put `unshare -rn` in front: then the whole test has no network at all.
import http from "node:http";
import {DatabaseSync} from "node:sqlite";
import {fork} from "node:child_process";
import {existsSync, mkdirSync, copyFileSync, rmSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {seed, token, uid} from "./seed.mjs";
const N = +process.argv[2] || 1000, mode = process.argv[3] || "routes", rates = (process.argv[4] || "5,10,20").split(",").map(Number), COPIES = +process.env.COPIES || 2, SECS = +process.env.SECS || 15;
const here = new URL("./", import.meta.url).pathname, base = join(process.env.CROWD_DIR || tmpdir(), "crowd"); mkdirSync(base, {recursive: true});
const AT = process.env.AT || "2027-01-12T20:07:00Z", seeded = join(base, `seed-${N}-${AT.slice(0, 10)}-${process.env.PUSH || .7}.sqlite`);
if (!existsSync(seeded)){ const t = Date.now(), b = seed(seeded, N, AT, {push: +(process.env.PUSH || .7)}); console.log(`seeded ${N} made-up members, ${(b / 1e6).toFixed(0)} MB, ${((Date.now() - t) / 1000).toFixed(0)} s`); }
let kids = [], socks = [];
const stop = () => { kids.forEach(k => k.kill("SIGKILL")); kids = []; }; process.on("exit", stop);
const start = (file, args, env) => new Promise((ok, no) => { const k = fork(join(here, file), args, {env: {...process.env, ...env}, execArgv: ["--no-warnings"]}); kids.push(k); k.once("message", ok); k.once("exit", c => no(new Error(file + " stopped " + c))); });
// the job tops up each Garmin calendar once a day, after 4 AM: already done today, unless the test is about that
const morningDone = file => { const db = new DatabaseSync(file), d = new Date(Date.parse(AT) - 5 * 3600e3).toISOString().slice(0, 10); db.exec(`INSERT OR IGNORE INTO notif_log (user_id, kind, day) SELECT user_id, 'gwork', '${d}' FROM garmin_links`); db.close(); };
async function up(at, copies = COPIES){
  const run = join(base, "run-" + process.pid); stop(); rmSync(run, {recursive: true, force: true}); mkdirSync(run); copyFileSync(seeded, join(run, "db.sqlite")); if (mode === "cron" && !process.env.GARMIN_MORNING) morningDone(join(run, "db.sqlite"));
  const db = join(run, "db.sock"); await start("db.mjs", [join(run, "db.sqlite"), db]);
  socks = Array.from({length: copies}, (_, i) => join(run, "app" + i + ".sock"));
  await Promise.all(socks.map(s => start("app.mjs", [], {SOCK: s, DB_SOCK: db, AT: at}))); return db;
}
const agent = new http.Agent({keepAlive: true, maxSockets: 4000}); let turn = 0;
const ask = (sock, path, {method = "GET", headers = {}, body} = {}) => new Promise(ok => { const t0 = performance.now(), q = http.request({socketPath: sock, path, method, agent, headers}, r => { const p = []; r.on("data", c => p.push(c)); r.on("end", () => ok({s: r.statusCode, h: r.headers, b: Buffer.concat(p), ms: performance.now() - t0})); }); q.on("error", e => ok({s: 0, h: {}, b: Buffer.from(e.message), ms: performance.now() - t0})); q.end(body); });
const call = (i, method, path, data, tail) => ask(socks[turn++ % socks.length], path, {method, headers: {...(i === null ? {} : {authorization: "Bearer " + token(i)}), "cf-connecting-ip": "10.0." + ((i || turn) % 250) + "." + (i || turn) % 199, "content-type": "application/json", ...(tail ? {"x-tail": "1"} : {})}, body: data ? JSON.stringify(data) : undefined});
const day = new Date(Date.parse(AT) - 5 * 3600e3).toISOString().slice(0, 10), pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0, f = (n, d = 0) => Number(n).toFixed(d);
const ACT = {
  open: i => ["GET", "/api/me"], bell: i => ["GET", "/api/notifications"], feed: i => ["GET", "/api/community/feed"], friends: i => ["GET", "/api/community"], medals: i => ["GET", "/api/community/medals"], crews: i => ["GET", "/api/crews"], founding: i => ["GET", "/api/founding"],
  food: i => ["POST", "/api/food", {date: day, meal: "Lunch", items: [{name: "Oats", cal: 300, protein: 10, carbs: 50, fat: 6}]}], done: i => ["PUT", "/api/done", {key: day + "-0", done: true}],
  checkin: i => ["PUT", "/api/checkin", {date: day, sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 2}], ask: i => ["POST", "/api/ask", {q: "Should I run today?"}], settings: i => ["PUT", "/api/settings", {n_bed: true}],
  signup: i => ["POST", "/api/signup", {email: "new" + Math.random().toString(36).slice(2) + "@crowd.invalid", password: "Crowd-test-123!x", name: "New", agree: true, adult: true}],
  garmin: i => ["POST", "/api/garmin/push?k=crowd-crowd-crowd-crowd-crowd-crowd", {dailies: [{userId: "g" + (i - i % 10), summaryId: "d" + i, calendarDate: day, restingHeartRateInBeatsPerMinute: 50, steps: 9000, activeKilocalories: 400, averageStressLevel: 30}]}]};
const report = {members: N, mode, db_ms: +(process.env.DB_MS || 5), at: AT};
if (mode === "routes"){
  const db = await up(AT, 1); for (let i = 0; i < 20; i++) await call(i * 10, "GET", "/api/me", null, true);
  report.routes = {};
  for (const [k, mk] of Object.entries(ACT)){
    const R = []; for (let i = 0; i < 15; i++){ const [m, p, d] = mk(30 + i * 10); R.push(await call(k === "signup" || k === "garmin" || k === "founding" ? null : 30 + i * 10, m, p, d, true)); }
    const bad = R.find(r => r.s !== 200), g = h => pct(R.map(r => +r.h[h] || 0), .5);
    report.routes[k] = {ms: pct(R.map(r => r.ms), .5), trips: g("x-trips"), all: g("x-trips-all"), sql: g("x-sql"), cpu: g("x-cpu"), kb: R[0].b.length / 1024, ...(bad ? {bad: bad.s + " " + bad.b.toString().slice(0, 140)} : {})};
    const x = report.routes[k]; console.log(`${k.padEnd(9)} answer ${f(x.ms).padStart(5)} ms  trips ${x.trips} (${x.all} with what follows)  database ${f(x.sql, 1)} ms  server ${f(x.cpu, 1)} ms  ${f(x.kb)} KB${x.bad ? "  BAD " + x.bad : ""}`);
  }
}
if (mode === "garmin"){   // one Garmin delivery that carries half of these members: how many of their days are stored, with our key and without
  for (const k of ["?k=crowd-crowd-crowd-crowd-crowd-crowd", ""]){
    if (!k) process.env.VARS = '{"GARMIN_PUSH_SECRET":""}';   // the app before that key is set takes Garmin's posts another way
    const db = await up(AT, 1), ids = Array.from({length: N}, (_, i) => i).filter(i => i % 10 < 5);
    const r = await call(null, "POST", "/api/garmin/push" + k, {dailies: ids.map(i => ({userId: "g" + i, summaryId: "d" + i, calendarDate: day, restingHeartRateInBeatsPerMinute: 44, steps: 12345, activeKilocalories: 400}))}, true);
    const n = JSON.parse((await ask(db, "/", {method: "POST", body: JSON.stringify([{q: "SELECT COUNT(*) AS n FROM health_daily WHERE rhr = 44", a: []}])})).b)[0].results[0].n;
    console.log(`${ids.length} members in one delivery${k ? "" : ", no key"}: answered ${r.s}, stored for ${n}`);
  }
}
if (mode === "crowd"){
  report.steps = [];
  for (const rate of rates){
    const db = await up(AT); await Promise.all(socks.map(s => ask(s, "/api/me", {headers: {authorization: "Bearer " + token(0)}}))); await ask(db, "/reset");
    const lat = {}, bad = {}; let live = 0, most = 0, n = 0; const all = [];
    const go = async (i, k) => { const [m, p, d] = ACT[k](i), r = await call(i, m, p, d); (lat[k] = lat[k] || []).push(r.ms); if (r.s !== 200){ const e = k + " " + r.s + " " + r.b.toString().slice(0, 100); bad[e] = (bad[e] || 0) + 1; } };
    const pause = ms => new Promise(r => setTimeout(r, ms));
    // one member's visit: opens the app, then two or three taps, a second or so apart
    const visit = async i => { live++; most = Math.max(most, live); await go(i, "open"); await go(i, "bell"); await pause(800); if (i % 3 === 0) await go(i, "feed"); if (i % 2 === 0) await go(i, "food"); await pause(800); if (i % 3 === 1) await go(i, "done"); if (i % 5 === 0) await go(i, "checkin"); live--; };
    const t0 = performance.now(); while (performance.now() - t0 < SECS * 1000){ all.push(visit((n * 7919) % N)); n++; const next = t0 + n * 1000 / rate; const w = next - performance.now(); if (w > 0) await pause(w); }
    const s = JSON.parse((await ask(db, "/stats")).b), took = (performance.now() - t0) / 1000; await Promise.all(all); const dry = (performance.now() - t0) / 1000 - took;
    const x = {rate, visits: n, open_p50: pct(lat.open, .5), open_p95: pct(lat.open, .95), food_p95: pct(lat.food || [], .95), checkin_p50: pct(lat.checkin || [], .5), db_busy: s.busy / took / 10, trips_s: s.trips / took, drain: dry, most, bad, top: s.by.slice(0, 8).map(b => ({q: b.q.slice(0, 220), n: b.n, ms: +f(b.ms), max: +f(b.max, 1)}))};
    report.steps.push(x); console.log(`${rate} opens/s: open p50 ${f(x.open_p50)} p95 ${f(x.open_p95)} ms, save food p95 ${f(x.food_p95)} ms, check-in p50 ${f(x.checkin_p50)}, database busy ${f(x.db_busy)}% (${f(x.trips_s)} trips/s), left over ${f(dry, 1)} s, errors ${JSON.stringify(bad)}`);
  }
  if (process.env.TOP) for (const t of report.steps.at(-1).top) console.log(`  ${t.ms} ms in ${t.n}, worst ${t.max}: ${t.q}`);
}
if (mode === "cron"){
  report.cron = [];
  for (const [name, at] of [["quiet, 3:07 PM", "T20:07:00Z"], ["7:00 AM", "T12:00:30Z"], ["6:00 PM", "T23:00:30Z"], ...(process.env.ONLY ? [["noon", "T17:00:30Z"], ["12:30 PM", "T17:30:30Z"], ["bedtime", "T02:30:30Z"]] : [])].filter(x => !process.env.ONLY || x[0].startsWith(process.env.ONLY))){
    const db = await up(AT.slice(0, 10) + at, 1);
    if (process.env.WARM) await ask(socks[0], "/__cron"); await ask(db, "/reset");
    const r = JSON.parse((await ask(socks[0], "/__cron")).b), s = JSON.parse((await ask(db, "/stats")).b);
    r.name = name; r.pushes = r.out["push.crowd.invalid"] || 0; r.top = s.by.slice(0, 8).map(b => ({q: b.q.slice(0, 220), n: b.n, ms: +f(b.ms), max: +f(b.max, 1)})); r.worst = Math.max(...s.by.map(b => b.max)); r.dberr = s.errors; report.cron.push(r);
    if (process.env.SENT) writeFileSync(process.env.SENT, JSON.parse((await ask(db, "/", {method: "POST", body: JSON.stringify([{q: "SELECT user_id || ' ' || kind || ' ' || day AS k FROM notif_log ORDER BY 1", a: []}, {q: "SELECT kind || ' ' || ok || ' ' || COALESCE(detail, '') || ' ' || COUNT(*) AS k FROM events GROUP BY kind, ok, detail ORDER BY 1", a: []}])})).b).flatMap(x => x.results.map(y => y.k)).join("\n"));
    console.log(`${name}: ${f(r.ms / 1000, 1)} s, ${r.trips} trips (${r.calls} calls), database ${f(r.sql)} ms (longest one question ${f(r.worst)} ms), server ${f(r.cpu / 1000, 1)} s, ${r.pushes} notifications ${r.err || ""} ${JSON.stringify(r.dberr)} ${JSON.stringify(r.out)}`);
    if (process.env.TOP === 'n') for (const t of s.by.slice().sort((a, b) => b.n - a.n).slice(0, 26)) console.log(`  ${t.n}x ${t.q.slice(0, 170)}`); else if (process.env.TOP) for (const t of r.top) console.log(`  ${t.ms} ms in ${t.n}, worst ${t.max}: ${t.q}`); if (r.log.length) console.log(r.log);
  }
}
if (process.env.SCANS) for (const t of JSON.parse((await ask(socks[0].replace('app0', 'db'), '/stats')).b).by.filter(b => b.scan)) console.log(`SCAN ${t.ms.toFixed(1)} ms in ${t.n}: ${t.scan.join(' | ')} :: ${t.q.slice(0, 230)}`);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(report, null, 1));
stop(); rmSync(join(base, "run-" + process.pid), {recursive: true, force: true}); process.exit(0);
