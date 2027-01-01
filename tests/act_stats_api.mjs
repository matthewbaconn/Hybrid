// Full workout details, server half (Dec 22, 2026). Its own local API, a fake Strava and a throwaway database; no live data.
// Garmin's and Apple Health's extra numbers are stored with the workout; Strava's are read on opening and never stored; only the owner
// can read any of them; the coach's queries never see them.
//   cd api && node ../tests/act_stats_api.mjs
import http from "node:http";
import {spawn} from "node:child_process";
import {mkdtempSync, rmSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {freshDb} from "./d1_template.mjs";
import {d1exec} from "./d1_local.mjs";
const PORT = 8873, MOCK = 9973, API = "http://127.0.0.1:" + PORT, KEY = "stats-test-push-secret-0123456789abcdef";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; }, sleep = ms => new Promise(r => setTimeout(r, ms));
const N = 400, streams = {time: {data: Array.from({length: N}, (_, i) => i * 5)}, distance: {data: Array.from({length: N}, (_, i) => i * 40)}, heartrate: {data: Array.from({length: N}, () => 141)}};
const mock = http.createServer((q, r) => { r.setHeader("Content-Type", "application/json"); if (q.url.includes("/77/streams")) return r.end(JSON.stringify(streams));
  if (q.url.endsWith("/activities/77")) return r.end(JSON.stringify({type: "Ride", device_name: "Edge", average_cadence: 85, max_speed: 14, suffer_score: 60, elapsed_time: 2100, moving_time: 1995, average_watts: 200, device_watts: false, laps: [{distance: 8000, moving_time: 1000, average_heartrate: 140}, {distance: 8000, moving_time: 995, average_heartrate: 142}]})); r.statusCode = 429; r.end("{}"); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "ast-")); freshDb(dir);
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ if (i >= 5) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); } } };
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "PAYWALL_ENABLED:off", "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK, "--var", "GARMIN_PUSH_SECRET:" + KEY], {stdio: "ignore", detached: true});
const call = async (tok, m, p, d) => { const r = await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: d ? JSON.stringify(d) : undefined}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const join1 = async n => (await call(null, "POST", "/api/signup", {email: n + "-" + Date.now() + "@example.com", password: "Stats-test-123!", name: n, agree: true, adult: true})).j.token, A = await join1("Owner"), B = await join1("Other"); ok(A && B, "two throwaway members");
  const uid = sql("SELECT id FROM users WHERE name = 'Owner'")[0].id, far = Math.floor(Date.now() / 1000) + 86400, today = new Date().toISOString().slice(0, 10), sid = n => String(n).padStart(20, "0");
  const act = (n, ext) => `INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('${sid(n)}', '${uid}', 'strava', '${ext}', '${today}', 'bike', 'x${n}', 10, 33, '${today}');`;
  sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${uid}', '1', 'tok-owner', 'r', ${far}); INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid}', 'g-s', 't', 'r', ${far}, '${today}');` + act(1, "77") + act(2, "79"));
  // Garmin strength: no route, still a heart rate line. The summary and the samples come in separate posts and add up.
  const t0 = Math.floor(Date.now() / 1000) - 9000, S = Array.from({length: 600}, (_, i) => ({startTimeInSeconds: t0 + i * 5, timerDurationInSeconds: i * 5, clockDurationInSeconds: i * 5, heartRate: 120, airTemperatureCelcius: 21}));
  const sum = {userId: "g-s", summaryId: "gs1", activityType: "STRENGTH_TRAINING", activityName: "Strength", deviceName: "fenix 8", startTimeInSeconds: t0, startTimeOffsetInSeconds: 0, durationInSeconds: 3000, averageHeartRateInBeatsPerMinute: 120, steps: 800};
  const push = b => fetch(API + "/api/garmin/push?k=" + KEY, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(b)}), row = () => sql("SELECT id, stats FROM activities WHERE source = 'garmin'")[0];
  await push({activities: [sum]}); await push({activityDetails: [{userId: "g-s", summaryId: "gs1-detail", summary: sum, samples: S}]});
  let g, k = {}; for (let i = 0; i < 15 && !k.h; i++){ await sleep(700); g = row(); k = g && g.stats ? JSON.parse(g.stats) : {}; }
  ok(k.dev === "fenix 8" && k.steps === 800 && k.h && k.h.every(x => x === 120) && k.tmp === 21 && !k.w, "a Garmin strength session keeps its device, steps and heart rate line (" + (g && g.stats.length) + " bytes)");
  await push({activities: [{...sum, steps: 810}]}); for (let i = 0; i < 10 && JSON.parse(row().stats).steps !== 810; i++) await sleep(500); const k2 = JSON.parse(row().stats); ok(k2.steps === 810 && k2.h && k2.h.length === k.h.length, "a corrected summary updates its own numbers and keeps the rest");
  await push({activities: [{...sum, summaryId: "gs2", startTimeInSeconds: t0 - 90000, deviceName: undefined, steps: undefined}]}); let q; for (let i = 0; i < 10 && !q; i++){ await sleep(500); q = sql("SELECT stats FROM activities WHERE ext_id LIKE 'gs2%'")[0]; } ok(q && q.stats === null, "a workout with nothing extra stays as it was");
  // Apple Health
  const iso = ms => new Date(ms).toISOString().slice(0, 19) + "Z", h0 = Date.now() - 50 * 3600e3, w = {uuid: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001", type: "Swimming", start: iso(h0), end: iso(h0 + 1800e3), duration: "30 min", distance: "1500 m", hr: 130}, hs = x => call(A, "POST", "/api/healthkit/sync", {tz: "UTC", workouts: [x]}), ap = () => sql("SELECT stats, elev_ft FROM activities WHERE source = 'apple'");
  await hs(w); ok(ap().length === 1 && ap()[0].stats === null, "an Apple workout from the app's older version is saved as before");
  await hs({...w, pool: 25, up: 12, dev: "Apple Watch", hs: 10, hrs: Array(180).fill(131)}); let a = ap(); ok(a.length === 1 && JSON.parse(a[0].stats).pool === 25 && JSON.parse(a[0].stats).h.length === 180 && a[0].elev_ft === 39, "a newer version fills in pool length, climb and heart rate once");
  await hs({...w, pool: 50}); ok(JSON.parse(ap()[0].stats).pool === 25, "and never again"); await hs({...w, uuid: "aaaaaaaa-bbbb-4ccc-8ddd-000000000002", start: iso(h0 - 9e6), end: iso(h0 - 72e5), pool: "x", up: -5, hrs: "junk", hs: 1}); a = ap(); ok(a.length === 2 && a.some(x => x.stats === null), "junk is left out and the workout is kept");
  // the app is told, only the owner reads, Strava is never stored
  const me = (await call(A, "GET", "/api/me")).j.activities; ok(me.find(x => x.id === g.id).st === 1 && !me.find(x => x.id === sid(1)).st && !JSON.stringify(me).includes('"stats"'), "the app is told which workouts have more, not handed it");
  let r = await call(A, "GET", "/api/activity/" + g.id + "/track"); ok(r.s === 200 && r.j.track === null && r.j.stats.h && r.j.laps === null, "its owner reads it, route or no route");
  for (const i of [g.id, sid(1)]) ok((await call(B, "GET", "/api/activity/" + i + "/track")).s === 404, "another member gets 404");
  r = await call(A, "GET", "/api/activity/" + sid(1) + "/track"); ok(r.j.track === null && r.j.stats.cad === 85 && r.j.stats.re === 60 && !r.j.stats.w && r.j.stats.h && r.j.laps.length === 2, "a Strava indoor ride has cadence, effort, heart rate and laps, and no estimated power");
  r = await call(A, "GET", "/api/activity/" + sid(2) + "/track"); ok(r.s === 200 && !r.j.track && !r.j.stats && !r.j.laps, "Strava busy: nothing, no error"); ok(sql("SELECT COUNT(*) AS n FROM activities WHERE source = 'strava' AND (stats IS NOT NULL OR track IS NOT NULL OR laps IS NOT NULL)")[0].n === 0, "nothing from Strava was stored");
  // a pool swim (Dec 29): 80 lengths of 25 yd, 32:02 of swimming inside 58:00, the way Garmin sends one (no pool, laps without a distance)
  sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${uid}', '${JSON.stringify({name: "T", goal: "half", start: new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10), raceDate: new Date(Date.now() + 70 * 864e5).toISOString().slice(0, 10), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6})}', '${today}')`);
  const sw = {userId: "g-s", summaryId: "gsw", activityType: "LAP_SWIMMING", activityName: "Pool Swim", startTimeInSeconds: t0 - 20000, startTimeOffsetInSeconds: 0, durationInSeconds: 3480, distanceInMeters: 1828.8, averageSpeedInMetersPerSecond: 0.95151, numberOfActiveLengths: 80, averageHeartRateInBeatsPerMinute: 111};
  await push({activities: [sw]}); await push({activityDetails: [{userId: "g-s", summaryId: "gsw-detail", summary: sw, laps: [0, 900, 1800].map(x => ({startTimeInSeconds: sw.startTimeInSeconds + x})), samples: Array.from({length: 696}, (_, i) => ({startTimeInSeconds: sw.startTimeInSeconds + i * 5, timerDurationInSeconds: i * 5, clockDurationInSeconds: i * 5, movingDurationInSeconds: 0, heartRate: 111}))}]});
  let m2, s2; for (let i = 0; i < 20 && !(s2 && m2.reviews[s2.id]); i++){ await sleep(700); m2 = (await call(A, "GET", "/api/me")).j; s2 = m2.activities.find(x => x.type === "swim" && x.source === "garmin"); }
  ok(s2 && s2.mi === 1.13636 && s2.minutes === 58 && s2.swim_sec === 1922 && !("swim_x" in s2), "a pool swim reaches the app with its exact distance and the time spent swimming " + JSON.stringify(s2 && [s2.mi, s2.minutes, s2.swim_sec]));
  const note = JSON.parse((sql(`SELECT data FROM reviews WHERE activity_id = '${s2.id}'`)[0] || {data: "{}"}).data).numbers; ok(note === "2,000 yd · 32:02 · 1:36/100 yd · avg HR 111" && m2.reviews[s2.id].numbers === note, "its coach note says yards, swimming time and pace per 100 (" + note + ")");
  ok(sql("SELECT mi, minutes FROM activities WHERE ext_id = 'gsw'")[0].mi === 1.14, "the saved workout keeps its miles and minutes"); r = await call(A, "GET", "/api/activity/" + s2.id + "/track"); ok(r.j.stats.pool === 22.86 && r.j.stats.len === 80, "opening it gives the 25 yd pool");
  const reads = (readFileSync(new URL("../api/worker.js", import.meta.url), "utf8").match(/SELECT[^"`]*FROM activities/g) || []).filter(x => /\bstats\b/.test(x)); const own = reads.filter(x => !/json_extract/.test(x));
  ok(own.length === 2, "only the member's own screens read these numbers (Progress heart zones, the workout page; /api/me only says they exist), never the coach (" + own.length + ")");
} catch(e){ console.log("::error::" + e.message); failed++; } finally { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
