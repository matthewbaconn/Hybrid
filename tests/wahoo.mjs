// Wahoo (Dec 7, 2026). Runs its own local API against a fake Wahoo and a throwaway local database, so it never touches live
// data, a real member or the real Wahoo. Checks: Sandbox mode lets only the owner connect, the scopes asked for (plans_write
// only behind WAHOO_PLANS), the sign-in round trip, token refresh before expiry saving the new refresh token each time, the
// webhook (wrong or missing token refused, the workout read back from Wahoo and imported, a repeat changing nothing), a
// Strava copy of the same ride ending up as one workout, disconnect telling Wahoo and deleting the data, and no member
// details, Wahoo ids or tokens in the event log or the server's output.
//   cd api && node ../tests/wahoo.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {authorizeUrl, listFor, openFor, wahooAct} from "../api/devices.mjs";

const PORT = 8798, MOCK = 9918, API = "http://127.0.0.1:" + PORT, M = "http://127.0.0.1:" + MOCK;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fetch = async (u, o) => { try { return await globalThis.fetch(u, o); } catch(e){ if (!/closed|ECONNRESET|socket/i.test(String(e && e.cause && (e.cause.message || e.cause.code)))) throw e; await sleep(300); return globalThis.fetch(u, o); } };
const day = k => new Date(Date.now() - k * 864e5).toISOString().slice(0, 10);
const Y = day(1), Y3 = day(3);
const WAHOO_USER = 60462, HOOK = "hook-token-test-" + Date.now(), SECRET = "wahoo-secret-test";

/* ---------- 1. without a server: scopes, Sandbox/Production, workout mapping ---------- */
const keys = {WAHOO_CLIENT_ID: "wahoo-id", WAHOO_CLIENT_SECRET: SECRET};
const scopeOf = env => new URL(authorizeUrl(env, "wahoo", "https://x/cb", "st")).searchParams.get("scope");
ok(scopeOf({...keys, WAHOO_PLANS: "0"}) === "user_read workouts_read offline_data", "Wahoo asks for user_read, workouts_read and offline_data");
ok(scopeOf(keys) === "user_read workouts_read offline_data", "plans_write is off when WAHOO_PLANS isn't set");
ok(scopeOf({...keys, WAHOO_PLANS: "1"}) === "user_read workouts_read offline_data plans_write", "plans_write is added only when WAHOO_PLANS is 1");
ok(openFor({...keys, WAHOO_ENV: "sandbox"}, "wahoo", true) && !openFor({...keys, WAHOO_ENV: "sandbox"}, "wahoo", false), "Sandbox: the owner can connect Wahoo, other members can't");
ok(!openFor({...keys}, "wahoo", false), "no WAHOO_ENV counts as Sandbox");
ok(openFor({...keys, WAHOO_ENV: "production"}, "wahoo", false), "Production: every member can connect Wahoo");
ok(!openFor({WAHOO_ENV: "production"}, "wahoo", true), "no keys: Wahoo stays hidden even in Production");
ok(listFor({...keys, WAHOO_ENV: "sandbox"}, [], false).find(d => d.id === "wahoo").available === false, "the app's device list follows the Sandbox switch");
const ride = wahooAct({id: 1, starts: "2026-12-05T13:00:00.000Z", name: "Lunch ride", workout_type_id: 15, minutes: 61,
  workout_summary: {duration_active_accum: "3600.00", distance_accum: "24945.00", calories_accum: "700.00", heart_rate_avg: "141.4", ascent_accum: "200.00"}}, "America/New_York");
ok(ride && ride.type === "bike" && ride.date === "2026-12-05" && ride.start_local === "2026-12-05T08:00" && ride.minutes === 60 && ride.mi === 15.5 && ride.avg_hr === 141 && ride.elev_ft === 656, "a Wahoo road ride maps to a 15.5 mi, 60 min bike workout at local time " + JSON.stringify(ride));
ok(wahooAct({id: 2, starts: "2026-12-05T13:00:00.000Z", workout_type_id: 5, minutes: 30}, "UTC").type === "run" && wahooAct({id: 3, starts: "2026-12-05T13:00:00.000Z", workout_type_id: 28, minutes: 30}, "UTC").type === "other", "treadmill is a run; skiing is not a lift");

