// Daily watch-workout cron (Dec 6, 2026). Most Garmin links have permissions NULL (never fetched), and the cron used to
// pick only links whose stored permissions contained WORKOUT_IMPORT, so those members never got workouts on their watch.
// Runs its own local API against a fake Garmin and a throwaway local database (never live data). Checks that one cron run
//   - asks Garmin for the permissions of a link that has none stored, stores the answer, and sends workouts when allowed
//   - stores the answer for a link that doesn't allow WORKOUT_IMPORT, sends nothing and logs no failure, so the next
//     day's cron skips it quietly
//   - logs a garmin_perms failure (Garmin's status code only) when Garmin refuses the permissions call, and still sends
//     the workouts (Dec 9: Garmin decides; a refused create is how we learn it isn't allowed)
//   - reads the list when Garmin wraps it in an object, and sends anyway when the answer can't be read at all
//     (Dec 9: 9 of 10 live links never stored a list, so no member but one ever got a workout on their watch)
//   - a link Garmin refuses on create gets nothing recorded and /api/me keeps asking for the Garmin OK
//   - Dec 10: a member shaped like the three live ones who had no workouts (pv 2, built, ownWeek, liftDays, startOn, a race
//     49 weeks out). Their plan used to start 24 weeks before the race; it starts right away now, so they get this week's workouts
//   - the same member who picked a start day 12 days from now has nothing due this week: the run sends nothing, records
//     nothing, and logs one ok "nothing planned" garmin_workout event instead of staying silent
//   cd api && node ../tests/garmin_workouts_cron.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";

const PORT = 8798, MOCK = 9919, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// fake Garmin: the permissions answer depends on the member's access token
const PERMS = {"tok-yes": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"]], "tok-no": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT"]], "tok-err": [500, {}],
  "tok-obj": [200, {userId: "g-obj", permissions: ["HEALTH_EXPORT", "WORKOUT_IMPORT"]}], "tok-odd": [200, "ok"], "tok-deny": [200, "ok"],
  "tok-far": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT", "COURSE_IMPORT"]], "tok-later": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"]], "tok-plain": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"]], "tok-names": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"]]};
