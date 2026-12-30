// Every Strava workout comes in (Dec 8, Matthew: "I wanna be sure peoples workouts are going to be synced with the app
// when they are completed on Apple Watch and any other integrations"). Own local API, fake Strava, throwaway database.
// Checks that
//   - a Strava notice reads the activity it names, even right after a sync (it used to be dropped for 2 minutes)
//   - a workout that reaches Strava 10 days late still comes in from its notice (the list sync only looks back 7 days)
//   - a notice naming someone else's activity stores nothing; one notice doesn't count as a full sync (last_sync stays)
//   - Strava's HighIntensityIntervalTraining counts as a lift
//   - Strava refusing the refresh token marks the link "reconnect" (the app shows Reconnect) and the next good connect clears
//     it; a Strava server error doesn't
//   - the daily sync watch logs a failed sync_watch event for a link that stopped syncing, with codes and counts only
//   cd api && node ../tests/strava_hooks.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {freshDb} from "./d1_template.mjs";
import {d1exec} from "./d1_local.mjs";

const PORT = 8863, MOCK = 9963, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 19) + "Z";

// fake Strava: activities by id, each with its owner; the list endpoint returns only the last 7 days like after= would
const ACTS = {
  "1001": {id: 1001, athlete: {id: 501}, name: "Morning Run", sport_type: "Run", start_date_local: day(0), start_date: day(0), distance: 8000, moving_time: 2400},
  "1002": {id: 1002, athlete: {id: 501}, name: "Late upload", sport_type: "Run", start_date_local: day(10), start_date: day(10), distance: 5000, moving_time: 1500},
  "1003": {id: 1003, athlete: {id: 999}, name: "Someone else", sport_type: "Run", start_date_local: day(0), start_date: day(0), distance: 3000, moving_time: 900},
  "1004": {id: 1004, athlete: {id: 501}, name: "HIIT", sport_type: "HighIntensityIntervalTraining", start_date_local: day(1), start_date: day(1), distance: 0, moving_time: 1800}
};
let refresh = "ok";
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  res.setHeader("Content-Type", "application/json");
  if (u.pathname === "/oauth/token"){
    if (refresh === "invalid"){ res.statusCode = 400; return res.end(JSON.stringify({message: "Bad Request", errors: [{resource: "RefreshToken", field: "refresh_token", code: "invalid"}]})); }
    if (refresh === "down"){ res.statusCode = 500; return res.end("{}"); }
    return res.end(JSON.stringify({access_token: "new", refresh_token: "r2", expires_at: Math.floor(Date.now() / 1000) + 21600}));
  }
  if (u.pathname === "/api/v3/athlete/activities") return res.end("[]");
  const m = u.pathname.match(/^\/api\/v3\/activities\/(\d+)$/);
  if (m) { if (!ACTS[m[1]]){ res.statusCode = 404; return res.end("{}"); } return res.end(JSON.stringify({...ACTS[m[1]], laps: []})); }
  res.statusCode = 404; res.end("{}");
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "sth-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
freshDb(dir);
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--test-scheduled", "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK, "--var", "SYNC_WATCH_HOUR:0", "--var", "STRAVA_CLIENT_ID:1", "--var", "STRAVA_CLIENT_SECRET:s"], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
const hook = (owner, id, aspect = "create") => fetch(API + "/api/strava/webhook", {method: "POST", headers: {"Content-Type": "application/json"},
  body: JSON.stringify({object_type: "activity", aspect_type: aspect, owner_id: owner, object_id: id, subscription_id: 1})});

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const r0 = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "sth-" + Date.now() + "@example.com", password: "Strava-hooks-test-123!", name: "Hook", agree: true})});
  const token = (await r0.json()).token; ok(!!token, "signed up a throwaway local member");
  const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id, far = Math.floor(Date.now() / 1000) + 86400;
  const justNow = new Date().toISOString();
  sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at, last_sync) VALUES ('${uid}', '501', 'tok', 'r', ${far}, '${justNow}')`);
  const has = id => sql(`SELECT type FROM activities WHERE user_id = '${uid}' AND source = 'strava' AND ext_id = '${id}'`)[0];
  const waitFor = async (f, n = 20) => { for (let i = 0; i < n; i++){ if (f()) return true; await sleep(500); } return false; };

  await hook(501, 1001);
  ok(await waitFor(() => has("1001")), "a notice right after a sync reads the activity it names (stored)");
  ok(sql(`SELECT last_sync FROM strava_links WHERE user_id = '${uid}'`)[0].last_sync === justNow, "…and one notice doesn't count as a full sync (last_sync unchanged)");
  await sleep(10500);
  await hook(501, 1002);
  ok(await waitFor(() => has("1002")), "a workout that reached Strava 10 days late comes in from its notice");
  await sleep(10500);
  await hook(501, 1003);
  await sleep(3000);
  ok(!sql(`SELECT 1 FROM activities WHERE ext_id = '1003'`).length, "a notice naming someone else's activity stores nothing");
  await sleep(10500);
  await hook(501, 1004);
  ok(await waitFor(() => has("1004")) && has("1004").type === "lift", "Strava HighIntensityIntervalTraining counts as a lift (" + (has("1004") || {}).type + ")");

  // refresh refused for good: reconnect; a Strava outage: not
  const call = (method, path) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", Authorization: "Bearer " + token}});
  sql(`UPDATE strava_links SET expires_at = 0 WHERE user_id = '${uid}'`);
  refresh = "down";
  await call("POST", "/api/strava/sync");
  ok(!sql(`SELECT status FROM strava_links WHERE user_id = '${uid}'`)[0].status, "a Strava server error on refresh doesn't mark the link");
  refresh = "invalid";
  const rs = await call("POST", "/api/strava/sync");
  ok(rs.status === 502 && sql(`SELECT status FROM strava_links WHERE user_id = '${uid}'`)[0].status === "reconnect", "Strava refusing the refresh token marks the link reconnect");
  const me = await (await call("GET", "/api/me")).json();
  ok(me.strava && me.strava.connected && me.strava.reconnect === true, "…and the app is told (strava.reconnect)");
  refresh = "ok";
  await call("POST", "/api/strava/sync");
  ok(!sql(`SELECT status FROM strava_links WHERE user_id = '${uid}'`)[0].status, "a good refresh clears it");

  // daily sync watch: Strava is read when the member opens the app (Dec 21), so a quiet link is fine; one whose last read was
  // tried and failed is not. Make this link look like that and run the scheduled job
  sql(`UPDATE strava_links SET last_sync = '${day(2)}', load_try = '${day(1)}' WHERE user_id = '${uid}'`);
  await fetch(API + "/__scheduled?cron=*/15+*+*+*+*");
  ok(await waitFor(() => sql("SELECT 1 FROM events WHERE kind = 'sync_watch'").length, 40), "the daily sync watch ran");
  const ev = sql("SELECT ok, detail FROM events WHERE kind = 'sync_watch' ORDER BY ts DESC LIMIT 1")[0] || {};
  ok(ev.ok === 0 && /^strava 1 stale 1 reconnect 0 garmin 0 quiet 0 devices 0 stale 0$/.test(ev.detail || ""), "…and flags the link that stopped syncing, codes and counts only (" + ev.ok + ", " + ev.detail + ")");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " strava hooks check(s) failed" : "strava hooks: all checks pass");
process.exit(failed ? 1 : 0);
