// Dec 21, 2026: a workout that is here from Strava and then arrives from Apple Health keeps the Strava row as it is and Apple Health's own
// numbers beside it (activities.wear), so the readiness score counts it once and never from Strava. Also the Day 1 reminder (cron), start to end.
// The real Worker over an in-memory SQLite database (like tests/comp_access.mjs), so no local server is needed. Run: node tests/ready_load_api.mjs
import fs from "node:fs"; import path from "node:path"; import {DatabaseSync} from "node:sqlite"; import {fileURLToPath} from "node:url"; import {generateKeyPairSync} from "node:crypto";
import worker from "../api/worker.js";
const HP = globalThis.HP, root = fileURLToPath(new URL("..", import.meta.url)), raw = new DatabaseSync(":memory:"), mig = path.join(root, "api/migrations");
let failed = 0; const ok = (c, m, d) => { console.log((c ? "ok   " : "FAIL ") + m + (c || d === undefined ? "" : " " + JSON.stringify(d))); if (!c) failed++; };
for (const f of fs.readdirSync(mig).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(mig, f), "utf8"));
const st = (sql, ps = []) => { const s = raw.prepare(sql), read = /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql) || /\bRETURNING\b/i.test(sql); return {bind: (...a) => st(sql, a.map(x => x === undefined ? null : typeof x === "boolean" ? +x : x)), first: async c => { const r = s.get(...ps); return !r ? null : c ? r[c] : r; }, all: async () => ({results: s.all(...ps), success: true}),
  run: async () => { if (read) return {results: s.all(...ps), success: true, meta: {changes: 0}}; const i = s.run(...ps); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }}; };
