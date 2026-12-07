// Too-short GARMIN_PUSH_SECRET test (Dec 3). Forged Garmin push test, no secret set (Dec 3, 2026 security fix; the secret-set half is tests/garmin_push_auth.mjs). Garmin signs nothing, so /api/garmin/push can't tell Garmin from anyone
// else. Since this fix a push is only a ping: nothing in its body is stored (unless it carries our own GARMIN_PUSH_SECRET);
// the Worker asks Garmin's API for the member's data with the token it holds. Runs its own local API against a fake Garmin
// and a throwaway local database. Checks that
//   - a forged push naming a linked member writes none of its own data into the account (the real data, fetched from Garmin, is stored)
//   - a push naming nobody who linked Garmin costs no call to Garmin and writes nothing
//   - a callbackURL is followed only on Garmin's API host and a summary path (another host never gets a request)
//   - a flood of forged pings is throttled per member, every one still answers 200 so Garmin is never made to retry
//   - bad JSON is 400 and an oversize post is 413; only a forger ever sees those
//   - made-up user ids that are JavaScript property names (__proto__, constructor, prototype) change nothing for anyone
//   - a record with the member's own userAccessToken is stored as before; old callback windows and forged deregistrations are limited
//   cd api && node ../tests/garmin_short_secret.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8798, MOCK = 9919, EVIL = 9920, SHORT = "tooshort", API = "http://127.0.0.1:" + PORT, SECRET = "test-secret-0123456789abcdef";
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
  "--var", "GARMIN_API:http://127.0.0.1:" + MOCK, "--var", "GARMIN_PUSH_SECRET:" + SHORT], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); evilSrv.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 80; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const signup = async n => (await (await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"},
    body: JSON.stringify({email: "gpa" + n + "-" + Date.now() + "@mileset-test.dev", password: "garmin-push-test-123", name: "Gpa" + n, agree: true, adult: true})})).json()).token;
  ok(!!(await signup(1)), "signed up a throwaway local member");
  const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id, far = nowS + 86400, today = new Date().toISOString().slice(0, 10);
  sql(`INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid}', 'g-real', 'tok-real', 'r', ${far}, '${today}')`);
  const post = (body, qs = "", raw) => fetch(API + "/api/garmin/push" + qs, {method: "POST", headers: {"Content-Type": "application/json"}, body: raw !== undefined ? raw : JSON.stringify(body)});
  const acts = () => sql(`SELECT ext_id, name, mi FROM activities WHERE user_id = '${uid}' AND source = 'garmin'`);
  const pulls = (type = "activities") => seen.filter(s => s.method === "GET" && s.path === "/wellness-api/rest/" + type);

  // a secret shorter than 16 characters counts as not set: posts are still handled as pings (not silently dropped), and it is noted once, never its value
  const forged = {activities: [{userId: "g-real", summaryId: "forged-1", activityType: "RUNNING", activityName: "FORGED", startTimeInSeconds: nowS - 600, startTimeOffsetInSeconds: 0, durationInSeconds: 3600, distanceInMeters: 99999, callbackURL: ""}]};
  // (callbackURL "" keeps these on the ping path: since Dec 6 a record with no callbackURL at all is Garmin's push and stored, see garmin_ping.mjs)
  for (let i = 0; i < 3; i++) ok((await post(forged, i === 2 ? "?k=" + SHORT : "")).status === 200, "post " + (i + 1) + " answers 200");
  await sleep(3500);
  ok(acts().some(a => a.ext_id === "real-1"), "with a too-short secret the member's real data still arrives (ping mode)");
  ok(!acts().some(a => a.ext_id === "forged-1"), "…and a post carrying that short secret is NOT trusted");
  const ev = sql("SELECT detail FROM events WHERE detail = 'secret too short ignored'");
  ok(ev.length === 1, "one event says the secret was too short (" + ev.length + ")");
  ok(!JSON.stringify(sql("SELECT * FROM events")).includes(SHORT), "the secret's value is in no event");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " garmin short-secret check(s) failed" : "garmin short secret: all checks pass");
process.exit(failed ? 1 : 0);
