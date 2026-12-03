// Forged Garmin push test (Dec 3, 2026 security fix). Garmin signs nothing, so /api/garmin/push can't tell Garmin from anyone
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
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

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
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "GARMIN_API:http://127.0.0.1:" + MOCK, "--var", "GARMIN_PUSH_SECRET:" + SECRET], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); evilSrv.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const signup = async n => (await (await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"},
    body: JSON.stringify({email: "gpa" + n + "-" + Date.now() + "@mileset-test.dev", password: "garmin-push-test-123", name: "Gpa" + n, agree: true, adult: true})})).json()).token;
  ok(!!(await signup(1)), "signed up a throwaway local member");
  const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id, far = nowS + 86400, today = new Date().toISOString().slice(0, 10);
  sql(`INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid}', 'g-real', 'tok-real', 'r', ${far}, '${today}')`);
  const post = (body, qs = "", raw) => fetch(API + "/api/garmin/push" + qs, {method: "POST", headers: {"Content-Type": "application/json"}, body: raw !== undefined ? raw : JSON.stringify(body)});
  const acts = () => sql(`SELECT ext_id, name, mi FROM activities WHERE user_id = '${uid}' AND source = 'garmin'`);
  const pulls = (type = "activities") => seen.filter(s => s.method === "GET" && s.path === "/wellness-api/rest/" + type);

  // 1. a forged push naming a real linked member: its own data is never stored; the data Garmin itself returns is
  const forged = {activities: [{userId: "g-real", summaryId: "forged-1", activityType: "RUNNING", activityName: "FORGED", startTimeInSeconds: nowS - 600, startTimeOffsetInSeconds: 0, durationInSeconds: 3600, distanceInMeters: 99999, userAccessToken: "made-up"}],
    dailies: [{userId: "g-real", calendarDate: today, steps: 77777, restingHeartRateInBeatsPerMinute: 99}]};
  ok((await post(forged)).status === 200, "forged push answers 200 (Garmin never retries it)");
  await sleep(3000);
  ok(!acts().some(a => a.ext_id === "forged-1"), "the forged activity was NOT stored");
  ok(sql(`SELECT COUNT(*) AS n FROM health_daily WHERE user_id = '${uid}' AND steps = 77777`)[0].n === 0, "the forged daily numbers were NOT stored");
  ok(acts().some(a => a.ext_id === "real-1" && a.name === "Real Garmin run"), "the member's real activity, fetched from Garmin, WAS stored");
  ok(pulls().length >= 1 && pulls().every(s => s.auth === "Bearer tok-real"), "Garmin was asked with the member's own stored token");

  // 2. a push naming someone who never linked Garmin: no call to Garmin, nothing written
  const before = seen.length;
  ok((await post({activities: [{userId: "nobody-linked", summaryId: "x-1"}], sleeps: [{userId: "' OR 1=1 --"}]})).status === 200, "a push for nobody answers 200");
  await sleep(1500);
  ok(seen.length === before, "a push for nobody made no call to Garmin");

  // 3. callbackURL: only Garmin's API host and a summary path are ever followed
  await sleep(1000);
  const b3 = seen.length, ts = nowS - 3000;
  await post({sleeps: [{userId: "g-real", callbackURL: "http://127.0.0.1:" + EVIL + "/wellness-api/rest/sleeps?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600)}],
    dailies: [{userId: "g-real", callbackURL: "http://127.0.0.1:" + MOCK + "/wellness-api/rest/user/registration?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600)}],
    hrv: [{userId: "g-real", callbackURL: "http://127.0.0.1:" + MOCK + "/wellness-api/rest/hrv?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600) + "&userAccessToken=leak&x=1"}]});
  await sleep(3000);
  ok(evil.length === 0, "a callbackURL on another host got no request (" + evil.length + ")");
  ok(!seen.slice(b3).some(s => s.path === "/wellness-api/rest/user/registration"), "a callbackURL for a non-summary path was not followed");
  const hr = seen.slice(b3).find(s => s.path === "/wellness-api/rest/hrv");
  ok(!!hr && hr.q === "?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600), "a callbackURL on Garmin's API host was followed with only its time window (" + (hr ? hr.q : "none") + ")");

  // 4. a flood is throttled per member and still answers 200 every time
  const b4 = pulls("activities").length, codes = [];
  for (let i = 0; i < 30; i++) codes.push((await post({activities: [{userId: "g-real", summaryId: "f" + i}]})).status);
  await sleep(3000);
  ok(codes.every(c => c === 200), "30 forged pings in a row all answered 200");
  ok(pulls("activities").length - b4 <= 12, "…but cost Garmin at most " + (pulls("activities").length - b4) + " calls (limit 10 a minute per member)");

  // 5. bad input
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
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " garmin push check(s) failed" : "garmin push auth: all checks pass");
process.exit(failed ? 1 : 0);
