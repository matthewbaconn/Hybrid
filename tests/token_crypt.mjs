// Garmin/Strava/device tokens encrypted at rest (Dec 7 security audit). Runs its own local API with TOKEN_KEY set, against
// fake Strava, Garmin and Oura servers and a throwaway local database, so it never touches live data or the real services.
// Checks: a new connection stores only "enc1:" ciphertext (never the token), syncs and refreshes still send the real token
// to the provider, a token refresh stores new ciphertext, rows written before the key existed (plain text) keep working and
// are encrypted at their next refresh, a Garmin push carrying the member's own token is still recognised, and disconnecting
// still tells the provider with the real token. (Without TOKEN_KEY nothing changes: every other test runs that way.)
//   cd api && node ../tests/token_crypt.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";

const PORT = 8823, MOCK = 9923, API = "http://127.0.0.1:" + PORT, M = "http://127.0.0.1:" + MOCK;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fetch = async (u, o) => { try { return await globalThis.fetch(u, o); } catch(e){ if (!/closed|ECONNRESET|socket/i.test(String(e && e.cause && (e.cause.message || e.cause.code)))) throw e; await sleep(300); return globalThis.fetch(u, o); } };
const seen = [];   // {method, path, auth, refresh}
const nowS = () => Math.floor(Date.now() / 1000);
let stravaN = 0, garminN = 0;

