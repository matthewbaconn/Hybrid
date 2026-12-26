// Opening the app asks the database for everything at once, not one thing after another (Dec 24, 2026: 23 questions or more in a
// row, each one a trip, so on a slow route GET /api/me took over 6 seconds with a database that was fine). Own local API and one
// made-up member with something in every list; every trip is made 40 ms long (tests/open_app_entry.mjs). Checks: few trips in a
// row, for a member with a full account and for a new one, and that every part of the answer still holds what was saved.
//   cd api && node ../tests/open_app_trips.mjs   (run from tests/webhooks.mjs)
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), APIDIR = join(HERE, "..", "api"), MOST = 12;   // trips in a row; it was 23 to 30
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "open app: " + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 8820, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "oat-"));
freshDb(dir, {cwd: APIDIR});
const dev = spawn("npx", ["wrangler", "dev", process.env.OPEN_APP_ENTRY || "../tests/open_app_entry.mjs", "--config", "wrangler.toml", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {cwd: APIDIR, stdio: "ignore", detached: true, env: {...process.env, CI: "1"}});
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const up = async email => (await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email, password: "Open-app-test-1!", name: "Open App", agree: true, src: "t"})})).json();
const me = async t => { const r = await fetch(API + "/api/me", {headers: {...H, Authorization: "Bearer " + t}}); return {s: r.status, row: +r.headers.get("x-in-a-row"), n: +r.headers.get("x-trips"), j: await r.json()}; };
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const fresh = await up("new-" + Date.now() + "@example.com"), one = await up("full-" + Date.now() + "@example.com"), u = one.user.id;
  const t = new Date().toISOString(), day = new Date(Date.now() - 864e5).toISOString().slice(0, 10), q = x => "'" + String(x).replace(/'/g, "''") + "'";
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(new Date()), mon = new Date(Date.parse(today + "T12:00:00Z") - ((new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
  const rows = [
    `INSERT OR REPLACE INTO settings (user_id, data) VALUES (${q(u)}, ${q(JSON.stringify({tz: "America/New_York", ai: true, sleep_src: "garmin"}))})`,
    `INSERT INTO done (user_id, key) VALUES (${q(u)}, ${q(day + "-0")})`,
    `INSERT INTO food (id, user_id, date, meal, name, cal, protein, carbs, fat, created) VALUES ('oaf1', ${q(u)}, ${q(day)}, 'lunch', 'Rice bowl', 640, 40, 80, 14, ${q(t)})`,
    `INSERT INTO checkins (user_id, date, sleep_h, sleep_q, soreness, energy, stress) VALUES (${q(u)}, ${q(day)}, 7.5, 4, 2, 4, 2)`,
    `INSERT INTO weights (user_id, date, lb) VALUES (${q(u)}, ${q(day)}, 171.2)`,
    `INSERT INTO gear (id, user_id, name, start_mi, created) VALUES ('oag1', ${q(u)}, 'Blue shoes', 100, ${q(t)})`,
    `INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, gear_id, created) VALUES ('oaa1', ${q(u)}, 'garmin', 'x1', ${q(day)}, 'Run', 'Easy run', 5, 45, 'oag1', ${q(t)})`,
    `INSERT INTO health_daily (user_id, date, sleep_h, rhr, hrv, steps, source, updated) VALUES (${q(u)}, ${q(day)}, 6.1, 50, 70, 9000, 'apple', ${q(t)})`,
    `INSERT INTO health_nights (user_id, date, source, sleep_h, deep_m, rem_m, light_m, awake_m) VALUES (${q(u)}, ${q(day)}, 'garmin', 7.9, 80, 100, 290, 12)`,
    `INSERT INTO lift_logs (user_id, date, ex, weight, hit, reps, sets, updated) VALUES (${q(u)}, ${q(day)}, 'Bench press', 155, 1, 8, 3, ${q(t)})`,
    `INSERT INTO reviews (activity_id, user_id, date, data, created) VALUES ('oaa1', ${q(u)}, ${q(day)}, '{"text":"Good"}', ${q(t)})`,
    `INSERT INTO coach_notes (user_id, date, kind, data, created) VALUES (${q(u)}, ${q(day)}, 'day', '{"text":"Easy today"}', ${q(t)})`,
    `INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES (${q(u)}, 'g1', 'x', 'x', ${q(t)}, ${q(t)})`,
    `INSERT INTO device_links (user_id, provider, access_token, connected, last_sync) VALUES (${q(u)}, 'whoop', 'x', ${q(t)}, ${q(t)})`,
    `INSERT INTO strava_links (user_id, athlete_id, athlete_name, access_token, refresh_token, expires_at, last_sync, loaded_at) VALUES (${q(u)}, '1', 'Open App', 'x', 'x', ${q(t)}, ${q(t)}, ${q(t)})`,
    `INSERT INTO food_photo_usage (user_id, date, count) VALUES (${q(u)}, ${q(today)}, 3)`,
    `INSERT INTO coach_weekly_usage (user_id, week_start, count) VALUES (${q(u)}, ${q(mon)}, 2)`,
    `INSERT INTO crews (id, name, code, owner_id, metric, created) VALUES ('oac1', 'Sunday club', 'OPENAPP1', ${q(u)}, 'miles', ${q(t)})`,
    `INSERT INTO crew_members (crew_id, user_id, nickname, joined) VALUES ('oac1', ${q(u)}, 'Me', ${q(t)})`];
  const f = join(dir, "seed.sql"); writeFileSync(f, rows.join(";\n") + ";\n");
  execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--file", f], {cwd: APIDIR, stdio: "ignore", env: {...process.env, CI: "1"}});
  await me(one.token); const a = await me(one.token), b = await me(fresh.token), j = a.j;
  if (process.env.OPEN_APP_OUT) writeFileSync(process.env.OPEN_APP_OUT, JSON.stringify([j, b.j]).replaceAll(u, "FULL").replaceAll(fresh.user.id, "NEW"));
  ok(a.s === 200 && a.n >= 20 && a.row <= MOST, "a full account opens with at most " + MOST + " trips in a row (" + a.row + " in a row, " + a.n + " in all)");
  ok(b.s === 200 && b.n >= 20 && b.row <= MOST, "so does a new one (" + b.row + " in a row, " + b.n + " in all)");
  const got = {done: j.done.length === 1, food: j.food[0]?.name === "Rice bowl", checkins: j.checkins[0]?.sleep_h === 7.5, weights: j.weights[0]?.lb === 171.2, activities: j.activities[0]?.mi === 5,
    "shoe miles": j.gear[0]?.mi === 105, "sleep from the chosen watch": j.health[0]?.sleep_h === 7.9 && j.health[0]?.deep_m === 80, "sleep sources": j.sleep?.sources?.includes("garmin") && j.sleep.pref === "garmin", lifts: j.lifts[0]?.weight === 155,
    "workout review": j.reviews?.oaa1?.text === "Good", "coach note": j.notes?.[0]?.text === "Easy today", watches: j.garmin?.connected && j.strava?.connected && j.devices?.some(x => x.id === "whoop" && x.connected),
    settings: j.settings?.sleep_src === "garmin" && j.ai?.on === true, "photos today": j.food_photos?.used === 3, "coach this week": j.limits?.coach_week?.used === 2, "Apple Health time": !!j.healthkit?.last_sync, club: j.crews?.[0]?.name === "Sunday club", "two-step": j.two_factor?.enabled === false};
  const lost = Object.entries(got).filter(x => !x[1]).map(x => x[0]);
  ok(!lost.length, "every part of the answer holds what was saved" + (lost.length ? ": missing " + lost.join(", ") : " (" + Object.keys(got).length + " parts)"));
  ok(b.j.food.length === 0 && b.j.crews.length === 0 && b.j.food_photos.used === 0 && b.j.user.id === fresh.user.id, "a new member gets none of it");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " open app check(s) failed" : "open app: all checks pass");
process.exit(failed ? 1 : 0);
