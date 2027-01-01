// Colored route maps, server half (Dec 21, 2026). Its own local API, a fake Strava and a throwaway database; no live data.
// Garmin's point-by-point samples are stored with the workout; Strava's streams are read on opening and never stored; only the
// owner can read either; anything without a track answers {track: null}.
//   cd api && node ../tests/track_api.mjs
import http from "node:http";
import {spawn} from "node:child_process";
import {mkdtempSync, rmSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {freshDb} from "./d1_template.mjs";
import {d1exec} from "./d1_local.mjs";
const PORT = 8871, MOCK = 9971, API = "http://127.0.0.1:" + PORT, KEY = "track-test-push-secret-0123456789abcdef";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; }, sleep = ms => new Promise(r => setTimeout(r, ms));
const N = 1200, at = i => [38.9 + i * 2e-5, -77 + 1e-4 * Math.sin(i / 50)], asked = [];
const streams = {latlng: {data: Array.from({length: N}, (_, i) => at(i))}, time: {data: Array.from({length: N}, (_, i) => i * 2 + (i > 600 ? 300 : 0))}, distance: {data: Array.from({length: N}, (_, i) => i * 12)},
  moving: {data: Array.from({length: N}, (_, i) => i !== 601)}, heartrate: {data: Array.from({length: N}, () => 140)}, altitude: {data: Array.from({length: N}, (_, i) => i / 20)}, watts: {data: Array.from({length: N}, () => 210)}};
