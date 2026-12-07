// Apple Watch workouts through the Apple Health Shortcut (Dec 7, 2026, Matthew approved "Apple Watch workouts come in").
// Part 1 checks api/apple.mjs on its own (types, units, times, stable ids, limits). Part 2 runs its own local API against a
// stand-in AI and a throwaway local database, with made-up members only, so it never touches live data or spends anything:
//   - /api/import takes workouts= as text lines or a JSON list, with the member's own import key; anyone else's key or a
//     login token is refused, and one member's key never writes into another member's workouts
//   - strict: at most 50 a post, only the last 14 days, sane ranges, Strava-written ones left out, a bad field is a 400
//   - Garmin's copy of the same workout wins; a Strava-only copy is replaced and only what the member typed moves over
//     (never a Strava field, and its review goes); a workout the member logged by hand stays and the Apple copy is left out
//   - sending the same workouts again adds nothing; an Apple workout checks off the planned session that day
//   - AI: Apple workouts follow the member's AI choice like Garmin data (they reach the coach when it is on, nothing is sent
//     when it is off), and Strava's names never reach it
//   cd api && node ../tests/apple_workouts.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import "../plan.js";
import {mapType, seconds, meters, when, parseWorkouts, MAX_WORKOUTS} from "../api/apple.mjs";
import {NO_AI, RANK} from "../api/devices.mjs";
const HP = globalThis.HP;

