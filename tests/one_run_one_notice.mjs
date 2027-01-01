// One run, one post-run notification, even when the run arrives twice at the same moment (Dec 15, 2026).
// Matthew got two notifications a few seconds apart for one finished run: same numbers, different words ("Faster than
// plan" and "Faster than easy"). Cause: Garmin posts a workout more than once (the summary in `activities`, then again in
// `activityDetails` with the route and laps), and a Strava notice can land while the app runs its own Strava sync. Each
// post checked "have we seen this workout?" BEFORE storing it, so two posts at the same moment both answered "new", and
// each asked the coach for its own review (two AI calls, two wordings) and sent its own push.
// Runs its own local API with a stand-in AI, a fake Strava and a fake Apple push server (the iPhone app's path), on a
// throwaway local database. Checks that, for a run that arrives twice at once:
//   - Garmin `activities` + `activityDetails` posted together: one stored copy, one review, ONE push
//   - a Strava notice racing the app's own Strava sync: one stored copy, ONE push
//   - a Garmin run whose Strava copy (moving time 4+ minutes shorter than Garmin's elapsed time, a stop at a light)
//     arrives later is not stored a second time and makes no second push
//   - a different run later the same day still gets its own push
//   cd api && node ../tests/one_run_one_notice.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {generateKeyPairSync} from "node:crypto";
import {d1exec} from "./d1_local.mjs";

const PUSH_KEY = "one-notice-secret-0123456789";
const PORT = 8796, MOCK = 9916, API = "http://127.0.0.1:" + PORT, OWNER = "owner-onen@mileset-test.dev";
let failed = 0, aiCalls = 0, list = [], detail = {};
const pushes = [];
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// each AI review gets different words, like the real coach (the symptom: two wordings for one run)
const WORDS = ["Faster than plan", "Faster than easy", "Quick and steady", "Strong finish"];

const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", async () => {
  const u = req.url; res.setHeader("Content-Type", "application/json");
  if (u.startsWith("/v1/messages")){
    const h = WORDS[aiCalls++ % WORDS.length];
    await sleep(800);   // a real AI call takes a moment: long enough for the second post to arrive meanwhile
    res.end(JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: JSON.stringify({headline: h, numbers: "8.08 mi · 7:55/mi", meaning: "m", next: "n"})}]})); return;
  }
  if (u.startsWith("/3/device/")){ try { pushes.push({...JSON.parse(b).aps.alert, collapse: req.headers["apns-collapse-id"] || ""}); } catch(e){ pushes.push({}); } res.statusCode = 200; res.end("{}"); return; }
  if (u.startsWith("/api/v3/athlete/activities")){ await sleep(300); res.end(JSON.stringify(list)); return; }
  if (/^\/api\/v3\/activities\//.test(u)){ const id = u.split("/").pop().split("?")[0]; await sleep(300); res.end(JSON.stringify(detail[id] || {laps: []})); return; }
  res.statusCode = 404; res.end("{}");
}); }).listen(MOCK, "127.0.0.1");

const APNS_KEY = generateKeyPairSync("ec", {namedCurve: "P-256"}).privateKey.export({type: "pkcs8", format: "pem"}).toString();
const dir = mkdtempSync(join(tmpdir(), "onen-"));
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ if (i >= 4) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500 * i); } } };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "PAYWALL_ENABLED:off", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK, "--var", "ANTHROPIC_URL:http://127.0.0.1:" + MOCK + "/v1/messages", "--var", "ANTHROPIC_API_KEY:test-key",
  "--var", "GARMIN_PUSH_SECRET:" + PUSH_KEY, "--var", "OWNER_EMAIL:" + OWNER,
  "--var", "APNS_HOST:http://127.0.0.1:" + MOCK, "--var", "APNS_KEY_ID:TESTKEY123", "--var", "APNS_KEY:" + APNS_KEY], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
