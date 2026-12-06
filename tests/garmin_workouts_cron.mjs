// Daily watch-workout cron (Dec 6, 2026). Most Garmin links have permissions NULL (never fetched), and the cron used to
// pick only links whose stored permissions contained WORKOUT_IMPORT, so those members never got workouts on their watch.
// Runs its own local API against a fake Garmin and a throwaway local database (never live data). Checks that one cron run
//   - asks Garmin for the permissions of a link that has none stored, stores the answer, and sends workouts when allowed
//   - stores the answer for a link that doesn't allow WORKOUT_IMPORT, sends nothing and logs no failure, so the next
//     day's cron skips it quietly
//   - logs a garmin_perms failure (Garmin's status code only) when Garmin refuses the permissions call
//   cd api && node ../tests/garmin_workouts_cron.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8798, MOCK = 9919, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// fake Garmin: the permissions answer depends on the member's access token
const PERMS = {"tok-yes": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"]], "tok-no": [200, ["ACTIVITY_EXPORT", "HEALTH_EXPORT"]], "tok-err": [500, {}]};
const seen = [];
let wid = 0;
const mock = http.createServer((req, res) => {
  const u = req.url.split("?")[0], tok = (req.headers.authorization || "").replace(/^Bearer /, "");
  seen.push({method: req.method, path: u, tok});
  const send = (code, body) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(JSON.stringify(body)); };
  req.resume();
  if (u === "/wellness-api/rest/user/permissions"){ const [c, b] = PERMS[tok] || [401, {}]; return send(c, b); }
  if (u === "/workoutportal/workout/v2" && req.method === "POST") return send(200, {workoutId: ++wid});
  if (u === "/training-api/schedule/" && req.method === "POST") return send(200, 1000 + wid);
  send(404, {});
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "gwc-"));
const sql = q => {
  let last;
  for (let i = 0; i < 5; i++){
    try { return JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}))[0].results; }
    catch(e){ last = e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); }
  }
  throw last;
};
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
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
  const t0 = Date.now(), names = ["Yes", "No", "Err"];
  for (const n of names){
    const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "gwc-" + n.toLowerCase() + "-" + t0 + "@example.com", password: "garmin-cron-test-123", name: n, agree: true})});
    ok(!!(await r.json()).token, "signed up a throwaway local member " + n);
  }
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  const p = profile.replace(/'/g, "''"), far = Math.floor(Date.now() / 1000) + 86400;
  for (const n of names) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${id[n]}', '${p}', '${day(-5)}T12:00:00.000Z');
    INSERT INTO settings (user_id, data) VALUES ('${id[n]}', '{"tz":"${tz}"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;
    INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${id[n]}', 'g-${n.toLowerCase()}', 'tok-${n.toLowerCase()}', 'r', ${far}, '${day(-3)}');`);
  ok(sql("SELECT COUNT(*) AS n FROM garmin_links WHERE permissions IS NULL")[0].n === 3, "three links with no stored permissions");

  const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(5000); };
  await tick();

  const perm = n => sql(`SELECT permissions FROM garmin_links WHERE user_id = '${id[n]}'`)[0].permissions;
  const sent = tok => seen.filter(s => s.method === "POST" && s.path === "/workoutportal/workout/v2" && s.tok === tok).length;
  ok(seen.some(s => s.path === "/wellness-api/rest/user/permissions" && s.tok === "tok-yes"), "cron asked Garmin for the permissions of a link with none stored");
  ok(/WORKOUT_IMPORT/.test(perm("Yes") || ""), "allowed link: permissions stored (" + perm("Yes") + ")");
  ok(sent("tok-yes") > 0, "allowed link: workouts sent to the watch (" + sent("tok-yes") + ")");
  ok(sql(`SELECT COUNT(*) AS n FROM garmin_workouts WHERE user_id = '${id.Yes}'`)[0].n > 0, "allowed link: workouts recorded");
  ok(!!perm("No") && !/WORKOUT_IMPORT/.test(perm("No")), "link without WORKOUT_IMPORT: permissions stored, so the next cron skips it (" + perm("No") + ")");
  ok(sent("tok-no") === 0, "link without WORKOUT_IMPORT: nothing sent");
  ok(perm("Err") === null, "permissions call refused: nothing stored");
  const pe = sql("SELECT ok, detail FROM events WHERE kind = 'garmin_perms'");
  ok(pe.length === 1 && pe[0].ok === 0 && pe[0].detail === "permissions HTTP 500", "permissions call refused: one garmin_perms failure with Garmin's code only (" + JSON.stringify(pe) + ")");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_workout' AND ok = 0")[0].n === 0, "no garmin_workout failures logged");
  // the stored answer keeps the not-allowed link out of the cron's list from now on
  ok(sql("SELECT user_id FROM garmin_links WHERE permissions IS NULL OR permissions LIKE '%WORKOUT_IMPORT%'").map(r => r.user_id).sort().join() === [id.Yes, id.Err].sort().join(), "next cron picks the allowed link and the one still unknown, not the one without WORKOUT_IMPORT");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " garmin workouts cron check(s) failed" : "garmin workouts cron: all checks pass");
process.exit(failed ? 1 : 0);
