// Owner's Members screen (Dec 7, 2026): linked apps, training, setup and account per member. Runs its own local API on a
// throwaway local database (no live data, no mail). Checks: only the owner gets the list; totals equal HQ's training
// numbers exactly (the same api/trained.mjs); a member with Strava, Garmin, Apple Health and Oura shows each link with
// its health (fresh = ok, Garmin quiet 3 days = stale, Oura told us to reconnect = failing); a member with no linked apps
// shows an empty list and is not trained; a pre-sign-up history import does not count as training; check-off + sync
// on the same day counts once; setup and account fields come through; test accounts never appear.
//   cd api && node ../tests/members_page.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {linkHealth} from "../api/member_links.mjs";

const PORT = 8797, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// the pure link-health rule first
const NOW = Date.parse("2026-12-07T12:00:00Z"), h = x => new Date(NOW - x * 3600e3).toISOString();
ok(linkHealth({connected: true, last: h(2)}, NOW) === "ok", "synced 2h ago: ok");
ok(linkHealth({connected: true, last: h(49)}, NOW) === "stale", "nothing for 49h: stale");
ok(linkHealth({connected: true, last: null, since: h(10)}, NOW) === "ok", "linked 10h ago, nothing in yet: ok");
ok(linkHealth({connected: true, last: null, since: h(72)}, NOW) === "stale", "linked 3 days, never synced: stale");
ok(linkHealth({connected: true, last: h(1), status: "reconnect"}, NOW) === "failing", "service asked for a reconnect: failing");
ok(linkHealth({connected: false, waitlist: true}, NOW) === "waitlist", "Strava waitlist: waitlist");

const dir = mkdtempSync(join(tmpdir(), "mp-")), qdir = mkdtempSync(join(tmpdir(), "mpq-"));
const WIN = process.platform === "win32", NPX = WIN ? "npx.cmd" : "npx";   // Windows runs npx through the shell; SQL goes in a file so no quoting reaches it
let qn = 0;
const sql = q => { const f = join(qdir, "q" + (++qn) + ".sql"); writeFileSync(f, q); const out = JSON.parse(execFileSync(NPX, ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--file", f], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: WIN})); return out[out.length - 1].results; };
execFileSync(NPX, ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}, shell: WIN});
const dev = spawn(NPX, ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: process.env.MP_DEBUG ? "inherit" : "ignore", detached: !WIN, shell: WIN});
const stop = () => { try { WIN ? execFileSync("taskkill", ["/pid", String(dev.pid), "/T", "/F"], {stdio: "ignore"}) : process.kill(-dev.pid); } catch(e){} for (const d of [dir, qdir]) try { rmSync(d, {recursive: true, force: true}); } catch(e){} };
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const call = async (method, path, tok) => { const r = await fetch(API + path, {method, headers: {...H, ...(tok ? {Authorization: "Bearer " + tok} : {})}}); let j = {}; try { j = await r.json(); } catch(e){} return {status: r.status, j}; };

