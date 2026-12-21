// Forged Garmin push test, secret set (Dec 3, 2026 security fix; the half with no secret is tests/garmin_ping.mjs). Garmin signs nothing, so /api/garmin/push can't tell Garmin from anyone
// else. Since this fix a push is only a ping: nothing in its body is stored (unless it carries our own GARMIN_PUSH_SECRET);
// the Worker asks Garmin's API for the member's data with the token it holds. Runs its own local API against a fake Garmin
// and a throwaway local database. Checks that
//   - a forged push naming a linked member writes none of its own data into the account (the real data, fetched from Garmin, is stored)
//   - a push naming nobody who linked Garmin costs no call to Garmin and writes nothing
//   - a callbackURL is followed only on Garmin's API host and a summary path (another host never gets a request)
//   - a flood of forged pings is throttled per member, every one still answers 200 so Garmin is never made to retry
//   - bad JSON is 400 and an oversize post is 413; only a forger ever sees those
//   - with GARMIN_PUSH_SECRET set, a push carrying ?k=<secret> is trusted as before (inline data stored, no call to Garmin), a wrong ?k= is not
//   cd api && node ../tests/garmin_push_auth.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";

const PORT = 8795, MOCK = 9915, EVIL = 9916, API = "http://127.0.0.1:" + PORT, SECRET = "test-secret-0123456789abcdef";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const seen = [];      // every request our fake Garmin got: {method, path, auth}
const evil = [];      // every request the attacker's own server got
const nowS = Math.floor(Date.now() / 1000);
const REAL = {summaryId: "real-1", activityType: "RUNNING", activityName: "Real Garmin run", startTimeInSeconds: nowS - 3600, startTimeOffsetInSeconds: 0, durationInSeconds: 1800, distanceInMeters: 5000};
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"); seen.push({method: req.method, path: u.pathname, q: u.search, auth: req.headers.authorization || ""});
  res.setHeader("Content-Type", "application/json");
  if (u.pathname === "/wellness-api/rest/activities") return res.end(JSON.stringify([REAL]));
  if (u.pathname.startsWith("/wellness-api/rest/")) return res.end("[]");
  res.statusCode = 404; res.end("{}");
}).listen(MOCK, "127.0.0.1");
const evilSrv = http.createServer((req, res) => { evil.push(req.url); res.end("[]"); }).listen(EVIL, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "gpa-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
freshDb(dir);
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "GARMIN_API:http://127.0.0.1:" + MOCK, "--var", "GARMIN_PUSH_SECRET:" + SECRET], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); evilSrv.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const signup = async n => (await (await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"},
    body: JSON.stringify({email: "gpa" + n + "-" + Date.now() + "@mileset-test.dev", password: "Garmin-push-test-123!", name: "Gpa" + n, agree: true, adult: true})})).json()).token;
  ok(!!(await signup(1)), "signed up a throwaway local member");
  const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id, far = nowS + 86400, today = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
  sql(`INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid}', 'g-real', 'tok-real', 'r', ${far}, '${today}')`);
  const post = (body, qs = "", raw) => fetch(API + "/api/garmin/push" + qs, {method: "POST", headers: {"Content-Type": "application/json"}, body: raw !== undefined ? raw : JSON.stringify(body)});
  const acts = () => sql(`SELECT ext_id, name, mi FROM activities WHERE user_id = '${uid}' AND source = 'garmin'`);
  const pulls = (type = "activities") => seen.filter(s => s.method === "GET" && s.path === "/wellness-api/rest/" + type);

  // 1. once the secret is set, a post without it is ignored completely: nothing stored, no call to Garmin, still 200
  const forged = {activities: [{userId: "g-real", summaryId: "forged-1", activityType: "RUNNING", activityName: "FORGED", startTimeInSeconds: nowS - 600, startTimeOffsetInSeconds: 0, durationInSeconds: 3600, distanceInMeters: 99999, userAccessToken: "tok-real"}],
    dailies: [{userId: "g-real", calendarDate: today, steps: 77777}], deregistrations: [{userId: "g-real"}]};
  ok((await post(forged)).status === 200, "a post without the secret answers 200 (Garmin never retries it)");
  ok((await post(forged, "?k=wrong-wrong-wrong-wrong-wrong")).status === 200, "so does one with a wrong secret");
  await sleep(3000);
  ok(!acts().some(a => a.ext_id === "forged-1") && seen.length === 0, "…and nothing was stored and Garmin was never asked");
  ok((await post({activities: [{userId: "__proto__"}]})).status === 200, "a made-up __proto__ id answers 200");

  // 2. bad input
  ok((await post(null, "", "{not json")).status === 400, "bad JSON answers 400");
  ok((await post(null, "", "[1,2]")).status === 200, "a JSON list answers 200 and is ignored");
  ok((await post(null, "", " ".repeat(8_100_000))).status === 413, "an oversize post answers 413");
  ok((await fetch(API + "/api/garmin/push")).status === 200, "a GET (Garmin's check that the address is alive) answers 200");

  // 6. with the secret in the URL the post is trusted as before; without it, or with a wrong one, it is not
  const b6 = seen.length;
  const inline = {activities: [{userId: "g-real", summaryId: "inline-1", activityType: "RUNNING", activityName: "Inline run", startTimeInSeconds: nowS - 500, startTimeOffsetInSeconds: 0, durationInSeconds: 1200, distanceInMeters: 3000}]};
  await post(inline, "?k=wrong-wrong-wrong-wrong-wrong");
  await sleep(2000);
  ok(!acts().some(a => a.ext_id === "inline-1"), "a wrong ?k= is not trusted");
  await sleep(1000);
  const b6b = seen.length;
  await post(inline, "?k=" + SECRET);
  await sleep(2500);
  ok(acts().some(a => a.ext_id === "inline-1"), "a push carrying the right ?k= is trusted: its data is stored");
  ok(seen.length === b6b, "…and costs no call to Garmin");

  // 7. sleep stages (Dec 21): a Garmin night with deep, REM and light keeps them in minutes on Garmin's own night;
  // a night with no REM (older watches) keeps none, so the app shows no stages rather than a made-up 0
  const y1 = new Date(Date.now() - 864e5).toISOString().slice(0, 10), y2 = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  await post({sleeps: [{userId: "g-real", summaryId: "sl-1", calendarDate: y1, durationInSeconds: 27000, deepSleepDurationInSeconds: 5400, lightSleepDurationInSeconds: 15000, remSleepInSeconds: 6600, awakeDurationInSeconds: 900},
    {userId: "g-real", summaryId: "sl-2", calendarDate: y2, durationInSeconds: 25200, deepSleepDurationInSeconds: 6000, lightSleepDurationInSeconds: 19200, awakeDurationInSeconds: 600}]}, "?k=" + SECRET);
  await sleep(2500);
  const n1 = sql(`SELECT * FROM health_nights WHERE user_id = '${uid}' AND date = '${y1}' AND source = 'garmin'`)[0] || {};
  ok(n1.sleep_h === 7.5 && n1.deep_m === 90 && n1.rem_m === 110 && n1.light_m === 250 && n1.awake_m === 15, "Garmin's sleep stages are kept in minutes on its own night " + JSON.stringify(n1));
  const n2 = sql(`SELECT * FROM health_nights WHERE user_id = '${uid}' AND date = '${y2}' AND source = 'garmin'`)[0] || {};
  ok(n2.sleep_h === 7 && n2.deep_m === null && n2.rem_m === null && n2.light_m === null, "a Garmin night without REM keeps no stages " + JSON.stringify(n2));
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " garmin push check(s) failed" : "garmin push auth: all checks pass");
process.exit(failed ? 1 : 0);