/* ---------- 2. a local API against a fake Wahoo ---------- */
const hits = [], refreshSent = [];
let tokN = 1;
const workout = (id, starts, type, sum) => ({id, starts, minutes: 60, name: "Morning ride", plan_id: null, workout_token: "t", workout_type_id: type, workout_summary: sum, created_at: starts, updated_at: starts});
const SUM = {id: 8297, duration_active_accum: "3600.00", distance_accum: "24945.00", calories_accum: "700.00", heart_rate_avg: "140.0", ascent_accum: "150.00"};
const mock = http.createServer((req, res) => {
  let raw = ""; req.on("data", c => raw += c); req.on("end", () => {
    const u = req.url.split("?")[0], send = (code, b) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(b === undefined ? "" : JSON.stringify(b)); };
    hits.push(req.method + " " + u + " " + (req.headers.authorization || ""));
    if (u === "/wahoo/oauth/token"){
      const p = new URLSearchParams(raw);
      if (p.get("client_secret") !== SECRET) return send(401, {error: "invalid_client"});
      if (p.get("grant_type") === "refresh_token") refreshSent.push(p.get("refresh_token"));
      const n = tokN++; return send(200, {access_token: "w-tok-" + n, refresh_token: "w-r-" + n, expires_in: 7200, token_type: "bearer"});
    }
    if (!/^Bearer w-tok-\d+$/.test(req.headers.authorization || "")) return send(401, {});
    if (u === "/wahoo/v1/user") return send(200, {id: WAHOO_USER, first: "Pat", email: "pat@example.org"});
    if (u === "/wahoo/v1/workouts") return send(200, {workouts: [workout(111, Y3 + "T12:00:00.000Z", 1, {...SUM, distance_accum: "8046.70", duration_active_accum: "2700.00"})], total: 1, page: 1, per_page: 30});
    if (u === "/wahoo/v1/workouts/56519") return send(200, workout(56519, Y + "T13:00:00.000Z", 15, null));
    if (u === "/wahoo/v1/workouts/56519/workout_summary") return send(200, SUM);
    if (u === "/wahoo/v1/permissions" && req.method === "DELETE") return send(204);
    send(404, {});
  });
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "wahoo-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const vars = {TOKEN_KEY: randomBytes(36).toString("base64url"), WAHOO_CLIENT_ID: "wahoo-id", WAHOO_CLIENT_SECRET: SECRET, WAHOO_WEBHOOK_TOKEN: HOOK, WAHOO_BASE: M + "/wahoo", WAHOO_ENV: "sandbox", WAHOO_PLANS: "0"};
let out = "";
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, ...Object.entries(vars).flatMap(([k, v]) => ["--var", k + ":" + v])], {stdio: ["ignore", "pipe", "pipe"], detached: true});
dev.stdout.on("data", c => out += c); dev.stderr.on("data", c => out += c);
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
const H = token => ({"Content-Type": "application/json", Origin: "http://localhost:8000", Authorization: "Bearer " + token});
const hook = b => fetch(API + "/api/wahoo/webhook", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(b)});
const payload = (token, user = WAHOO_USER) => ({event_type: "workout_summary", webhook_token: token, user: {id: user},
  workout_summary: {...SUM, file: {url: "https://cdn.example/x.fit"}, workout: {id: 56519, starts: Y + "T13:00:00.000Z", minutes: 60, name: "Morning ride", workout_type_id: 15}}});