try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const t0 = Date.now();
  const signup = async (email, name) => { const r = await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email, password: "Members-page-123!", name, agree: true})}); return (await r.json()).token; };
  const owner = await signup("owner-" + t0 + "@mp.test", "Owner");   // oldest real account = the owner
  const full = await signup("full-" + t0 + "@mp.test", "Full");
  await signup("bare-" + t0 + "@mp.test", "Bare");
  await signup("robot-" + t0 + "@example.com", "Robot");
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  await call("GET", "/api/me", owner);   // settles the owner (not_members)

  const now = new Date(), iso = x => new Date(now - x * 3600e3).toISOString(), day = x => iso(x * 24).slice(0, 10), today = day(0), F = id.Full;
  // Bare joined 3 days ago (no plan after 48h); Full joined 10 days ago
  sql(`UPDATE users SET created = '${iso(400)}' WHERE id = '${id.Owner}'; UPDATE users SET created = '${iso(72)}' WHERE id = '${id.Bare}'; UPDATE users SET created = '${iso(240)}', src = 'ig-bio', first_plan_at = '${iso(239)}' WHERE id = '${F}';`);
  sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${F}', '{"goal":"hyrox","raceName":"HYROX Miami","raceDate":"2027-02-14"}', '${iso(239)}');`);
  // training: a check-off and a Garmin run the same day (counts once), a Strava run yesterday (counted nowhere, Dec 21), a lift 3 days ago, a run 8 days ago, and a history import from before sign-up (never counts)
  sql(`INSERT INTO done (user_id, key) VALUES ('${F}', '${today}-run');
       INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('a1', '${F}', 'garmin', 'g1', '${today}', 'run', 'Run', '${iso(1)}'), ('a4', '${F}', 'strava', 's4', '${day(1)}', 'run', 'Run', '${iso(1)}'), ('a2', '${F}', 'garmin', 'g2', '${day(8)}', 'run', 'Run', '${iso(190)}'), ('a3', '${F}', 'strava', 's3', '${day(30)}', 'run', 'Old run', '${iso(1)}');
       INSERT INTO lift_logs (user_id, date, ex, weight, hit, updated) VALUES ('${F}', '${day(3)}', 'squat', 185, 1, '${iso(72)}');
       INSERT INTO food (id, user_id, date, meal, name, cal, created) VALUES ('f1', '${F}', '${today}', 'breakfast', 'Oats', 400, '${iso(2)}');
       INSERT INTO checkins (user_id, date, sleep_h, sleep_q, soreness, energy, stress) VALUES ('${F}', '${today}', 7, 4, 2, 4, 2), ('${F}', '${day(1)}', 6, 3, 3, 3, 3);`);
  // links: Strava fresh, Garmin quiet 3 days, Apple Health fresh, Oura asked for a reconnect
  sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at, last_sync) VALUES ('${F}', '1', 'x', 'y', 0, '${iso(2)}');
       INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected, last_push) VALUES ('${F}', 'g', 'x', 'y', 0, '${iso(200)}', '${iso(72)}');
       INSERT INTO import_keys (user_id, key_hash, created, last_used) VALUES ('${F}', 'h${t0}', '${iso(200)}', '${iso(5)}');
       INSERT INTO device_links (user_id, provider, access_token, connected, last_sync, status) VALUES ('${F}', 'oura', 'x', '${iso(100)}', '${iso(30)}', 'reconnect');
       INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok) VALUES ('${F}', 'welcome', '${iso(239)}', 1);`);
  // HQ's state for comparison
  const BOX = "b".repeat(64);
  sql(`INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${BOX}', 'tel', 'iv', 'ct', '${now.toISOString()}');`);

  await fetch(API + "/api/health").catch(() => {});   // Windows: the first request after the seed writes can hit a reset keep-alive socket
  ok((await call("GET", "/api/admin/members", full)).status === 403, "a member gets 403");
  const r = await call("GET", "/api/admin/members", owner);
  ok(r.status === 200 && Array.isArray(r.j.members), "the owner gets the list");
  const M = r.j.members || [], by = n => M.find(m => m.name === n) || {};
  ok(M.length === 2 && !M.some(m => /example\.com/.test(m.email)) && !M.some(m => m.name === "Owner"), "real members only: no owner, no test accounts (" + M.map(m => m.name) + ")");

  const hq = await call("GET", "/api/hq-state?box=" + BOX);
  const T = r.j.totals || {}, HT = (hq.j && hq.j.training) || {};
  ok(hq.status === 200 && HT.trained_ever != null, "HQ state answers with its training block");
  ok(T.trained_ever === HT.trained_ever && T.trained_7d === HT.trained_7d && T.workouts_7d === HT.workouts_7d, "totals equal HQ exactly (" + JSON.stringify(T) + " vs " + JSON.stringify(HT) + ")");
  ok(T.members === M.length && M.filter(m => m.trained).length === T.trained_ever, "row-level trained count = trained_ever = " + T.trained_ever);

  const f = by("Full"), b = by("Bare");
  ok(f.trained && f.workouts_total === 3 && f.workouts_7d === 2 && f.first_workout === day(8) && f.last_workout === today, "Full: 3 training days (same-day check-off + sync counted once, pre-sign-up import and the Strava run left out), 2 this week (" + [f.workouts_total, f.workouts_7d, f.first_workout, f.last_workout] + ")");
  const L = Object.fromEntries((f.links || []).map(l => [l.app, l]));
  ok(L.strava && L.strava.health === "ok" && L.garmin && L.garmin.health === "stale" && L.apple && L.apple.health === "ok" && L.oura && L.oura.health === "failing" && L.oura.name === "Oura", "Full's links: Strava ok, Garmin stale, Apple Health ok, Oura failing (" + JSON.stringify(f.links) + ")");
  ok(!(f.links || []).some(l => "access_token" in l || "status" in l), "no tokens or raw link rows reach the screen");
  ok(f.plan && f.sport === "HYROX" && f.race_name === "HYROX Miami" && f.race_date === "2027-02-14" && f.food_days === 1 && f.checkins === 2, "Full's setup: plan, HYROX, race and date, food logged, 2 check-ins");
  ok(f.src === "ig-bio" && f.founding_no === 1 && f.signin === "Email and password" && !f.no_mail && f.last_email && f.last_email.slice(0, 10) === iso(239).slice(0, 10), "Full's account: source, Founding #1, sign-in, subscribed, last email");
  ok(b.founding_no === 2, "Bare is Founding #2 (order of sign-up among real members)");
  ok(Array.isArray(b.links) && b.links.length === 0 && !b.trained && b.workouts_total === 0 && b.first_workout === null && !b.plan && b.sport === null, "Bare: no linked apps, not trained, no plan");
  ok(Date.now() - Date.parse(b.created) > 48 * 3600e3, "Bare is past 48h with no plan (the 'No plan after 48h' filter)");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e) + (e && e.cause ? " cause: " + e.cause : "")); }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