let failed = 0;
const ok = (cond, msg, extra) => { console.log((cond ? "ok " : "::error::") + msg + (cond || extra === undefined ? "" : " " + JSON.stringify(extra))); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NOW = Date.now(), today = new Date(NOW).toISOString().slice(0, 10), d = k => HP.addDays(today, -k);

/* ---------- part 1: the pure checks ---------- */
const T = (raw, type, sport) => { const m = mapType(raw); ok(m && m.type === type && (!sport || m.sport === sport), "type: " + raw + " -> " + type + (sport ? " (" + sport + ")" : ""), m); };
T("Running", "run"); T("Outdoor Run", "run"); T("HKWorkoutActivityTypeRunning", "run"); T("Indoor Run", "run");
T("Cycling", "bike"); T("Indoor Cycle", "bike"); T("Swimming", "swim"); T("Open Water Swim", "swim"); T("Pool Swim", "swim");
T("Traditional Strength Training", "lift"); T("Functional Strength Training", "lift"); T("Core Training", "lift");
T("Walking", "other", "Walking"); T("Hiking", "other", "Hiking"); T("High Intensity Interval Training", "other", "HIIT"); T("Cross Training", "other", "HIIT");
T("Soccer", "other", "Soccer"); T("Pickleball", "other", "Pickleball"); T("Yoga", "other", "Yoga"); T("Wheelchair Run Pace", "other");
ok(HP.sportOf({type: "other", sport: "Soccer", name: "Soccer"}).label === "Team sport" && HP.sportOf({type: "other", sport: "HIIT", name: "High Intensity Interval Training"}).label === "HIIT", "plan.js reads the sport names (Soccer = team sport, HIIT)");
ok(mapType("") === null, "no type: nothing");
ok(seconds("31 min") === 1860 && seconds("1 hr 2 min") === 3720 && seconds("1:02:03") === 3723 && seconds("31:20") === 1880 && seconds("1862") === 1862 && seconds(1800) === 1800, "durations: min, hr, clock, plain seconds");
ok(Math.round(meters("5.01 km")) === 5010 && Math.round(meters("3.1 mi")) === 4989 && meters("400 m") === 400 && Math.round(meters("800 yd")) === 732 && meters("5,010") === 5010 && meters(5000) === 5000, "distances: km, mi, m, yd, plain meters");
{ const a = when("2026-12-06T07:02:00-05:00", "UTC"), b = when("2026-12-06T12:02:00Z", "America/New_York"), c = when("2026-12-06 07:02", "America/New_York");
  ok(a.local === "2026-12-06T07:02" && b.local === "2026-12-06T07:02" && c.local === "2026-12-06T07:02" && a.ms === b.ms && b.ms === c.ms, "times: an offset, Z with the member's zone and a bare local time all land on the same local clock", [a, b, c]); }
ok(when("yesterday", "UTC") === null && when("2026-13-45T99:00", "UTC") === null, "a time that isn't ISO is refused");
{ const st = new Date(NOW - 2 * 864e5); st.setUTCSeconds(0, 0); const iso = st.toISOString(), off = iso.replace("Z", "").slice(0, 19);
  const p1 = await parseWorkouts("type=Running; start=" + iso + "; duration=31 min; distance=5.01 km; energy=420 kcal; hr=152; source=Apple Watch", {tz: "UTC", nowMs: NOW});
  const p2 = await parseWorkouts([{type: "Running", start: off + "+00:00", duration_s: 1862, distance_m: 5010, kcal: 420, avg_hr: 152}], {tz: "UTC", nowMs: NOW});
  ok(p1.acts.length === 1 && p2.acts.length === 1 && p1.acts[0].ext_id === p2.acts[0].ext_id, "the same workout gets the same id however its numbers are written (text vs JSON, 31 min vs 1862 s)", [p1, p2]);
  const a = p1.acts[0];
  ok(a.type === "run" && a.mi === 3.11 && a.minutes === 31 && a.cal === 420 && a.avg_hr === 152 && a.start_local === iso.slice(0, 16) && a.date === iso.slice(0, 10) && a.name === "Running", "fields: type, miles, minutes, kcal, heart rate, local start", a);
  const many = Array.from({length: 60}, (_, i) => "type=Walking; start=" + new Date(NOW - 3600e3 - i * 3600e3).toISOString() + "; duration=" + (20 + i) + " min");
  const pm = await parseWorkouts(many.join("\n"), {tz: "UTC", nowMs: NOW});
  ok(pm.acts.length === MAX_WORKOUTS && pm.skipped === 10, "at most 50 workouts a post, the rest skipped", {n: pm.acts.length, skipped: pm.skipped});
  const bad = ["type=Running; start=" + new Date(NOW - 20 * 864e5).toISOString() + "; duration=30 min",   // older than 14 days
    "type=Running; start=" + new Date(NOW + 864e5).toISOString() + "; duration=30 min",                  // tomorrow
    "type=Running; start=" + iso + "; duration=30 s",                                                       // too short
    "type=Running; start=" + iso + "; duration=30 hr",                                                      // too long
    "type=Running; start=" + iso + "; duration=30 min; hr=400",                                            // heart rate
    "type=Running; start=" + iso + "; duration=30 min; distance=900 km",                                   // distance
    "type=Running; start=" + iso + "; duration=30 min; energy=50000 kcal",                                 // energy
    "type=Rowing; start=" + iso + "; duration=30 min; source=Strava",                                      // written by Strava
    "start=" + iso + "; duration=30 min",                                                                  // no type
    "type=Running; duration=30 min"].join("\n");                                                           // no start
  const pb = await parseWorkouts(bad, {tz: "UTC", nowMs: NOW});
  ok(pb.acts.length === 0 && pb.skipped === 10, "old, future, out-of-range, Strava-written and incomplete workouts are all skipped", pb);
  ok((await parseWorkouts("x".repeat(20001), {tz: "UTC"})).error && (await parseWorkouts({type: "Running"}, {tz: "UTC"})).error && (await parseWorkouts("[1,", {tz: "UTC"})).error, "too big, not a list, or broken JSON: an error");
  const pe = await parseWorkouts("type=Running; start=" + iso + "; end=" + new Date(st.getTime() + 1800e3).toISOString(), {tz: "UTC", nowMs: NOW});
  ok(pe.acts.length === 1 && pe.acts[0].minutes === 30, "no duration but an end time: the length comes from start and end", pe);
}
ok(!NO_AI.has("apple") && NO_AI.has("strava"), "Apple Health is not on the no-AI list (it follows the member's AI choice); Strava is");
ok(RANK("garmin") > RANK("apple") && RANK("apple") > RANK("strava") && RANK("apple") === RANK("oura"), "keep order: Garmin, then Apple Health or a device, then Strava");

/* ---------- part 2: the local API ---------- */
const PORT = 8823, MOCK = 9923, API = "http://127.0.0.1:" + PORT;
const seen = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => { seen.push(b);
  res.writeHead(200, {"Content-Type": "application/json"}); res.end(JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: JSON.stringify({answer: "Nice work.", actions: [], headline: "Solid", numbers: "", meaning: "Good.", next: "Rest."})}]})); }); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "apple-"));
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}))[0].results; } catch(e){ if (i >= 4) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500); } } };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "ANTHROPIC_URL:http://127.0.0.1:" + MOCK, "--var", "ANTHROPIC_API_KEY:test-key"], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, p, data) => fetch(API + p, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const json = async r => { try { return await r.json(); } catch(e){ return {}; } };
  const signup = async email => (await json(await call(null, "POST", "/api/signup", {email, password: "apple-test-123", name: "Apple Test", agree: true, adult: true}))).token;
  const A = await signup("apple-a@mileset-test.dev"), B = await signup("apple-b@mileset-test.dev");
  ok(!!A && !!B, "signed up two throwaway local members");
  const monday = HP.mondayOf ? HP.mondayOf(today) : HP.addDays(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7));
  const profile = {name: "Apple Test", goal: "half", raceDate: HP.addDays(monday, 12 * 7 + 6), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, start: HP.addDays(monday, -14), pv: 1};
  for (const t of [A, B]){ await call(t, "PUT", "/api/settings", {tz: "UTC"}); ok((await call(t, "PUT", "/api/profile", {profile})).ok, "plan saved"); }
  const uid = sql("SELECT id FROM users WHERE email = 'apple-a@mileset-test.dev'")[0].id, uidB = sql("SELECT id FROM users WHERE email = 'apple-b@mileset-test.dev'")[0].id;
  const KA = (await json(await call(A, "POST", "/api/import-key"))).key, KB = (await json(await call(B, "POST", "/api/import-key"))).key;
  ok(/^hl_/.test(KA || "") && /^hl_/.test(KB || "") && KA !== KB, "each member has their own Shortcut key");

  // what's already there for A: a Garmin run, a Strava-only run the member renamed and rated (with its review), a hand-logged lift
  const ts = new Date().toISOString();
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, cal, avg_hr, start_local, created) VALUES ('gar00000000000000001', '${uid}', 'garmin', 'g-1', '${d(2)}', 'run', 'Garmin morning run', 5, 40, 400, 150, '${d(2)}T07:00', '${ts}')`);
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, avg_hr, poly, start_local, sport, title, rpe, note, created) VALUES ('str00000000000000001', '${uid}', 'strava', 's-1', '${d(3)}', 'run', 'STRAVASECRET original name', 3.5, 30, 149, 'STRAVAPOLY', '${d(3)}T18:00', 'TrailRun', 'My river loop', 6, 'felt good', '${ts}')`);
  sql(`INSERT INTO reviews (activity_id, user_id, date, data, created) VALUES ('str00000000000000001', '${uid}', '${d(3)}', '{"headline":"from strava"}', '${ts}')`);
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('man00000000000000001', '${uid}', 'manual', NULL, '${d(4)}', 'lift', 'Gym', 0, 45, '${ts}')`);

  // a planned run day in the last week that has nothing yet, for the check-off
  const plan = HP.buildPlan(profile, today);
  const runDay = [5, 6, 7, 8].map(d).find(x => { const day = HP.dayOf(plan, x); return day && day.sessions.some(s => s.type === "easy" || s.type === "long" || s.type === "workout"); });
  ok(!!runDay, "found a planned run day to check off (" + runDay + ")");
  const before = HP.dayMatches(plan, [], runDay), runIdx = HP.dayOf(plan, runDay).sessions.findIndex(s => s.type === "easy" || s.type === "long" || s.type === "workout");
  ok(!before[runIdx], "that session is not done yet");

  const line = (type, start, rest) => "type=" + type + "; start=" + start + "; " + rest;
  const W = [
    line("Running", d(2) + "T07:03:00+00:00", "duration=41 min; distance=8.08 km; energy=410 kcal; hr=151; source=Apple Watch"),   // Garmin has it
    line("Running", d(3) + "T18:01:00Z", "duration=30 min; distance=5.63 km; energy=300 kcal; hr=148; source=Apple Watch"),          // replaces Strava
    line("Traditional Strength Training", d(4) + "T12:00:00Z", "duration=47 min; energy=250 kcal; source=Apple Watch"),             // logged by hand
    line("Pickleball", d(1) + "T16:00:00Z", "duration=1 hr; energy=500 kcal; hr=140; source=Apple Watch"),                          // new
    line("Running", runDay + "T06:30:00Z", "duration=45 min; distance=8 km; hr=145; source=Apple Watch"),                           // checks off
    line("Swimming", d(6) + "T07:00:00Z", "duration=35 min; distance=1500 m; source=Apple Watch"),
    line("Rowing", d(1) + "T08:00:00Z", "duration=30 min; source=Strava"),                                                          // Strava-written: left out
    line("Running", d(20) + "T08:00:00Z", "duration=30 min; source=Apple Watch")].join("\n");                                      // too old

  // keys: only the member's own Shortcut key works
  ok((await call(null, "POST", "/api/import", {key: "hl_not-a-real-key-0000000000", workouts: W})).status === 401, "an unknown key is refused (401)");
  ok((await call(null, "POST", "/api/import", {key: A, workouts: W})).status === 401, "a login token is not a Shortcut key (401)");
  ok((await call(null, "POST", "/api/import", {workouts: W})).status === 401, "no key: 401");
  ok(sql(`SELECT COUNT(*) AS n FROM activities WHERE source = 'apple'`)[0].n === 0, "nothing was stored by the refused posts");
  ok((await call(null, "POST", "/api/import", {key: KA, workouts: {type: "Running"}})).status === 400, "workouts that aren't a list or text: 400");

  const r1 = await call(null, "POST", "/api/import", {key: KA, workouts: W}), j1 = await json(r1);
  ok(r1.ok && j1.workouts && j1.workouts.seen === 6 && j1.workouts.skipped === 2 && j1.workouts.new === 4, "A's sync: 6 workouts read, 2 skipped (Strava-written, too old), 4 new", j1);
  const rows = sql(`SELECT * FROM activities WHERE user_id = '${uid}' ORDER BY date`), by = (src, date) => rows.filter(r => r.source === src && r.date === date);
  ok(by("garmin", d(2)).length === 1 && by("apple", d(2)).length === 0, "Garmin's copy of the same run wins: no Apple copy");
  const rep = by("apple", d(3))[0];
  ok(!!rep && by("strava", d(3)).length === 0, "the Strava-only run is replaced by the Apple copy");
  ok(rep && rep.title === "My river loop" && rep.rpe === 6 && rep.note === "felt good", "what the member typed moved over (their name, effort, note)", rep);
  ok(rep && rep.name === "Running" && rep.poly == null && rep.sport === "Running" && !/STRAVA/.test(JSON.stringify(rep)), "no Strava field was copied (name, route, sport)", rep);
  ok(sql(`SELECT COUNT(*) AS n FROM reviews WHERE activity_id = 'str00000000000000001'`)[0].n === 0, "the Strava copy's review is gone");
  ok(by("manual", d(4)).length === 1 && by("apple", d(4)).length === 0, "the hand-logged lift stays, the Apple copy is left out");
  const pk = by("apple", d(1))[0];
  ok(pk && pk.type === "other" && pk.sport === "Pickleball" && pk.minutes === 60 && pk.cal === 500 && pk.avg_hr === 140 && /^ah[0-9a-f]{22}$/.test(pk.ext_id), "Pickleball stored as other, with its numbers and a stable id", pk);
  ok(by("apple", d(6))[0] && by("apple", d(6))[0].type === "swim" && by("apple", d(6))[0].mi === 0.93, "a swim with its distance");
  ok(!rows.some(r => r.source === "apple" && r.name === "Rowing"), "the Strava-written row never came in");

  const me = await json(await call(A, "GET", "/api/me"));
  const acts = me.activities || [];
  ok(acts.some(a => a.source === "apple" && a.name === "Pickleball"), "/api/me lists the Apple workouts with source apple (the app shows \"Apple Health\")");
  const after = HP.dayMatches(plan, acts, runDay);
  ok(after[runIdx] && after[runIdx].source === "apple", "the Apple run checks off the planned session on " + runDay, after);

  // the same sync again: nothing new, nothing doubled
  const r2 = await json(await call(null, "POST", "/api/import", {key: KA, workouts: W}));
  ok(r2.workouts && r2.workouts.new === 0 && sql(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${uid}' AND source = 'apple'`)[0].n === 4, "sending the same workouts again adds nothing", r2);
  // a JSON list, in a GET like the Shortcut's query string
  const jl = JSON.stringify([{type: "Walking", start: d(1) + "T19:00:00Z", duration_s: 1500, distance_m: 2000, source: "iPhone"}]);
  const r3 = await json(await fetch(API + "/api/import?key=" + encodeURIComponent(KA) + "&steps=8000&workouts=" + encodeURIComponent(jl)));
  ok(r3.ok && r3.saved && r3.saved.steps === 8000 && r3.workouts.new === 1 && sql(`SELECT sport FROM activities WHERE user_id = '${uid}' AND source = 'apple' AND name = 'Walking'`)[0].sport === "Walking", "a JSON list in the query string works, next to the other numbers", r3);

  // B's key writes only B's workouts
  const nA = sql(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${uid}'`)[0].n;
  const rb = await json(await call(null, "POST", "/api/import", {key: KB, workouts: line("Cycling", d(1) + "T10:00:00Z", "duration=50 min; distance=20 km")}));
  ok(rb.workouts && rb.workouts.new === 1 && sql(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${uidB}' AND source = 'apple'`)[0].n === 1 && sql(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${uid}'`)[0].n === nA, "B's key adds to B only; A's workouts are untouched");
  ok(!((await json(await call(B, "GET", "/api/me"))).activities || []).some(a => a.name === "Pickleball"), "B never sees A's workouts");

  // AI: on (never asked, no Garmin) -> the coach reads the Apple workouts; Strava's names never reach it
  await sleep(2500);
  seen.length = 0;
  const ask = await call(A, "POST", "/api/ask", {q: "How did my week go?"});
  ok(ask.ok && seen.some(b => /Pickleball/.test(b)), "AI on: the coach's question carries the Apple workouts", {status: ask.status, calls: seen.length});
  ok(!seen.some(b => /STRAVA/.test(b)), "Strava's names and route never reach the AI");
  // AI off: nothing is sent, not even the review of a new Apple workout
  await call(A, "PUT", "/api/settings", {ai: false});
  await sleep(1500); seen.length = 0;
  const r4 = await json(await call(null, "POST", "/api/import", {key: KA, workouts: line("Yoga", today + "T" + new Date(NOW - 3600e3).toISOString().slice(11, 16) + ":00Z", "duration=40 min; source=Apple Watch")}));
  ok(r4.workouts && r4.workouts.new === 1, "a new Apple workout with AI off still comes in", r4);
  await sleep(3000);
  const ask2 = await call(A, "POST", "/api/ask", {q: "How did my week go?"});
  ok(!ask2.ok && seen.length === 0, "AI off: no AI call at all (no review, no coach answer)", {status: ask2.status, calls: seen.length});
} catch(e){ console.log("::error::" + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? "apple_workouts: " + failed + " failed" : "apple_workouts: all checks pass");
process.exit(failed ? 1 : 0);