const mock = http.createServer((q, r) => { asked.push(q.url + " " + (q.headers.authorization || "")); r.setHeader("Content-Type", "application/json");
  if (/\/activities\/(77|78)\/streams/.test(q.url)) return r.end(JSON.stringify(streams)); if (q.url.startsWith("/api/v3/activities/77")) return r.end('{"device_watts":true}'); if (q.url.startsWith("/api/v3/activities/78")) return r.end('{"device_watts":false}');
  r.statusCode = /\/79\//.test(q.url) ? 429 : 404; r.end("{}"); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "trk-")); freshDb(dir);
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ if (i >= 5) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); } } };
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "PAYWALL_ENABLED:off", "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK, "--var", "GARMIN_PUSH_SECRET:" + KEY], {stdio: "ignore", detached: true});
const call = async (tok, m, p, d) => { const r = await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: d ? JSON.stringify(d) : undefined}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const join1 = async n => (await call(null, "POST", "/api/signup", {email: n + "-" + Date.now() + "@example.com", password: "Track-test-123!", name: n, agree: true, adult: true})).j.token, A = await join1("Owner"), B = await join1("Other"); ok(A && B, "two throwaway members");
  const uid = sql("SELECT id FROM users WHERE name = 'Owner'")[0].id, far = Math.floor(Date.now() / 1000) + 86400, today = new Date().toISOString().slice(0, 10);
  const sid = n => String(n).padStart(20, "0"), act = (n, src, ext, type) => `INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('${sid(n)}', '${uid}', '${src}', '${ext}', '${today}', '${type}', 'x${n}', 9, 40, '${today}');`;
  sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${uid}', '1', 'tok-owner', 'r', ${far}); INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid}', 'g-t', 't', 'r', ${far}, '${today}');` + act(1, "strava", "77", "bike") + act(2, "strava", "78", "bike") + act(3, "strava", "79", "run") + act(4, "whoop", "w1", "run"));
  // Garmin: samples in, a small track out
  const t0 = Math.floor(Date.now() / 1000) - 9000, S = Array.from({length: 1500}, (_, i) => ({startTimeInSeconds: t0 + i * 2, timerDurationInSeconds: i * 2, totalDistanceInMeters: i * 6, latitudeInDegree: at(i)[0], longitudeInDegree: at(i)[1], heartRate: 145, elevationInMeters: 10 + i / 30}));
  const sum = {userId: "g-t", summaryId: "ga1", activityType: "RUNNING", activityName: "Run", startTimeInSeconds: t0, startTimeOffsetInSeconds: 0, durationInSeconds: 3000, distanceInMeters: 9000, averageHeartRateInBeatsPerMinute: 145};
  const push = b => fetch(API + "/api/garmin/push?k=" + KEY, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(b)});
  await push({activities: [sum]}); await push({activityDetails: [{userId: "g-t", summaryId: "ga1-detail", summary: sum, samples: S, laps: [{startTimeInSeconds: t0}, {startTimeInSeconds: t0 + 600}]}]});
  let g; for (let i = 0; i < 15 && !(g && g.track); i++){ await sleep(700); g = sql("SELECT id, poly, laps, track FROM activities WHERE source = 'garmin'")[0]; }
  ok(g && g.track && g.poly && g.laps, "a Garmin run keeps its route, laps and now its track");
  const k = JSON.parse(g.track); ok(k.t.length <= 500 && k.h && k.e && !k.w && g.track.length < 20000, "the stored track is thinned (" + k.t.length + " points, " + g.track.length + " bytes)");
  const me = (await call(A, "GET", "/api/me")).j.activities; ok(me.find(a => a.id === g.id).trk === 1 && !JSON.stringify(me).includes('"track"') && !me.find(a => a.id === sid(4)).trk, "the app is told which workouts have one, not handed the points");
  let r = await call(A, "GET", "/api/activity/" + g.id + "/track"); ok(r.s === 200 && r.j.track.p === k.p, "its owner reads it");
  for (const i of [g.id, sid(1)]){ asked.length = 0; r = await call(B, "GET", "/api/activity/" + i + "/track"); ok(r.s === 404 && !asked.length, "another member gets 404, and Strava isn't asked"); }
  ok((await call(null, "GET", "/api/activity/" + g.id + "/track")).s === 401, "signed out: 401");
  // Strava: read, never stored
  r = await call(A, "GET", "/api/activity/" + sid(1) + "/track"); ok(r.j.track && r.j.track.w && r.j.track.h && asked.every(x => x.endsWith("Bearer tok-owner")), "a Strava ride is read with the member's own link, power from a real meter");
  ok(r.j.track.t[r.j.track.t.length - 1] < 2410, "standing still is taken out (" + r.j.track.t[r.j.track.t.length - 1] + " s)");
  r = await call(A, "GET", "/api/activity/" + sid(2) + "/track"); ok(r.j.track && !r.j.track.w, "Strava's estimated power isn't used");
  r = await call(A, "GET", "/api/activity/" + sid(3) + "/track"); ok(r.s === 200 && r.j.track === null, "Strava busy: no track, no error");
  r = await call(A, "GET", "/api/activity/" + sid(4) + "/track"); ok(r.s === 200 && r.j.track === null, "WHOOP: no track");
  ok(sql("SELECT COUNT(*) AS n FROM activities WHERE source <> 'garmin' AND track IS NOT NULL")[0].n === 0, "nothing from Strava was stored");
  // Apple Health and runs tracked in Mileset (Dec 21): the app sends points, the server checks them and keeps a small track
  const pts = (n, x) => Array.from({length: n}, (_, i) => [at(i * 3)[0], at(i * 3)[1], i * 4, i * 11, 20 + i / 20, 140 + i % 9, ...(x || [])]), iso = ms => new Date(ms).toISOString().slice(0, 19) + "Z", h0 = Date.now() - 30 * 3600e3;
  const hkw = (n, off, x) => ({uuid: "aaaaaaaa-bbbb-4ccc-8ddd-00000000000" + n, type: "Running", start: iso(h0 + off), end: iso(h0 + off + 1600e3), duration: "27 min", distance: "4400 m", hr: 144, ...x}), hs = w => call(A, "POST", "/api/healthkit/sync", {tz: "UTC", workouts: w});
  await hs([hkw(1, 0, {}), hkw(2, 4e6, {route: pts(400)}), hkw(3, 8e6, {route: [["x", null], 5, {}, [999, 999, 1, 1]]})]);
  const ap = () => sql("SELECT ext_id, poly, track, mi FROM activities WHERE source = 'apple' ORDER BY ext_id"); let q = ap();
  ok(q.length === 3 && !q[0].track && q[1].poly && JSON.parse(q[1].track).h && JSON.parse(q[1].track).e && !q[2].track && !q[2].poly, "Apple Health: a workout with a route keeps it with heart rate and height, one without is saved plain, a junk route is dropped");
  const r2 = await hs([hkw(1, 0, {route: pts(300)}), hkw(2, 4e6, {route: pts(30)})]); const q2 = ap();
  ok(r2.s === 200 && r2.j.workouts.new === 0 && q2.length === 3 && q2[0].track && q2[0].poly && q2[1].track === q[1].track, "a workout already here gets its route once, and one that has it isn't changed or doubled");
  { const D0 = () => sql("SELECT mi FROM activities WHERE ext_id LIKE '%000005'"), w = d => hkw(5, 12e6, d ? {distance: d} : {distance: null}); await hs([w(null)]); const was = D0(); await hs([w("5000 m")]); const filled = D0(); await hs([w("9000 m")]);
    ok(was.length === 1 && !(was[0].mi > 0) && filled.length === 1 && filled[0].mi > 3 && filled[0].mi < 3.2 && D0()[0].mi === filled[0].mi, "Apple Health: a distance that arrives later fills an empty one, and one that's there isn't changed", [was, filled, D0()]); sql("DELETE FROM activities WHERE ext_id LIKE '%000005'"); }
  const gBefore = sql("SELECT poly, track FROM activities WHERE source = 'garmin'")[0], off = (t0 * 1000) - h0;
  const r3 = await hs([hkw(4, off, {end: iso(t0 * 1000 + 3000e3), duration: "50 min", distance: "9000 m", route: pts(400)})]), gAfter = sql("SELECT poly, track FROM activities WHERE source = 'garmin'")[0];
  ok(r3.j.workouts.already_here === 1 && ap().length === 3 && JSON.stringify(gBefore) === JSON.stringify(gAfter), "the same run from Garmin: Garmin's copy and route stay as they were");
  const aid = sql("SELECT id FROM activities WHERE source = 'apple' AND track IS NOT NULL")[0].id; ok((await call(A, "GET", "/api/activity/" + aid + "/track")).j.track.v === 1 && (await call(B, "GET", "/api/activity/" + aid + "/track")).s === 404, "its owner reads an Apple route, another member can't");
  const man = {type: "run", name: "Easy run", mi: 2.7, minutes: 27, date: today, venue: "outside", cid: "abc12345", route: pts(400).map(x => x.slice(0, 5))}, m1 = (await call(A, "POST", "/api/activity", man)).j.activity, m2 = (await call(A, "POST", "/api/activity", man)).j.activity;
  ok(m1.poly && m1.trk === 1 && !m1.track && m2.id === m1.id && m2.poly === m1.poly && m2.trk === 1, "a run tracked in Mileset comes back with its route, and sending it twice is still one run");
  const mt = (await call(A, "GET", "/api/activity/" + m1.id + "/track")).j.track; ok(mt.e && !mt.h && Math.abs(mt.d[mt.d.length - 1] - 2.7 * 1609.344) < 20, "its distance matches the run's own");
  for (const [w, x] of [["treadmill", {venue: "treadmill"}], ["no route", {route: undefined}], ["too many points", {route: pts(1300)}], ["not a list", {route: "abc"}]]){ const z = await call(A, "POST", "/api/activity", {...man, cid: undefined, ...x}); ok(z.s === 200 && !z.j.activity.poly && !z.j.activity.trk, w + ": saved without a map"); }
  const reads = (readFileSync(new URL("../api/worker.js", import.meta.url), "utf8").match(/SELECT[^"`]*FROM activities/g) || []).filter(q => /\btrack\b|\*/.test(q.replace(/COUNT\(\*\)/g, "")));
  ok(reads.length === 2, "only the member's own screen reads a track, never the coach's queries (" + reads.length + ")");
} catch(e){ console.log("::error::" + e.message); failed++; } finally { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