const mock = http.createServer((req, res) => {
  let body = ""; req.on("data", c => body += c); req.on("end", () => {
    const u = req.url.split("?")[0], send = (code, b) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(JSON.stringify(b)); };
    let refresh = null; try { refresh = (JSON.parse(body || "{}").refresh_token) || null; } catch(e){ refresh = new URLSearchParams(body).get("refresh_token"); }
    seen.push({method: req.method, path: u, auth: req.headers.authorization || "", refresh});
    if (u === "/strava/oauth/token"){ stravaN++; return send(200, {access_token: "st-acc-" + stravaN, refresh_token: "st-ref-" + stravaN, expires_at: nowS() + 21600, athlete: {id: 4242, firstname: "Tok", lastname: "Test"}}); }
    if (u.startsWith("/strava/api/v3/athlete/activities")) return send(200, []);
    if (u.startsWith("/strava/api/v3/")) return send(200, {});
    if (u === "/garmin/token"){ garminN++; return send(200, {access_token: "g-acc-" + garminN, refresh_token: "g-ref-" + garminN, expires_in: 86400}); }
    if (u === "/garmin/wellness-api/rest/user/id") return send(200, {userId: "gu-tok-1"});
    if (u === "/garmin/wellness-api/rest/user/registration") return send(204, {});
    if (u.startsWith("/garmin/")) return send(200, []);
    if (u === "/oura/oauth/token") return send(200, {access_token: refresh ? "oura-tok-2" : "oura-tok", refresh_token: refresh ? "oura-r-2" : "oura-r", expires_in: 86400});
    if (u === "/oura/oauth/revoke") return send(200, {});
    if (u === "/oura/v2/usercollection/personal_info") return send(200, {id: "oura-tok-user"});
    if (u.startsWith("/oura/v2/usercollection/")) return send(200, {data: [], next_token: null});
    send(404, {});
  });
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "tok-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const vars = {TOKEN_KEY: randomBytes(36).toString("base64url"),   // a long random password, as set from a phone (hashed into the key)
  STRAVA_BASE: M + "/strava", STRAVA_CLIENT_ID: "st-id", STRAVA_CLIENT_SECRET: "st-secret",
  GARMIN_TOKEN_URL: M + "/garmin/token", GARMIN_API: M + "/garmin", GARMIN_CLIENT_ID: "g-id", GARMIN_CLIENT_SECRET: "g-secret",
  OURA_CLIENT_ID: "oura-id", OURA_CLIENT_SECRET: "oura-secret", OURA_BASE: M + "/oura"};
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, ...Object.entries(vars).flatMap(([k, v]) => ["--var", k + ":" + v])], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
const H = token => ({"Content-Type": "application/json", Origin: "http://localhost:8000", Authorization: "Bearer " + token});
const enc = v => typeof v === "string" && /^enc1:[A-Za-z0-9+/=]{20,}$/.test(v);
async function member(tag){
  const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"},
    body: JSON.stringify({email: "tok-" + tag + "-" + Date.now() + "@example.com", password: "token-test-123", name: "Tok", agree: true})});
  const {token} = await r.json(); const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id; return {token, uid};
}
const stateOf = async (token, path) => new URL((await (await fetch(API + path, {method: "POST", headers: H(token)})).json()).url).searchParams.get("state");
const waitFor = async f => { for (let i = 0; i < 40; i++){ if (f()) return true; await sleep(500); } return false; };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const A = await member("a");
  ok(!!A.token, "signed up a throwaway local member");

  // ---- Strava: connect, sync, refresh
  const sst = await stateOf(A.token, "/api/strava/start");
  const sc = await fetch(API + "/api/strava/callback?state=" + sst + "&code=c&scope=read,activity:read_all", {redirect: "manual"});
  ok(sc.status === 302 && /connected/.test(sc.headers.get("location") || ""), "Strava connects");
  let sl = sql(`SELECT access_token, refresh_token FROM strava_links WHERE user_id = '${A.uid}'`)[0] || {};
  ok(enc(sl.access_token) && enc(sl.refresh_token) && !/st-acc|st-ref/.test(JSON.stringify(sl)), "Strava tokens are stored encrypted, never in plain text");
  let r = await fetch(API + "/api/strava/sync", {method: "POST", headers: H(A.token)});
  ok(r.ok && seen.some(s => s.path.startsWith("/strava/api/v3/athlete/activities") && s.auth === "Bearer st-acc-1"), "a Strava sync sends Strava the real token (" + r.status + ")");
  sql(`UPDATE strava_links SET expires_at = 0, last_sync = NULL WHERE user_id = '${A.uid}'`);
  r = await fetch(API + "/api/strava/sync", {method: "POST", headers: H(A.token)});
  ok(r.ok && seen.some(s => s.path === "/strava/oauth/token" && s.refresh === "st-ref-1"), "an expired Strava token is refreshed with the real refresh token");
  ok(seen.some(s => s.path.startsWith("/strava/api/v3/athlete/activities") && s.auth === "Bearer st-acc-2"), "…and the new token is used");
  const sl2 = sql(`SELECT access_token, refresh_token FROM strava_links WHERE user_id = '${A.uid}'`)[0] || {};
  ok(enc(sl2.access_token) && enc(sl2.refresh_token) && sl2.access_token !== sl.access_token && !/st-acc|st-ref/.test(JSON.stringify(sl2)), "the refreshed Strava tokens are stored encrypted too");

  // ---- a member linked before the key existed (plain text row) keeps syncing, and is encrypted at the next refresh
  const B = await member("b");
  sql(`INSERT INTO strava_links (user_id, athlete_id, athlete_name, access_token, refresh_token, expires_at) VALUES ('${B.uid}', '777', 'Old', 'legacy-acc', 'legacy-ref', ${nowS() + 3600})`);
  r = await fetch(API + "/api/strava/sync", {method: "POST", headers: H(B.token)});
  ok(r.ok && seen.some(s => s.path.startsWith("/strava/api/v3/athlete/activities") && s.auth === "Bearer legacy-acc"), "an existing member's plain-text Strava token still works (" + r.status + ")");
  sql(`UPDATE strava_links SET expires_at = 0, last_sync = NULL WHERE user_id = '${B.uid}'`);
  r = await fetch(API + "/api/strava/sync", {method: "POST", headers: H(B.token)});
  const bl = sql(`SELECT access_token, refresh_token FROM strava_links WHERE user_id = '${B.uid}'`)[0] || {};
  ok(r.ok && seen.some(s => s.path === "/strava/oauth/token" && s.refresh === "legacy-ref") && enc(bl.access_token) && enc(bl.refresh_token), "…and its next refresh stores it encrypted");

  // ---- Garmin: connect, a push carrying the member's own token, refresh at disconnect
  const gst = await stateOf(A.token, "/api/garmin/start");
  const gc = await fetch(API + "/api/garmin/callback?state=" + gst + "&code=c", {redirect: "manual"});
  ok(gc.status === 302 && /connected/.test(gc.headers.get("location") || ""), "Garmin connects");
  const gl = sql(`SELECT access_token, refresh_token FROM garmin_links WHERE user_id = '${A.uid}'`)[0] || {};
  ok(enc(gl.access_token) && enc(gl.refresh_token) && !/g-acc|g-ref/.test(JSON.stringify(gl)), "Garmin tokens are stored encrypted");
  const act = {userId: "gu-tok-1", userAccessToken: "g-acc-1", summaryId: "tok-run-1", activityId: 5150, activityType: "RUNNING", activityName: "Token run",
    startTimeInSeconds: nowS() - 7200, startTimeOffsetInSeconds: 0, durationInSeconds: 1800, distanceInMeters: 5000};
  r = await fetch(API + "/api/garmin/push", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({activities: [act]})});
  ok(r.ok && await waitFor(() => sql(`SELECT 1 FROM activities WHERE user_id = '${A.uid}' AND source = 'garmin' AND ext_id LIKE '%tok-run-1%' OR (user_id = '${A.uid}' AND source = 'garmin' AND name LIKE '%Token run%')`).length),
    "a Garmin push carrying the member's own token is still recognised and saved");
  sql(`UPDATE garmin_links SET expires_at = 0 WHERE user_id = '${A.uid}'`);
  r = await fetch(API + "/api/garmin/disconnect", {method: "POST", headers: H(A.token)});
  ok(r.ok && seen.some(s => s.path === "/garmin/token" && s.refresh === "g-ref-1"), "an expired Garmin token is refreshed with the real refresh token");
  ok(seen.some(s => s.method === "DELETE" && s.path === "/garmin/wellness-api/rest/user/registration" && s.auth === "Bearer g-acc-2"), "disconnecting tells Garmin with the real (new) token");
  ok(!sql(`SELECT 1 FROM garmin_links WHERE user_id = '${A.uid}'`).length, "…and the Garmin link is gone");

  // ---- Oura: connect, sync, refresh
  const ost = await stateOf(A.token, "/api/device/oura/start");
  const oc = await fetch(API + "/api/device/oura/callback?state=" + ost + "&code=c", {redirect: "manual"});
  ok(oc.status === 302 && /connected/.test(oc.headers.get("location") || ""), "Oura connects");
  const ol = sql(`SELECT access_token, refresh_token FROM device_links WHERE user_id = '${A.uid}' AND provider = 'oura'`)[0] || {};
  ok(enc(ol.access_token) && enc(ol.refresh_token) && !/oura-tok|oura-r/.test(JSON.stringify(ol)), "Oura tokens are stored encrypted");
  ok(await waitFor(() => seen.some(s => s.path.startsWith("/oura/v2/usercollection/sleep") && s.auth === "Bearer oura-tok")), "the first Oura sync sends the real token");
  sql(`UPDATE device_links SET expires_at = 1 WHERE user_id = '${A.uid}' AND provider = 'oura'`);
  const n0 = seen.length;
  r = await fetch(API + "/api/device/oura/sync", {method: "POST", headers: H(A.token)});
  ok(r.ok && seen.slice(n0).some(s => s.path === "/oura/oauth/token" && s.refresh === "oura-r"), "an expired Oura token is refreshed with the real refresh token (" + r.status + ")");
  ok(seen.slice(n0).some(s => s.path.startsWith("/oura/v2/usercollection/") && s.auth === "Bearer oura-tok-2"), "…and the new token is used");
  const ol2 = sql(`SELECT access_token, refresh_token, status FROM device_links WHERE user_id = '${A.uid}' AND provider = 'oura'`)[0] || {};
  ok(enc(ol2.access_token) && enc(ol2.refresh_token) && ol2.status === "ok" && !/oura/.test(ol2.access_token + ol2.refresh_token), "the refreshed Oura tokens are stored encrypted");
  r = await fetch(API + "/api/device/oura/disconnect", {method: "POST", headers: H(A.token)});
  ok(r.ok && seen.some(s => s.path === "/oura/oauth/revoke") && !sql(`SELECT 1 FROM device_links WHERE user_id = '${A.uid}'`).length, "disconnecting Oura still tells Oura and removes the link");
} catch(e){ ok(false, "token encryption test crashed: " + (e && e.stack || e)); }
stop();
console.log(failed ? failed + " check(s) failed" : "token encryption: all checks pass");
process.exit(failed ? 1 : 0);