const iso = d => d.toISOString().slice(0, 10), addDays = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path, data) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const token = (await (await call(null, "POST", "/api/signup", {email: OWNER, password: "One-notice-test-123!", name: "One Notice", agree: true, adult: true})).json()).token;
  ok(!!token, "signed up a throwaway local member");
  const today = iso(new Date()), dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7, monday = addDays(today, -dow), far = Math.floor(Date.now() / 1000) + 86400;
  await call(token, "PUT", "/api/settings", {tz: "UTC"});
  const profile = {name: "One Notice", goal: "half", raceDate: addDays(monday, 11 * 7 + 6), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, easyPace: null, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [1, 2, 3, 5, 6], longDay: 6};
  ok((await call(token, "PUT", "/api/profile", {profile})).ok, "plan saved");
  const uid = sql("SELECT id FROM users WHERE email = '" + OWNER + "'")[0].id;
  sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${uid}', '4242', 't', 'r', ${far});
       INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid}', 'g-1', 't', 'r', ${far}, '${today}');
       INSERT INTO push_ios (token, user_id, env, created) VALUES ('${"ab".repeat(32)}', '${uid}', 'prod', '${today}')`);
  ok((await (await call(token, "PUT", "/api/settings", {ai: true})).json()).ai.on === true, "the member said yes to the AI coach");
  const n = q => sql(q)[0].n;
  const settle = async () => { let last = -1; for (let i = 0; i < 20; i++){ await sleep(1000); const now = pushes.length + aiCalls * 100; if (now === last && i > 3) break; last = now; } };
  // Jan 1, 2027: a member gets at most two workout notes a day; this test sends many in one day, so it starts that count again
  const newNotes = () => sql("DELETE FROM notif_log WHERE user_id = '" + uid + "' AND kind IN ('note1', 'note2')");
  const garmin = data => fetch(API + "/api/garmin/push?k=" + PUSH_KEY, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(data)});

  // 1. Garmin sends the run's summary and its details (route, laps) at the same moment
  const start = Math.floor(Date.now() / 1000) - 3 * 3600, sum = {userId: "g-1", summaryId: "ga1", activityType: "RUNNING", activityName: "Morning Run",
    startTimeInSeconds: start, startTimeOffsetInSeconds: 0, durationInSeconds: 3840, distanceInMeters: 13003, averageHeartRateInBeatsPerMinute: 165};
  const burst = await Promise.all([0, 1, 2, 3, 4, 5].map(i => i % 2 ? garmin({activityDetails: [{userId: "g-1", summaryId: "ga1-detail", summary: {...sum}, samples: []}]}) : garmin({activities: [sum]}))), [r1, r2] = burst;
  ok(r1.status === 200 && r2.status === 200, "both Garmin posts accepted");
  await settle();
  ok(n("SELECT COUNT(*) AS n FROM activities WHERE user_id = '" + uid + "'") === 1, "Garmin twice at once: the run is stored once");
  ok(aiCalls === 1, "Garmin twice at once: the coach reviewed it once (AI calls: " + aiCalls + ")");
  ok(pushes.length === 1, "Garmin twice at once: ONE notification (" + pushes.length + ": " + pushes.map(p => p.title).join(" | ") + ")");
  ok(pushes.length && /^run-/.test(pushes[0].collapse), "the iPhone push carries a collapse id, so a repeat would replace it, not stack (" + (pushes[0] || {}).collapse + ")");
  // Dec 15 (Matthew: "give each run's post-run push an ID so a repeat replaces the first one"): the id is the run's start
  // minute, not one copy's row id, so a copy of the same run from another app carries the same id
  ok(pushes.length && pushes[0].collapse === "run-" + new Date(start * 1000).toISOString().slice(0, 16), "the collapse id is the run's start minute (" + (pushes[0] || {}).collapse + ")");

  // 2. the same run on Strava (moving time 4 minutes under Garmin's 64 min elapsed: a stop at a light) arrives later
  const local1 = new Date(start * 1000).toISOString().slice(0, 19);
  list = [{id: 9001, athlete: {id: 4242}, start_date_local: local1 + "Z", sport_type: "Run", name: "Morning Run", distance: 13003, moving_time: 3600, elapsed_time: 3840, average_heartrate: 165}];
  detail["9001"] = {...list[0], laps: []};
  const p0 = pushes.length, a0 = aiCalls;
  await call(token, "POST", "/api/strava/sync");
  await settle();
  ok(n("SELECT COUNT(*) AS n FROM activities WHERE user_id = '" + uid + "'") === 1, "Strava copy with a shorter moving time: not stored a second time");
  ok(pushes.length === p0 && aiCalls === a0, "Strava copy with a shorter moving time: no second notification (" + (pushes.length - p0) + ")");

  // 3. a Strava-only run (a second run, no watch on Garmin): the Strava notice and the app's own sync land together
  const start3 = start + 2 * 3600, local3 = new Date(start3 * 1000).toISOString().slice(0, 19);
  list = [{id: 9002, athlete: {id: 4242}, start_date_local: local3 + "Z", sport_type: "Run", name: "Lunch Run", distance: 8047, moving_time: 2700, elapsed_time: 2760, average_heartrate: 150}];
  detail["9002"] = {...list[0], laps: []};
  sql("UPDATE strava_links SET last_sync = NULL, last_hook = NULL WHERE user_id = '" + uid + "'");
  const p1 = pushes.length;
  await Promise.all([call(token, "POST", "/api/strava/sync"),
    fetch(API + "/api/strava/webhook", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({object_type: "activity", aspect_type: "create", object_id: 9002, owner_id: 4242})})]);
  await settle();
  ok(n("SELECT COUNT(*) AS n FROM activities WHERE user_id = '" + uid + "' AND ext_id = '9002'") === 1, "Strava notice + app sync at once: the run is stored once");
  ok(pushes.length === p1 + 1, "Strava notice + app sync at once: ONE notification (" + (pushes.length - p1) + ")");

  // 4. Apple Health first: the iPhone app sends the run (Garmin Connect wrote it to Apple Health) before Garmin's own post
  //    reaches us. The Apple copy is announced; Garmin's copy then replaces it, silently.
  const start5 = start - 26 * 3600, d5 = new Date(start5 * 1000), local5 = d5.toISOString().slice(0, 19);
  newNotes(); const p3 = pushes.length;
  const hk = await call(token, "POST", "/api/healthkit/sync", {tz: "UTC", workouts: [{start: local5, end: new Date((start5 + 2400) * 1000).toISOString().slice(0, 19), duration: 40, type: "Running", distance: 5.0, hr: 150, max_hr: 171}]});
  ok(hk.status === 200, "the iPhone app's Apple Health upload accepted (" + hk.status + " " + (hk.status === 200 ? "" : (await hk.text()).slice(0, 300)) + ")");
  await settle();
  ok(pushes.length === p3 + 1 && n("SELECT COUNT(*) AS n FROM activities WHERE user_id = '" + uid + "' AND source = 'apple'") === 1, "Apple Health first: stored and announced once (" + (pushes.length - p3) + ")");
  // the Apple copy's review is still being written when Garmin arrives (the race the claim is for): only the run's mark can
  // keep the Garmin copy quiet now
  sql("DELETE FROM reviews WHERE user_id = '" + uid + "' AND activity_id IN (SELECT id FROM activities WHERE source = 'apple')");
  await garmin({activities: [{...sum, summaryId: "ga5", startTimeInSeconds: start5, durationInSeconds: 2400, distanceInMeters: 8047, averageHeartRateInBeatsPerMinute: 150}]});
  await settle();
  ok(n("SELECT COUNT(*) AS n FROM activities WHERE user_id = '" + uid + "' AND date = '" + local5.slice(0, 10) + "' AND type = 'run'") === 1, "Apple Health first, Garmin second: one copy kept (Garmin's)");
  ok(n("SELECT COUNT(*) AS n FROM activities WHERE user_id = '" + uid + "' AND ext_id = 'ga5'") === 1, "Apple Health first, Garmin second: the kept copy is Garmin's");
  ok(pushes.length === p3 + 1, "Apple Health first, Garmin second: no second notification (" + (pushes.length - p3) + ")");

  // 4b. Dec 29 (Matthew): each sport's one main number is on the notification itself, from what Garmin really sends
  ok(/ · 8\.1 mi @7:55\/mi$/.test(pushes[0].title), "run: distance and pace (" + pushes[0].title + ")");
  ok(/ · 5 mi @9:00\/mi$/.test(pushes[1].title), "Strava run: distance and pace (" + pushes[1].title + ")");
  const day4 = addDays(today, -1), at = h => Math.floor(Date.parse(day4 + "T00:00:00Z") / 1000) + h * 3600;
  ok((await call(token, "PUT", "/api/lifts", {date: day4, sets: [{ex: "Squat", weight: 185, reps: 5, sets: 5}, {ex: "Row", weight: 100, reps: 10, sets: 4}]})).ok, "weights logged");
  for (const [name, act, want] of [
    ["ride", {activityType: "CYCLING", activityName: "Ride", startTimeInSeconds: at(3), durationInSeconds: 4550, distanceInMeters: 35406}, / · 22 mi @17\.4 mph$/],
    ["pool swim, rest left out", {activityType: "LAP_SWIMMING", activityName: "Pool Swim", startTimeInSeconds: at(5), durationInSeconds: 2040, distanceInMeters: 1371.6, numberOfActiveLengths: 60, averageSpeedInMetersPerSecond: 1371.6 / 1680}, / · 1,500 yd @1:52\/100 yd$/],
    ["strength, weights logged", {activityType: "STRENGTH_TRAINING", activityName: "Strength", startTimeInSeconds: at(7), durationInSeconds: 3720, distanceInMeters: 0}, / · 8,625 lb$/],
    ["HYROX", {activityType: "HIIT", activityName: "HYROX", startTimeInSeconds: at(9), durationInSeconds: 4360, distanceInMeters: 0}, /^HYROX · 1:12:40$/],
    ["walk", {activityType: "WALKING", activityName: "Walking", startTimeInSeconds: at(11), durationInSeconds: 2280, distanceInMeters: 3380}, / · 2\.1 mi · 38 min$/]]){
    newNotes(); const b4 = pushes.length;
    await garmin({activities: [{userId: "g-1", summaryId: "sp" + b4, startTimeOffsetInSeconds: 0, averageHeartRateInBeatsPerMinute: 130, ...act}]});
    await settle();
    ok(pushes.length === b4 + 1 && want.test(pushes[b4].title), name + ": " + pushes.slice(b4).map(p => p.title + " | " + p.body).join(" // "));
  }

  // 5. a genuinely different Garmin run later still gets its own notification
  newNotes(); const p2 = pushes.length, start4 = start + 2.5 * 3600;
  await garmin({activities: [{...sum, summaryId: "ga4", startTimeInSeconds: start4, durationInSeconds: 1200, distanceInMeters: 3200}]});
  await settle();
  ok(pushes.length === p2 + 1, "a different run still gets its own notification (" + (pushes.length - p2) + ")");
} catch(e){ console.log("::error::test crashed: " + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