const seen = [];
let wid = 0;
const mock = http.createServer((req, res) => {
  const u = req.url.split("?")[0], tok = (req.headers.authorization || "").replace(/^Bearer /, "");
  const row = {method: req.method, path: u, tok, body: ""}; seen.push(row);
  const send = (code, body) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(JSON.stringify(body)); };
  if (u === "/workoutportal/workout/v2" && tok === "tok-plain"){   // Dec 21: a Garmin that refuses the detailed steps
    req.on("data", c => row.body += c).on("end", () => { const w = JSON.parse(row.body), d = /REPS|FIXED_REST|exerciseName/.test(row.body); row.sport = w.sport; row.detailed = d; row.code = d ? 400 : 200; send(row.code, d ? {} : {workoutId: ++wid}); }); return; }
  if (u === "/workoutportal/workout/v2" && tok === "tok-names"){   // Dec 30: a Garmin that doesn't know the names it added later
    req.on("data", c => row.body += c).on("end", () => { const w = JSON.parse(row.body), d = /"(BULGARIAN_SPLIT_SQUAT|COPENHAGEN_PLANK|REVERSE_LUNGE|STEP_UP|SPLIT_SQUAT|PALLOF_PRESS)"/.test(row.body); row.sport = w.sport; row.names = (row.body.match(/exerciseName/g) || []).length; row.code = d ? 400 : 200; send(row.code, d ? {} : {workoutId: ++wid}); }); return; }
  req.resume();
  if (u === "/wellness-api/rest/user/permissions"){ const [c, b] = PERMS[tok] || [401, {}]; return send(c, b); }
  if (u === "/workoutportal/workout/v2" && req.method === "POST") return tok === "tok-deny" ? send(403, {}) : send(200, {workoutId: ++wid});
  if (u === "/training-api/schedule/" && req.method === "POST") return send(200, 1000 + wid);
  send(404, {});
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "gwc-"));
const sql = q => {
  let last;
  for (let i = 0; i < 5; i++){
    try { return JSON.parse(d1exec(dir, q))[0].results; }
    catch(e){ last = e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); }
  }
  throw last;
};
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  "--var", "GARMIN_API:http://127.0.0.1:" + MOCK, "--var", "OUTBOX_URL:http://127.0.0.1:" + MOCK + "/none"], {stdio: process.env.GWC_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

// a time zone where it's about noon right now, so the cron's "after 4 am local" check passes
let off = 12 - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24;
const tz = off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off);
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const mon = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 14); return d.toISOString().slice(0, 10); })();
const profile = JSON.stringify({name: "T", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6});

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const t0 = Date.now(), names = ["Yes", "No", "Err", "Obj", "Odd", "Deny", "Far", "Later", "Plain", "Names"], tokOf = {};
  for (const n of names){
    const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "gwc-" + n.toLowerCase() + "-" + t0 + "@example.com", password: "Garmin-cron-test-123!", name: n, agree: true})});
    const j = await r.json(); tokOf[n] = j.token;
    ok(!!j.token, "signed up a throwaway local member " + n);
  }
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  const p = profile.replace(/'/g, "''"), far = Math.floor(Date.now() / 1000) + 86400;
  // the live shape: first-run profile with its own week and a picked start day, race date about 49 weeks away
  const farP = JSON.stringify({name: "T", goal: "marathon", raceDate: day(343), goalSec: null, weekly: 25, longest: 6, prDist: "half", prSec: 8400, easyPace: null,
    lifts: 3, liftExp: "New", days: [0, 1, 2, 3, 4, 5], longDay: 4, liftDays: [0, 2, 4], fr: "week", built: day(-2), pv: 2, sex: "m", daily: "some", ownWeek: 1,
    start: mon, startOn: day(-1), fitAt: day(-2)}).replace(/'/g, "''"), laterP = JSON.stringify({...JSON.parse(farP.replace(/''/g, "'")), start: day(12), startOn: day(12)}).replace(/'/g, "''");
  for (const n of names) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${id[n]}', '${n === "Far" ? farP : n === "Later" ? laterP : n === "Names" ? p.replace('"lifts":3', '"lifts":4') : p}', '${day(-5)}T12:00:00.000Z');
    INSERT INTO settings (user_id, data) VALUES ('${id[n]}', '{"tz":"${tz}"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;
    INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${id[n]}', 'g-${n.toLowerCase()}', 'tok-${n.toLowerCase()}', 'r', ${far}, '${day(-3)}');`);
  ok(sql("SELECT COUNT(*) AS n FROM garmin_links WHERE permissions IS NULL")[0].n === names.length, "every link starts with no stored permissions");

  const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(5000); };
  // Dec 23: one run makes a limited number of calls to Garmin (garmin_send_retry.mjs), so ten members take a few runs
  for (let k = 0; k < 8; k++){ await tick(); if (!sql("SELECT COUNT(*) AS n FROM garmin_links WHERE wk_due IS NOT NULL")[0].n) break; }

  const perm = n => sql(`SELECT permissions FROM garmin_links WHERE user_id = '${id[n]}'`)[0].permissions;
  const sent = tok => seen.filter(s => s.method === "POST" && s.path === "/workoutportal/workout/v2" && s.tok === tok).length;
  ok(seen.some(s => s.path === "/wellness-api/rest/user/permissions" && s.tok === "tok-yes"), "cron asked Garmin for the permissions of a link with none stored");
  ok(/WORKOUT_IMPORT/.test(perm("Yes") || ""), "allowed link: permissions stored (" + perm("Yes") + ")");
  ok(sent("tok-yes") > 0, "allowed link: workouts sent to the watch (" + sent("tok-yes") + ")");
  ok(sql(`SELECT COUNT(*) AS n FROM garmin_workouts WHERE user_id = '${id.Yes}'`)[0].n > 0, "allowed link: workouts recorded");
  ok(!!perm("No") && !/WORKOUT_IMPORT/.test(perm("No")), "link without WORKOUT_IMPORT: permissions stored, so the next cron skips it (" + perm("No") + ")");
  ok(sent("tok-no") === 0, "link without WORKOUT_IMPORT: nothing sent");
  ok(perm("Err") === null, "permissions call refused: nothing stored");
  ok(sent("tok-err") > 0, "permissions call refused: workouts still sent, Garmin decides (" + sent("tok-err") + ")");
  const pe = sql("SELECT ok, detail FROM events WHERE kind = 'garmin_perms' ORDER BY detail");
  ok(pe.length >= 3 && pe.every(e => e.ok === 0) && pe[0].detail === "permissions HTTP 500" && pe.filter(e => e.detail === "permissions shape other").length >= 2,
    "garmin_perms failures carry only Garmin's code or the answer's shape (" + JSON.stringify(pe) + ")");
  ok(/WORKOUT_IMPORT/.test(perm("Obj") || "") && sent("tok-obj") > 0, "list wrapped in an object: stored and workouts sent (" + perm("Obj") + ")");
  ok(perm("Odd") === null && sent("tok-odd") > 0, "unreadable answer: nothing stored, workouts still sent (" + sent("tok-odd") + ")");
  ok(sent("tok-deny") === 1 && sql(`SELECT COUNT(*) AS n FROM garmin_workouts WHERE user_id = '${id.Deny}'`)[0].n === 0, "Garmin refuses the create: stops after one try, nothing recorded");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_workout' AND ok = 0")[0].n === 1, "only the refused create is logged as a garmin_workout failure");
  const rec = n => sql(`SELECT COUNT(*) AS n FROM garmin_workouts WHERE user_id = '${id[n]}'`)[0].n;
  ok(/WORKOUT_IMPORT/.test(perm("Far") || "") && sent("tok-far") > 0 && rec("Far") === sent("tok-far"), "race 49 weeks out: the plan is on, so this week's workouts are sent and recorded (" + sent("tok-far") + ")");
  ok(/WORKOUT_IMPORT/.test(perm("Later") || "") && sent("tok-later") === 0 && rec("Later") === 0, "a plan that starts in 12 days: allowed, but nothing due, so nothing sent or recorded (" + sent("tok-later") + ")");
  const idle = sql("SELECT ok, detail FROM events WHERE kind = 'garmin_workout' AND detail LIKE '%nothing planned%'");
  ok(idle.length === 1 && idle[0].ok === 1 && idle[0].detail === "0 sent, nothing planned next 7 days", "an empty run is logged as ok, nothing planned (" + JSON.stringify(idle) + ")");
  // Dec 21: Garmin turns down the detailed steps of a lift (400): the plain version goes over instead, once each
  const pl = seen.filter(s => s.tok === "tok-plain" && s.path === "/workoutportal/workout/v2"), no = pl.filter(s => s.code === 400), rows = sql(`SELECT COUNT(*) AS n FROM garmin_workouts WHERE user_id = '${id.Plain}' AND schedule_id IS NOT NULL`)[0].n;
  ok(no.length > 0 && no.every(s => s.sport === "STRENGTH_TRAINING") && pl.every((s, i) => s.code !== 400 || (pl[i + 1] && pl[i + 1].sport === s.sport)) && pl[pl.length - 1].code === 200, "detailed lift refused: the plain one follows (" + no.length + ")");
  ok(rows === pl.length - no.length && rows === sql(`SELECT COUNT(*) AS n FROM garmin_workouts WHERE user_id = '${id.Yes}'`)[0].n, "nobody loses a workout: all " + rows + " are on the calendar");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_plain' AND ok = 1 AND detail = 'STRENGTH_TRAINING 400'")[0].n === new Set(pl.filter((s, i) => s.code === 200 && pl[i - 1] && pl[i - 1].code === 400)).size, "each one is counted as garmin_plain, without a member or a workout in it");
  // Dec 30: Garmin refuses a name it added later: the same lift goes again with the other names still on it
  const nm = seen.filter(s => s.tok === "tok-names" && s.path === "/workoutportal/workout/v2"), nn = nm.filter(s => s.code === 400);
  ok(nn.length > 0 && nm.every((s, i) => s.code !== 400 || (nm[i + 1] && nm[i + 1].code === 200 && nm[i + 1].names > 0 && nm[i + 1].names < s.names)), "a newer exercise name refused: only the newer names are left out (" + nn.length + ")");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_names' AND ok = 1 AND detail = 'STRENGTH_TRAINING 400'")[0].n > 0 && nn.length > 0, "counted as garmin_names");
  const me = async n => (await (await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + tokOf[n], Origin: "http://localhost:8000"}})).json()).garmin || {};
  const mo = await me("Odd"), md = await me("Deny");
  ok(mo.workouts > 0, "/api/me: unread permissions but workouts on the calendar shows them as on (" + mo.workouts + ")");
  ok(md.workouts == null, "/api/me: refused link still shows the Garmin OK step (" + md.workouts + ")");
  // the stored answer keeps the not-allowed link out of the cron's list from now on
  ok(sql("SELECT user_id FROM garmin_links WHERE permissions IS NULL OR permissions LIKE '%WORKOUT_IMPORT%'").map(r => r.user_id).sort().join() === [id.Yes, id.Err, id.Obj, id.Odd, id.Deny, id.Far, id.Later, id.Plain, id.Names].sort().join(), "next cron picks the allowed link and the one still unknown, not the one without WORKOUT_IMPORT");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " garmin workouts cron check(s) failed" : "garmin workouts cron: all checks pass");
process.exit(failed ? 1 : 0);