const waitFor = async (q, n = 30) => { for (let i = 0; i < n; i++){ const r = sql(q); if (r.length) return r; await sleep(500); } return []; };
const ownerEmail = "owner-" + Date.now() + "@mileset-test.dev";

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const signup = async email => (await (await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email, password: "wahoo-test-123", name: "Pat", agree: true})})).json()).token;
  const owner = await signup(ownerEmail), member = await signup("member-" + Date.now() + "@example.com");
  ok(!!owner && !!member, "signed up a throwaway owner and member");
  const uid = sql(`SELECT id FROM users WHERE email = '${ownerEmail}'`)[0].id;

  // Sandbox: only the owner
  const avail = async t => ((await (await fetch(API + "/api/me", {headers: H(t)})).json()).devices || []).find(d => d.id === "wahoo");
  ok((await avail(owner)).available === true, "Sandbox: Wahoo shows Connect on the owner's account");
  ok((await avail(member)).available === false, "Sandbox: other members still see Coming soon");
  ok((await fetch(API + "/api/device/wahoo/start", {method: "POST", headers: H(member)})).status === 503, "Sandbox: another member can't start a Wahoo sign-in");

  // connect
  const s = await (await fetch(API + "/api/device/wahoo/start", {method: "POST", headers: H(owner)})).json();
  const url = new URL(s.url || "http://x/"), st = url.searchParams.get("state");
  ok(url.pathname === "/wahoo/oauth/authorize" && url.searchParams.get("client_id") === "wahoo-id" && url.searchParams.get("response_type") === "code" && url.searchParams.get("scope") === "user_read workouts_read offline_data" && /\/api\/device\/wahoo\/callback$/.test(url.searchParams.get("redirect_uri") || "") && st, "connect: Wahoo's sign-in page with our redirect, the three scopes and a state");
  const cb = await fetch(API + "/api/device/wahoo/callback?state=" + st + "&code=c", {redirect: "manual"});
  ok(cb.status === 302 && /device=wahoo&r=connected/.test(cb.headers.get("location") || ""), "connect: the callback sends the member back connected");
  const link = (await waitFor(`SELECT * FROM device_links WHERE user_id = '${uid}' AND provider = 'wahoo'`))[0];
  ok(link && link.ext_user_id === String(WAHOO_USER) && /^enc1:/.test(link.access_token) && /^enc1:/.test(link.refresh_token) && link.expires_at > Date.now() / 1000 + 7000, "connect: link saved with the Wahoo user id, tokens encrypted the same way as Strava and Garmin, expiry from expires_in " + JSON.stringify(link && {ext: link.ext_user_id === String(WAHOO_USER), sealed: /^enc1:/.test(link.access_token) && /^enc1:/.test(link.refresh_token), expIn: link.expires_at - Math.floor(Date.now() / 1000)}));
  ok((await waitFor(`SELECT 1 FROM activities WHERE user_id = '${uid}' AND source = 'wahoo' AND ext_id = '111'`)).length === 1, "connect: the last 14 days come in (a run from 3 days ago)");
  const replay = await fetch(API + "/api/device/wahoo/callback?state=" + st + "&code=c", {redirect: "manual"});
  ok(/r=expired/.test(replay.headers.get("location") || ""), "connect: the same sign-in answer can't be used twice");

  // refresh before expiry, keeping the new refresh token each time
  sql(`UPDATE device_links SET expires_at = ${Math.floor(Date.now() / 1000) + 120} WHERE user_id = '${uid}' AND provider = 'wahoo'`);
  const sy1 = await fetch(API + "/api/device/wahoo/sync", {method: "POST", headers: H(owner)});
  ok(sy1.ok && refreshSent.length === 1 && refreshSent[0] === "w-r-1", "refresh: a token 2 minutes from expiry is refreshed before the call, with the first refresh token");
  const l2 = sql(`SELECT refresh_token, expires_at FROM device_links WHERE user_id = '${uid}' AND provider = 'wahoo'`)[0];
  ok(l2.refresh_token !== link.refresh_token && l2.expires_at > Date.now() / 1000 + 7000, "refresh: the new refresh token and expiry are saved");
  ok(hits.some(h => h === "GET /wahoo/v1/workouts Bearer w-tok-2"), "refresh: the sync uses the new access token");
  sql(`UPDATE device_links SET expires_at = ${Math.floor(Date.now() / 1000) + 60} WHERE user_id = '${uid}' AND provider = 'wahoo'`);
  await fetch(API + "/api/device/wahoo/sync", {method: "POST", headers: H(owner)});
  ok(refreshSent.length === 2 && refreshSent[1] === "w-r-2", "refresh: the next refresh sends the newest refresh token, not the used one");

  // a Strava copy of the ride that Wahoo will send: what the member typed on it should move over
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, cal, avg_hr, created, start_local, title) VALUES ('stv1', '${uid}', 'strava', 's-9', '${Y}', 'bike', 'Morning Ride', 15.4, 61, 690, 139, '${new Date().toISOString()}', '${Y}T08:02', 'Group ride')`);

  // webhook
  let r = await hook(payload("wrong-token"));
  ok(r.status === 403, "webhook: a wrong token is refused");
  r = await hook({...payload(""), webhook_token: undefined});
  ok(r.status === 403, "webhook: a missing token is refused");
  r = await fetch(API + "/api/wahoo/webhook", {method: "POST", headers: {"Content-Type": "application/json"}, body: "not json"});
  ok(r.status === 403, "webhook: a post that isn't JSON is refused");
  await sleep(1500);
  ok(!sql(`SELECT 1 FROM activities WHERE source = 'wahoo' AND ext_id = '56519'`).length && !hits.some(h => /56519/.test(h)), "webhook: nothing is read or saved for a refused post");
  r = await hook(payload(HOOK, 999));
  ok(r.status === 200, "webhook: a Wahoo user we don't know gets a 200 and nothing else");
  r = await hook(payload(HOOK));
  ok(r.status === 200, "webhook: the right token gets a 200");
  const got = await waitFor(`SELECT * FROM activities WHERE user_id = '${uid}' AND source = 'wahoo' AND ext_id = '56519'`);
  ok(got.length === 1 && got[0].type === "bike" && got[0].mi === 15.5 && got[0].minutes === 60 && got[0].cal === 700 && got[0].start_local === Y + "T08:00", "webhook: the workout is read back from Wahoo (summary pulled) and imported " + JSON.stringify(got[0] || {}));
  ok(hits.some(h => h.startsWith("GET /wahoo/v1/workouts/56519 ")) && hits.some(h => h.startsWith("GET /wahoo/v1/workouts/56519/workout_summary ")), "webhook: the numbers come from Wahoo's API, not from the post");

  // duplicates
  const rides = sql(`SELECT source, title FROM activities WHERE user_id = '${uid}' AND date = '${Y}' AND type = 'bike'`);
  ok(rides.length === 1 && rides[0].source === "wahoo", "duplicate: the ride that also came through Strava is one workout, not two " + JSON.stringify(rides));
  ok(rides[0] && rides[0].title === "Group ride", "duplicate: the name the member gave the Strava copy stays");
  await hook(payload(HOOK)); await sleep(3000);
  ok(sql(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${uid}' AND source = 'wahoo' AND ext_id = '56519'`)[0].n === 1, "duplicate: Wahoo sending the same workout again changes nothing");

  // disconnect
  const before = hits.length;
  ok((await fetch(API + "/api/device/wahoo/disconnect", {method: "POST", headers: H(owner)})).ok, "disconnect: answered");
  ok(hits.slice(before).some(h => /^DELETE \/wahoo\/v1\/permissions Bearer w-tok-\d+$/.test(h)), "disconnect: Wahoo is told to revoke access (DELETE /v1/permissions)");
  ok(!sql(`SELECT 1 FROM device_links WHERE user_id = '${uid}' AND provider = 'wahoo'`).length && !sql(`SELECT 1 FROM activities WHERE user_id = '${uid}' AND source = 'wahoo'`).length, "disconnect: the link and Wahoo's workouts are deleted");
  r = await hook(payload(HOOK)); await sleep(2000);
  ok(r.status === 200 && !sql(`SELECT 1 FROM activities WHERE source = 'wahoo'`).length, "disconnect: a later webhook for that Wahoo account saves nothing");

  // no member details in the logs
  const ev = sql("SELECT kind, detail FROM events WHERE kind LIKE 'wahoo%' OR detail LIKE 'wahoo%'");
  const blob = JSON.stringify(ev);
  ok(ev.some(e => e.kind === "wahoo_webhook" && e.detail === "1 new") && ev.some(e => e.detail === "bad token"), "events: the webhook logs plain outcomes " + blob);
  const leaks = [ownerEmail, "pat@example.org", String(WAHOO_USER), "w-tok-", "w-r-", HOOK, SECRET, uid];
  ok(!leaks.some(x => blob.includes(x)), "events: no email, Wahoo user id, member id, token or secret");
  ok(!leaks.filter(x => x !== uid).some(x => out.includes(x)), "server output: no email, Wahoo user id, token or secret");
} catch(e){ console.log("::error::" + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? "wahoo: " + failed + " check(s) failed" : "wahoo: all checks pass");
process.exit(failed ? 1 : 0);
