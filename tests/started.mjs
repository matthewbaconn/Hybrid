// "Started" (Dec 9, 2026, Matthew approved: a first meal counts as getting started; docs/metrics.md). Runs its own local
// API on a throwaway local database, so it never touches live data. Checks the ONE definition in api/trained.mjs:
//   - started = a logged workout (check-off, lift log, workout logged by hand), a Garmin or Strava sync, or a logged meal,
//     on or after the sign-up day; plan or not
//   - an Oura-only member, food dated before sign-up, a member with nothing, the owner and @example.com robots don't count
//   - HQ's /api/hq-state activation.started and the cron's funnel_daily.started (what ceo_state shows) are the same number
//   - logged_first_workout stays its own count: activation.first_workout / funnel_daily.trained don't change with meals
//   - the post-plan onboarding accepts the new meal step codes and refuses unknown ones
//   cd api && node ../tests/started.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8797, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "started-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "HQ_GITHUB:off"], {stdio: process.env.ST_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const BOX = "c".repeat(64), IV = "AAAAAAAAAAAAAAAA", CT = "Q2lwaGVydGV4dC1zdGFuZC1pbi0xMjM0NTY3OA";

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const signup = async (email, name) => { const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email, password: "started-test-123", name, agree: true})}); return (await r.json()).token; };
  const t0 = Date.now(), tok = {};
  tok.Owner = await signup("owner-" + t0 + "@st.test", "Owner");   // oldest real account = the owner, never counted
  tok.Nothing = await signup("nothing-" + t0 + "@st.test", "Nothing");
  // the rest go straight into the throwaway database (sign-up is rate-limited per address)
  const names = ["Meal", "Garmin", "Strava", "Lift", "Checkoff", "Manual", "Oura", "Oldfood", "Robot"], now = new Date().toISOString();
  sql(names.map(k => `INSERT INTO users (id, email, name, pass_hash, salt, created) VALUES ('st-${k.toLowerCase()}', '${k === "Robot" ? "robot-" + t0 + "@example.com" : k.toLowerCase() + "-" + t0 + "@st.test"}', '${k}', 'x', 'x', '${now}');`).join("\n"));
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${day(0)}');`);
  // plans for all but Meal and Garmin: started doesn't need a plan
  for (const k of ["Owner", "Strava", "Lift", "Checkoff", "Manual", "Oura", "Oldfood", "Nothing", "Robot"]) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${id[k]}', '{"name":"T"}', '${day(-1)}T12:00:00.000Z');`);
  const act = (k, src) => `INSERT INTO activities (id, user_id, source, date, type, name, created) VALUES ('a-${k}', '${id[k]}', '${src}', '${day(0)}', 'run', 'Run', '${day(0)}T12:00:00.000Z');`;
  const meal = (k, d) => `INSERT INTO food (id, user_id, date, meal, name, cal, protein, carbs, fat, created) VALUES ('f-${k}', '${id[k]}', '${d}', 'Lunch', 'Bowl', 600, 40, 60, 20, '${d}T12:00:00.000Z');`;
  sql(`UPDATE users SET created = '${day(-3)}T09:00:00.000Z' WHERE id = '${id.Oldfood}';
       ${meal("Meal", day(0))}
       ${act("Garmin", "garmin")}
       ${act("Strava", "strava")}
       INSERT INTO lift_logs (user_id, date, ex, weight, hit, updated) VALUES ('${id.Lift}', '${day(0)}', 'squat', 100, 1, '${day(0)}T12:00:00.000Z');
       INSERT INTO done (user_id, key) VALUES ('${id.Checkoff}', '${day(0)}-0');
       ${act("Manual", "manual")}
       ${act("Oura", "oura")}
       ${meal("Oldfood", day(-5))}
       ${meal("Owner", day(0))}
       ${meal("Robot", day(0))}
       INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${BOX}', 'tel', '${IV}', '${CT}', '${new Date().toISOString()}');`);
  const before = JSON.stringify(sql("SELECT id, email, name, created FROM users ORDER BY id")) + JSON.stringify(sql("SELECT id, user_id, date FROM food ORDER BY id"));

  // Meal, Garmin, Strava, Lift, Checkoff, Manual = 6 started; Oura, Oldfood, Nothing don't; Owner and Robot never count
  const F = async (u, o) => { for (let i = 0; ; i++){ try { return await fetch(API + u, o); } catch(e){ if (i >= 5) throw e; await sleep(1500); } } };   // the local server can drop a request right after the database is written
  const r = await F("/api/hq-state?box=" + BOX), j = await r.json();
  ok(r.status === 200 && j.activation, "HQ state answers");
  ok(j.activation.signed_up === 9, "9 real members (owner and robot left out): " + j.activation.signed_up);
  ok(j.activation.started === 6, "started: 6 of 9 (a meal, a Garmin sync, a Strava sync, a lift log, a check-off, a workout logged by hand; not Oura-only, not food before sign-up, not nothing): " + j.activation.started);
  // trained (logged_first_workout) is untouched: plan holders with a check-off, lift or any activity = Strava, Lift, Checkoff, Manual, Oura
  ok(j.activation.first_workout === 5, "first workout stays its own count (a meal doesn't change it; Oura still counts there as before): " + j.activation.first_workout);
  ok(j.members && j.members.started === 6, "members block carries the same started number");

  // the cron writes the same number to funnel_daily, which ceo_state shows
  for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); }
  await sleep(5000);
  const row = sql("SELECT started, trained FROM funnel_daily ORDER BY day DESC LIMIT 1")[0] || {};
  ok(row.started === j.activation.started, "funnel_daily.started (ceo_state) = HQ's started: " + row.started + " vs " + j.activation.started);
  ok(row.trained === j.activation.first_workout, "funnel_daily.trained (logged_first_workout) unchanged and equal to HQ's first workout: " + row.trained);

  // onboarding: the meal step codes are accepted, unknown ones refused
  const onb = async (body, t = tok.Nothing) => F("/api/onboarding", {method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + t, Origin: "http://localhost:8000"}, body: JSON.stringify(body)});
  for (const a of ["seen", "log", "saved", "skip", "next"]){ const x = await onb({step: "meal", act: a}); ok(x.status === 200, "onboarding meal " + a + ": accepted"); }
  const sv = (await (await onb({step: "meal", act: "seen"})).json()).onb || {};
  ok(sv.s === "meal" && !sv.done, "the meal screen is saved as where they are, and doesn't finish the flow: " + JSON.stringify(sv));
  ok((await onb({step: "meal", act: "bogus"})).status === 400, "an unknown meal code: 400");

  const text = JSON.stringify(j);
  ok(!Object.values(id).some(x => text.includes(x)) && !/@st\.test|@example\.com/.test(text), "no member id or email in HQ's answer");
  ok(JSON.stringify(sql("SELECT id, email, name, created FROM users ORDER BY id")) + JSON.stringify(sql("SELECT id, user_id, date FROM food ORDER BY id")) === before, "member data unchanged");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
