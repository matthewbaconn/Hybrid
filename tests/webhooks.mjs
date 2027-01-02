// Forged-webhook test (Nov 16 security fix, PR #35). Runs its own local API against a fake Strava/Garmin and a
// throwaway local database, so it never touches live data. Checks that a webhook post alone can't delete a member's
// data: deletes happen only when Strava/Garmin themselves confirm it.
//   cd api && node ../tests/webhooks.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {applyMigrations, freshDb} from "./d1_template.mjs";
import "./fetch_fresh_conn.mjs";   // Dec 7: no reused idle connections to the local API (see that file)
import {d1exec} from "./d1_local.mjs";

const PORT = Number(process.env.WEBHOOKS_PORT) || 8791, MOCK = Number(process.env.WEBHOOKS_MOCK) || 9911, API = "http://127.0.0.1:" + PORT;
const nyDate = (d = new Date()) => new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"}).format(d);
const state = {activity: 200, athlete: 200, garmin: 200};
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// fake Strava + Garmin: answer with whatever status the current step needs
const mock = http.createServer((req, res) => {
  const u = req.url;
  const code = /^\/api\/v3\/activities\//.test(u) ? state.activity : u === "/api/v3/athlete" ? state.athlete : u === "/wellness-api/rest/user/id" ? state.garmin : 404;
  res.writeHead(code, {"Content-Type": "application/json"}); res.end(code === 200 ? '{"id":1,"userId":"g-1"}' : '{"message":"x"}');
}).listen(MOCK, "127.0.0.1");