const DB = {prepare: q => st(q), exec: async q => raw.exec(q), batch: async l => { const o = []; raw.exec("BEGIN"); try { for (const s of l) o.push(await s.run()); raw.exec("COMMIT"); } catch(e){ raw.exec("ROLLBACK"); throw e; } return o; }};
const sql = q => raw.prepare(q).all(), pushes = [];
globalThis.fetch = async (u, o) => { if (/\/3\/device\//.test(String(u && u.url || u))){ pushes.push(JSON.parse(o.body).aps.alert); return new Response("{}", {status: 200}); } return new Response("{}", {status: 404}); };
const env = {DB, OWNER_EMAIL: "someone-else@mileset-test.dev", APP_URL: "https://app.milesetapp.com", APNS_HOST: "http://apns.test", APNS_KEY_ID: "TESTKEY123", APNS_TEAM_ID: "TEAM123456", APNS_KEY: generateKeyPairSync("ec", {namedCurve: "P-256"}).privateKey.export({type: "pkcs8", format: "pem"}).toString()};
const waits = [], ctx = {waitUntil: p => waits.push(Promise.resolve(p).catch(e => console.log("bg", e && e.stack || e)))}, drain = async () => { while (waits.length) await waits.shift(); };
const call = async (t, m, p, d) => { const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {method: m, headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com", ...(t ? {Authorization: "Bearer " + t} : {})}, body: d ? JSON.stringify(d) : undefined}), env, ctx); await drain(); return r.json(); };
try {
  const token = (await call(null, "POST", "/api/signup", {email: "rload@mileset-test.dev", password: "Ready-load-test-123!", name: "Ready", agree: true, adult: true})).token; ok(!!token, "signed up a throwaway local member");
  await call(token, "PUT", "/api/settings", {tz: "UTC"});
  const uid = sql("SELECT id FROM users LIMIT 1")[0].id, y = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  raw.exec(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, avg_hr, start_local, poly, created) VALUES ('s1', '${uid}', 'strava', '901', '${y}', 'run', 'Strava run', 5, 42, 188, '${y}T07:00', 'abc', '${y}')`);
  const W = (h, min, o = {}) => ({start: `${y}T${h}:00:00Z`, end: `${y}T${h}:${min}:00Z`, duration: min + " min", type: "Running", distance: "8047 m", hr: 141, ...o}), send = w => call(token, "POST", "/api/healthkit/sync", {tz: "UTC", workouts: [w]});
  const watch = {...W("07", 44), uuid: "11111111-1111-1111-1111-111111111111", source: "Apple Watch"}, r1 = await send(watch);
  ok(r1.ok && r1.workouts.already_here === 1 && r1.workouts.new === 0, "Apple Health's copy isn't stored as a second workout", r1);
  let rows = sql("SELECT source, minutes, avg_hr, poly, name, wear FROM activities"); const w = rows[0] && JSON.parse(rows[0].wear || "null");
  ok(rows.length === 1 && rows[0].source === "strava" && rows[0].minutes === 42 && rows[0].avg_hr === 188 && rows[0].poly === "abc", "the Strava row is unchanged", rows);
  ok(w && w.src === "apple" && w.minutes === 44 && w.avg_hr === 141, "Apple Health's own numbers are kept beside it", w);
  await send(watch); const me = await call(token, "GET", "/api/me"), acts = me.activities || [], own = HP.ownActs(acts);
  ok(acts.length === 1 && own.length === 1 && own[0].minutes === 44 && own[0].source === "apple", "the app counts it once, by the watch's numbers", {n: acts.length, own});
  await send({...W("12", 30), uuid: "22222222-2222-2222-2222-222222222222", source: "Strava"}); await send({...W("18", 35), uuid: "33333333-3333-3333-3333-333333333333", source: "Apple Watch"});
  rows = sql("SELECT wear FROM activities WHERE source = 'apple' ORDER BY start_local"); ok(rows.length === 2 && rows[0].wear === "x" && rows[1].wear === null, "a workout Strava wrote into Apple Health is marked, a watch's own isn't", rows);
  // the colored route and the training count together: the watch's route is stored, the Strava mark stays, and a Strava copy of a routed workout is still untouched
  const route = Array.from({length: 300}, (_, i) => [40.7 + i * 7.4e-5, -74, i * 6, i * 8.25, 10, 140]);
  await send({...W("20", 30), distance: "2470 m", uuid: "44444444-4444-4444-4444-444444444444", source: "Apple Watch", route}); await send({...W("22", 30), distance: "2470 m", uuid: "55555555-5555-5555-5555-555555555555", source: "Strava", route});
  rows = sql("SELECT poly, track, wear FROM activities WHERE source = 'apple' AND start_local > '" + y + "T19' ORDER BY start_local");
  ok(rows.length === 2 && rows.every(r => r.poly && r.track) && rows[0].wear === null && rows[1].wear === "x", "a watch route is stored and the Strava mark is kept beside it", rows.map(r => ({p: !!r.poly, t: !!r.track, w: r.wear})));
  raw.exec("DELETE FROM activities WHERE source = 'apple'"); raw.exec("UPDATE activities SET wear = NULL"); const r5 = await send({...watch, uuid: "66666666-6666-6666-6666-666666666666", route});
  rows = sql("SELECT source, poly, track, wear FROM activities"); ok(r5.workouts.already_here === 1 && rows.length === 1 && rows[0].poly === "abc" && rows[0].track === null && JSON.parse(rows[0].wear || "{}").minutes === 44, "a routed workout Strava already sent: the Strava row keeps its own route, the watch's numbers go beside it", {r5, rows});
  // the Day 1 reminder: a zone where it is midday now, a training time 30 minutes from now
  raw.exec("DELETE FROM activities; DELETE FROM notif_log");
  const off = 12 - new Date().getUTCHours(), tz = "Etc/GMT" + (off > 0 ? "-" + off : "+" + -off), loc = new Date(Date.now() + off * 36e5), hm = new Date(loc.getTime() + 30 * 6e4).toISOString().slice(11, 16), today = loc.toISOString().slice(0, 10), dw = (loc.getUTCDay() + 6) % 7;
  await call(token, "PUT", "/api/settings", {tz, run_time: hm, n_day1: true, n_morning: false, n_evening: false});
  await call(token, "PUT", "/api/profile", {profile: {name: "Ready", goal: "half", raceDate: HP.addDays(today, 95), weekly: 15, longest: 6, prDist: "none", days: [...new Set([dw, (dw + 2) % 7, (dw + 4) % 7])].sort(), longDay: (dw + 4) % 7, lifts: 0, liftExp: "Some", weight: 170, start: HP.mondayOf(today), startOn: today, built: today}});
  raw.exec(`INSERT INTO push_ios (token, user_id, env, created) VALUES ('${"ab".repeat(32)}', '${uid}', 'prod', '${today}')`);
  const tick = async () => { await worker.scheduled({}, env, ctx); await drain(); }, d1 = () => pushes.filter(p => /^Day 1 at /.test(p.title));
  await tick(); ok(d1().length === 1, "Day 1 reminder: one push, 30 minutes before", {pushes, hm, log: sql("SELECT kind, day FROM notif_log")});
  await tick(); ok(d1().length === 1, "Day 1 reminder: never twice");
  raw.exec("DELETE FROM notif_log"); pushes.length = 0; await call(token, "PUT", "/api/settings", {n_day1: false}); await tick(); ok(d1().length === 0, "switched off: no Day 1 reminder");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