// Dec 7 (PR checks kept timing out): the migrations are applied once, into a template database that this test and every
// sub-test below copies (tests/d1_template.mjs). If that fails, each test applies them itself, as before.
const template = mkdtempSync(join(tmpdir(), "wh-template-"));
let haveTemplate = true;
try { applyMigrations(template); process.env.HYBRID_D1_TEMPLATE = template; } catch(e){ haveTemplate = false; rmSync(template, {recursive: true, force: true}); }
const dir = mkdtempSync(join(tmpdir(), "wh-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
freshDb(dir);
// Sub-tests that ride along here because pr-checks.yml is a protected file and can't get steps of their own.
// Dec 7: they used to run one after another (12+ minutes, so passing PRs hit the job's time limit). They now run a few at
// a time while the webhook test runs, each with its own local API, port and throwaway database; two tests that use
// the same port never run at the same time. Each local API also gets its own debugger port (--inspector-port, its port +
// 1000): wrangler otherwise probes for a free one from 9229 up, and two servers starting at the same moment can pick the
// same one, and one of them never starts.
// Their output is printed whole and in this order once each finishes, and every failure still fails this step with the
// same ::error:: line as before. Each test is run with tests/fetch_fresh_conn.mjs loaded (no reused idle connections).
//   [file, ::error:: text if it fails, run from api/ (else from this process's folder), ports it listens on, rough seconds]
const SUBTESTS = (process.env.WEBHOOKS_NO_SUBS === "1" ? [] : [
  // The event-log privacy test (Nov 17).
  ["events_privacy.mjs", "event-log privacy test failed", false, [8796, 9916], 50],
  // Dec 31: Apple's and Stripe's messages, sent to the address the stores have
  ["store_hooks.mjs", "store messages test failed", false, [], 0],
  // Dec 6: the bedtime push's weekly sleep average (plain logic, no API)
  ["sleep_week.mjs", "bedtime sleep average test failed", false, [], 0],
  // Dec 23: no guessed pace on a new runner's watch (Build 13, held), against a fake Garmin
  ["watch_by_feel.mjs", "watch by feel test failed", false, [8872, 9972], 40],
  // A sign-up or log-in left waiting is logged, with codes and seconds only (Dec 23)
  ["slow_answers.mjs", "slow answer log test failed", false, [], 0],
  // Slow answers grouped by route for the public events report (Dec 26, incident fail-other)
  ["slow_by_route.mjs", "slow answers by route test failed", false, [], 0],
  // The setup-step test (Nov 17).
  ["setup_step.mjs", "setup step test failed", false, [8799], 60],
  // The same sign-up asked twice, or five times at once, makes one account and logs in (Dec 23), on its own local API.
  ["signup_again.mjs", "sign-up asked again test failed", false, [8818], 65],
  // Moving the members' database: the app's switch on its own local API with two databases, and an exact copy (Dec 24).
  ["db_move.mjs", "database move test failed", false, [8822], 75],
  // Opening the app asks the database for everything at once: few trips in a row (Dec 24), on its own local API.
  ["open_app_trips.mjs", "open the app in few trips test failed", false, [8820], 65],
  // The food-read retry test (Nov 17).
  ["food_retry.mjs", "food-read retry test failed", false, [8797, 9917], 65],
  // A photo with no food found gives the free photo of the day back (Dec 26): the real server code in memory, no API.
  ["food_photo_quota.mjs", "free food photo test failed", true, [], 5],
  // The coach's note when the AI's reply is cut off (Dec 23): one more try with more room.
  ["coach_cut_off.mjs", "coach note cut-off test failed", false, [8809, 9929], 45],
  // The AI spend guard test (Dec 4): mocked AI, no money spent.
  ["ai_guard.mjs", "AI spend guard test failed", true, [8801, 8802, 9921], 135],
  // The report-kind test (Nov 17).
  ["report_kind.mjs", "report kind test failed", false, [8798], 45],
  // The visitor-kind diagnostic test (Nov 17).
  ["visits.mjs", "visitor-kind test failed", false, [], 0],
  // Dec 23: the database stall report prints into a public log
  ["db_stall_report.mjs", "database stall report test failed", false, [], 0],
  // Dec 11: what members see when an AI call fails (busy, out of credit, timed out)
  ["ai_failures.mjs", "AI failure message test failed", false, [], 0],
  // The Clarity tag test (Dec 1): website only, off without an ID, never our own browsers.
  ["clarity.mjs", "clarity tag test failed", false, [], 0],
  ["meta_pixel.mjs", "meta pixel test failed", false, [], 0],
  // The PostHog/Sentry test (Dec 1): off without keys, never Strava/Garmin, scrubbed errors.
  ["growth_tools.mjs", "growth tools test failed", false, [], 0],
  ["app_errors.mjs", "app errors test failed", false, [], 0],
  // The milesetapp.com move tests (Nov 21): which address serves what, and the Worker side
  // (mail fallback, the switch, CORS for both domains, reset links, /api/home) on its own local API.
  ["domains.mjs", "domain move test failed", false, [], 0],
  ["security.mjs", "security headers test failed", false, [], 0],
  ["domain_mail.mjs", "domain mail test failed", true, [8801, 8802, 8803, 8804], 85],
  // The Garmin-only member email (Dec 6): only Garmin members, never Matthew, every member when no audience is set.
  ["garmin_mail.mjs", "garmin member email test failed", true, [], 5],
  ["src_persist.mjs", "visit source and invite credit test failed", true, [8795, 8098], 70],
  // An answer that never comes (Dec 23): logging in and loading the account are asked once more, never a screen that hangs.
  ["slow_answer.mjs", "slow answer test failed", false, [8817], 65],
  // The iPhone beta invite (Dec 11): waits for the TestFlight link in app_config, sends once with it, card off in the iPhone app.
  ["ios_beta.mjs", "iPhone beta invite test failed", true, [], 5],
  // The Garmin backfill test (Nov 23, incident fail-other), on its own local API.
  ["garmin_backfill.mjs", "garmin backfill test failed", true, [8793, 9913], 130],
  // Dec 3 security fixes: a forged Garmin push can write nothing into an account,
  // and a sign-in link (#move=) is a one-time code that never signs anyone in without showing whose account it is.
  ["garmin_push_auth.mjs", "forged Garmin push test failed", true, [8795, 9915, 9916], 55],
  ["garmin_ping.mjs", "Garmin ping test failed", true, [8797, 9917, 9918], 145],
  ["garmin_short_secret.mjs", "short Garmin secret test failed", true, [8798, 9919, 9920], 55],
  ["move_link.mjs", "sign-in link server test failed", true, [8796], 45],
  ["mail_link_login.mjs", "sign-in link screen test failed", false, [], 20],
  // Dec 7 security hardening: member A can't read B, size caps, look-alike emails/nicknames,
  // one-time reset links and OAuth states, and sign-in still works for every existing member.
  ["security_hardening.mjs", "security hardening test failed", true, [8821], 65],
  // Dec 7: Garmin/Strava/device tokens encrypted at rest when TOKEN_KEY is set (connect, refresh, push check, disconnect).
  ["token_crypt.mjs", "token encryption test failed", true, [8823, 9923], 60],
  // Dec 7 Apple Health rebuild: the Shortcut v2 sync and the Apple Watch via Strava path (own local API, fake Strava; the
  // 100-member load test runs in the proof runs, not here, to keep this job short), and the Apple Health screen.
  ["apple_v2.mjs", "Apple Health v2 server test failed", true, [8851, 9951], 90, {SKIP_LOAD: "1"}],
  ["apple_health.mjs", "Apple Health screen test failed", false, [8199], 45],
  // Dec 7: changing screens while the window resizes must not put an aborted-animation error in the console.
  ["nav_transition.mjs", "screen-change animation test failed", false, [8197], 10],
  // Dec 8: Add food on Today: three choices (barcode, photo, type it in), each ending on the food diary with the new food lit up.
  ["food_button.mjs", "Add food from Today test failed", false, [8347], 60],
  // Dec 8: each of Matthew's own alerts (sign-ups, reports) has its own tag, so none replaces another without a sound.
  ["owner_alerts.mjs", "owner alert test failed", false, [], 5],
  // Dec 11: Matthew's sign-up alert (plain email, first name, time, source; never the member's email)
  ["signup_alert.mjs", "Sign-up alert test failed", false, [], 0],
  // Dec 8: every member notification opens its own place in the app (links, the service worker's iOS hand-off, the app's routing).
  ["notif_links.mjs", "notification links test failed", false, [8345], 30],
  // Dec 8: swiping back from the left edge shows the screen you came from underneath, stays smooth, lands at your old scroll.
  ["swipe_back.mjs", "swipe-back test failed", false, [8343], 30],
  // Dec 8: every Strava workout comes in (a notice reads its own activity, late uploads, reconnect, the daily sync watch).
  ["strava_hooks.mjs", "strava sync test failed", true, [8863, 9963], 70],
  // Dec 26: a broken Oura or WHOOP link tells the member once, and never again while it stays broken.
  ["device_notice.mjs", "Oura and WHOOP link notice test failed", true, [8867, 9967], 60],
  // Dec 21: Strava's rules (a copy is 7 days at most, deletes both ways, no cron reads, in no count, typed notes kept).
  ["strava_cache.mjs", "strava 7-day copy test failed", false, [], 5],
  // Post-plan onboarding (Dec 7): progress, finish and codes-only events for /api/onboarding, on its own local API.
  ["onboarding_api.mjs", "onboarding server test failed", true, [8825], 40],
  // Sign in with Google (Dec 7): Google ID token checks and accounts on its own local API, then the log-in / sign-up
  // screens (password-manager fields, the Google button, both themes).
  // Community (Dec 21): nobody sees a workout, photo, medal or club post that wasn't shared with them
  ["community.mjs", "community privacy test failed", true, [8894, 9994], 95],
  // Share workouts automatically (Dec 23): new workouts only, friends only, never Strava or Oura, one kept private stays private
  ["auto_share.mjs", "automatic sharing test failed", true, [8893], 60],
  ["google_signin.mjs", "Google sign-in server test failed", true, [8797, 8798, 8807, 9797, 9807], 60],
  ["signin_ui.mjs", "sign-in screen test failed", false, [8113], 30],
  // A slow or lost answer never loses a sign-up (Dec 23): it says it's still working and finishes with one account.
  ["slow_signup.mjs", "slow sign-up test failed", false, [8819], 65],
  ["late_reply.mjs", "late reply after log out test failed", false, [8127], 20],
  ["two_phones.mjs", "same account on two phones test failed", false, [8149], 20],
  ["coach_emergency.mjs", "coach emergency words test failed", false, [8157], 20],
  ["start_words.mjs", "start words test failed", false, [], 40],
  ["plan_extra_workouts.mjs", "workouts on a rest day test failed", false, [8131], 20],
  ["ready_load.mjs", "recent training in the readiness score test failed", false, [], 10],
  ["toast_place.mjs", "messages cover a button test failed", false, [8101], 15],
  // Build 11 Option A onboarding (Dec 19): every screen A01-A12 in order, the sign-up sheet, the password rules, the primers before iOS asks
  ["onboarding_guided.mjs", "Option A onboarding test failed", false, [8246], 45, {SHOTS: "/tmp/ob-shots"}],
  // Clock-sensitive tests run under a fake clock set to 11 PM America/New_York (where UTC is already tomorrow).
  ["clock_ny_evening.mjs", "NY 11pm fake-clock test failed", true, [8891, 9991, 8892, 9992, 8796, 9916, 8797, 9917], 25],
]).map(([file, error, inApi, ports, secs, env]) => ({file, error, inApi, ports, secs, env}));
const JOBS = Math.max(1, Number(process.env.WEBHOOKS_JOBS) || 4);
const runSub = t => new Promise(resolve => {
  const out = [], t0 = Date.now();
  let settled = false; const finish = ok => { if (!settled){ settled = true; resolve({ok, out, secs: Math.round((Date.now() - t0) / 1000)}); } };
  const child = spawn("node", ["--import", new URL("./fetch_fresh_conn.mjs", import.meta.url).href, new URL("./" + t.file, import.meta.url).pathname], {cwd: t.inApi ? new URL("../api/", import.meta.url).pathname : process.cwd(), env: {...process.env, ...(t.env || {})}, stdio: ["ignore", "pipe", "pipe"]});
  child.stdout.on("data", d => out.push(d)); child.stderr.on("data", d => out.push(d));
  child.on("error", e => { out.push(Buffer.from(String(e && e.message || e) + "\n")); finish(false); });
  // "close" waits for the output to be read in full; if something the test left running holds its output open, give up
  // waiting 10 s after the test itself has exited
  child.on("exit", (code, sig) => setTimeout(() => finish(code === 0 && !sig), 10000));
  child.on("close", (code, sig) => finish(code === 0 && !sig));
});
// longest first; a test waits while another one is using one of its ports
const subResults = SUBTESTS.map(() => { let res; const p = new Promise(r => res = r); return {p, res}; });
const subsDone = new Promise(allDone => {
  const queue = SUBTESTS.map((t, i) => i).sort((a, b) => SUBTESTS[b].secs - SUBTESTS[a].secs), busy = new Set();
  let running = 0;
  const next = () => {
    if (!queue.length && !running) return allDone();
    for (let k = 0; k < queue.length && running < JOBS;){
      const i = queue[k], t = SUBTESTS[i];
      if (t.ports.some(p => busy.has(p))){ k++; continue; }
      queue.splice(k, 1); running++; t.ports.forEach(p => busy.add(p));
      runSub(t).then(r => { running--; t.ports.forEach(p => busy.delete(p)); subResults[i].res(r); next(); });
    }
  };
  next();
});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK, "--var", "GARMIN_API:http://127.0.0.1:" + MOCK], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "wh-" + Date.now() + "@example.com", password: "Webhook-test-123!", name: "WH", agree: true})});
  const {token} = await r.json(); ok(!!token, "signed up a throwaway local member");
  const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id, far = Math.floor(Date.now() / 1000) + 86400, today = nyDate();
  sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${uid}', 'ath-1', 't', 'r', ${far});
       INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid}', 'g-1', 't', 'r', ${far}, '${today}');
       INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('a1', '${uid}', 'strava', 'act-1', '${today}', 'run', 'Run', '${today}'),
         ('a2', '${uid}', 'garmin', 'gact-1', '${today}', 'run', 'Run', '${today}')`);
  const count = q => sql(q)[0].n;
  const post = (path, body) => fetch(API + path, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)}).then(x => x.status);

  // 1. forged posts while Strava/Garmin say everything still exists: nothing may be deleted
  ok(await post("/api/strava/webhook", {object_type: "activity", aspect_type: "delete", owner_id: "ath-1", object_id: "act-1"}) === 200, "forged Strava delete accepted (200)");
  ok(await post("/api/strava/webhook", {object_type: "athlete", aspect_type: "update", owner_id: "ath-1", updates: {authorized: "false"}}) === 200, "forged Strava deauth accepted (200)");
  ok(await post("/api/garmin/push", {deregistrations: [{userId: "g-1"}]}) === 200, "forged Garmin deregistration accepted (200)");
  await sleep(2500);
  ok(count("SELECT COUNT(*) AS n FROM activities WHERE id = 'a1'") === 1, "forged Strava delete did NOT delete the activity");
  ok(count("SELECT COUNT(*) AS n FROM strava_links WHERE athlete_id = 'ath-1'") === 1, "forged Strava deauth did NOT unlink Strava");
  ok(count("SELECT COUNT(*) AS n FROM garmin_links WHERE garmin_user_id = 'g-1'") === 1, "forged Garmin deregistration did NOT unlink Garmin");
  ok(count("SELECT COUNT(*) AS n FROM activities WHERE id = 'a2'") === 1, "forged Garmin deregistration did NOT delete Garmin data");

  // 2. the same posts once Strava/Garmin confirm: now the data goes
  Object.assign(state, {activity: 404, athlete: 401, garmin: 401});
  await post("/api/strava/webhook", {object_type: "activity", aspect_type: "delete", owner_id: "ath-1", object_id: "act-1"});
  await sleep(1500);
  await post("/api/strava/webhook", {object_type: "athlete", aspect_type: "update", owner_id: "ath-1", updates: {authorized: "false"}});
  await post("/api/garmin/push", {deregistrations: [{userId: "g-1"}]});
  await sleep(2500);
  ok(count("SELECT COUNT(*) AS n FROM activities WHERE id = 'a1'") === 0, "confirmed Strava delete removed the activity");
  ok(count("SELECT COUNT(*) AS n FROM strava_links WHERE athlete_id = 'ath-1'") === 0, "confirmed Strava deauth unlinked Strava");
  ok(count("SELECT COUNT(*) AS n FROM garmin_links WHERE garmin_user_id = 'g-1'") === 0, "confirmed Garmin deregistration unlinked Garmin");
  ok(count("SELECT COUNT(*) AS n FROM activities WHERE id = 'a2'") === 0, "confirmed Garmin deregistration removed Garmin data");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " webhook check(s) failed" : "webhooks: all checks pass");
for (let i = 0; i < SUBTESTS.length; i++){
  const r = await subResults[i].p;
  console.log("--- " + SUBTESTS[i].file + " (" + r.secs + " s)");
  process.stdout.write(Buffer.concat(r.out));
  if (!r.ok){ failed++; console.log("::error::" + SUBTESTS[i].error); }
}
await subsDone;
if (haveTemplate) rmSync(template, {recursive: true, force: true});
process.exit(failed ? 1 : 0);
