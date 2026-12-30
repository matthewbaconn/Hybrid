// Forged Garmin push test, no secret set (Dec 3, 2026 security fix; the secret-set half is tests/garmin_push_auth.mjs). Garmin signs nothing, so /api/garmin/push can't tell Garmin from anyone
// else. Since that fix a record with a callbackURL is only a ping: the Worker asks Garmin's API for the member's data with
// the token it holds. Dec 6: our Garmin app pushes full data with no callbackURL, so such a record naming a linked member's
// opaque Garmin user id is stored as sent (Garmin data had stopped for everyone). Runs its own local API against a fake
// Garmin and a throwaway local database. Checks that
//   - a push naming a linked member is stored with no call to Garmin; a ping's data is fetched from Garmin with our own token
//   - a push naming nobody who linked Garmin costs no call to Garmin and writes nothing
//   - a callbackURL is followed only on Garmin's API host and a summary path (another host never gets a request)
//   - a flood of forged pings is throttled per member, every one still answers 200 so Garmin is never made to retry
//   - bad JSON is 400 and an oversize post is 413; only a forger ever sees those
//   - made-up user ids that are JavaScript property names (__proto__, constructor, prototype) change nothing for anyone
//   - a record with the member's own userAccessToken is stored as before; old callback windows and forged deregistrations are limited
//   - every pull Garmin refuses (a token-less one too) is a failed push; a ping the limit turns away is logged; a late ping's window is kept with Garmin's token for up to 7 days
//   cd api && node ../tests/garmin_ping.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";

const PORT = 8797, MOCK = 9917, EVIL = 9918, API = "http://127.0.0.1:" + PORT, SECRET = "test-secret-0123456789abcdef";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const seen = [];      // every request our fake Garmin got: {method, path, auth}
const evil = [];      // every request the attacker's own server got
let refuse = "";      // section 10 only: "notoken" or "all"
const nowS = Math.floor(Date.now() / 1000);
const REAL = {summaryId: "real-1", activityType: "RUNNING", activityName: "Real Garmin run", startTimeInSeconds: nowS - 3600, startTimeOffsetInSeconds: 0, durationInSeconds: 1800, distanceInMeters: 5000};
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"); seen.push({method: req.method, path: u.pathname, q: u.search, auth: req.headers.authorization || ""});
  res.setHeader("Content-Type", "application/json");
  // section 10: like real Garmin, refuse (400) a pull without a one-time pull token; "all" refuses every pull
  if (refuse && u.pathname.startsWith("/wellness-api/rest/") && u.pathname !== "/wellness-api/rest/user/id" && (refuse === "all" || !u.searchParams.get("token"))){ res.statusCode = 400; return res.end("{}"); }
  if (u.pathname === "/wellness-api/rest/activities") return res.end(JSON.stringify([REAL]));
  if (u.pathname.startsWith("/wellness-api/rest/")) return res.end("[]");
  res.statusCode = 404; res.end("{}");
}).listen(MOCK, "127.0.0.1");
const evilSrv = http.createServer((req, res) => { evil.push(req.url); res.end("[]"); }).listen(EVIL, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "gpa-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
freshDb(dir);
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "GARMIN_API:http://127.0.0.1:" + MOCK], {stdio: "ignore", detached: true});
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
  // Later sections each use their own freshly linked member, so none of them has to wait a minute for g-real's
  // per-member limit to reset (this test used to sleep about 3 minutes, pushing PR checks past their time limit).
  const linkFresh = async n => {
    const email = "gpa-fresh" + n + "-" + Date.now() + "@mileset-test.dev";
    await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"},
      body: JSON.stringify({email, password: "Garmin-push-test-123!", name: "Gpa" + n, agree: true, adult: true})});
    const id = sql("SELECT id FROM users WHERE email = '" + email + "'")[0].id;
    sql(`INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${id}', 'g-real${n}', 'tok-real${n}', 'r', ${far}, '${today}')`);
    return "g-real" + n;
  };
  const g6 = await linkFresh(6), g7 = await linkFresh(7), g9 = await linkFresh(9), g10 = await linkFresh(10);
  ok(sql("SELECT COUNT(*) AS n FROM garmin_links WHERE garmin_user_id IN ('" + [g6, g7, g9, g10].join("','") + "')")[0].n === 4, "four more throwaway members linked Garmin");

  // 1. Dec 6: our Garmin app is set to PUSH, so a record with no callbackURL that names a linked member's (opaque) Garmin
  // user id is stored as sent, with no call to Garmin; a ping (a record with a callbackURL) still pulls with our own token
  const forged = {activities: [{userId: "g-real", summaryId: "forged-1", activityType: "RUNNING", activityName: "FORGED", startTimeInSeconds: nowS - 600, startTimeOffsetInSeconds: 0, durationInSeconds: 3600, distanceInMeters: 99999, userAccessToken: "made-up"},
      {userId: "g-real", summaryId: "old-1", activityType: "RUNNING", startTimeInSeconds: nowS - 90 * 86400, durationInSeconds: 600},
      {userId: "g-real", summaryId: "huge-1", activityType: "RUNNING", startTimeInSeconds: 1e15, durationInSeconds: 600},
      {userId: "g-real", activityType: "RUNNING", activityName: "NOID", startTimeInSeconds: nowS - 600, durationInSeconds: 600}],
    dailies: [{userId: "g-real", calendarDate: today, steps: 77777, restingHeartRateInBeatsPerMinute: 99},
      {userId: "g-real", calendarDate: "2020-01-01", steps: 55555}, {userId: "g-real", calendarDate: "not-a-date", steps: 44444}]};
  ok((await post(forged)).status === 200, "a push answers 200 (Garmin never retries it)");
  await sleep(3000);
  ok(acts().some(a => a.ext_id === "forged-1"), "a pushed activity naming a linked member's Garmin id is stored as sent");
  ok(sql(`SELECT COUNT(*) AS n FROM health_daily WHERE user_id = '${uid}' AND steps = 77777`)[0].n === 1, "…and so are its daily numbers");
  ok(pulls().length === 0, "…with no call to Garmin");
  ok(!acts().some(a => ["old-1", "huge-1"].includes(a.ext_id) || a.name === "NOID"), "a pushed activity that's 90 days old, far in the future or has no summaryId is NOT stored");
  ok(sql(`SELECT COUNT(*) AS n FROM health_daily WHERE user_id = '${uid}' AND steps IN (55555, 44444)`)[0].n === 0, "…nor a day from 2020 or with no real date");
  const t1 = nowS - 900;
  await post({activities: [{userId: "g-real", callbackURL: "http://127.0.0.1:" + MOCK + "/wellness-api/rest/activities?uploadStartTimeInSeconds=" + t1 + "&uploadEndTimeInSeconds=" + (t1 + 600) + "&token=T1"}]});
  await sleep(2500);
  ok(acts().some(a => a.ext_id === "real-1" && a.name === "Real Garmin run"), "a ping's data, fetched from Garmin, WAS stored");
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
  // 3b. Garmin's own pull token (Dec 4, incident fail-garmin_push): Garmin refuses a ping's pull without the "token" in its
  // callbackURL, so that one parameter is kept; a token with odd characters is dropped like any other extra
  const b3b = seen.length;
  await post({activityDetails: [{userId: "g-real", callbackURL: "http://127.0.0.1:" + MOCK + "/wellness-api/rest/activityDetails?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600) + "&token=CPT-pull_123.abc"}],
    manuallyUpdatedActivities: [{userId: "g-real", callbackURL: "http://127.0.0.1:" + MOCK + "/wellness-api/rest/manuallyUpdatedActivities?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600) + "&token=" + encodeURIComponent("x&userAccessToken=leak")}]});
  await sleep(3000);
  const ad = seen.slice(b3b).find(s => s.path === "/wellness-api/rest/activityDetails"), mu = seen.slice(b3b).find(s => s.path === "/wellness-api/rest/manuallyUpdatedActivities");
  ok(!!ad && ad.q === "?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600) + "&token=CPT-pull_123.abc", "Garmin's pull token in a callbackURL is passed back to Garmin (" + (ad ? ad.q : "none") + ")");
  ok(!!mu && mu.q === "?uploadStartTimeInSeconds=" + ts + "&uploadEndTimeInSeconds=" + (ts + 600), "a pull token with odd characters is dropped (" + (mu ? mu.q : "none") + ")");

  // 4. a flood is throttled per member and still answers 200 every time
  const b4 = pulls("activities").length, codes = [];
  for (let i = 0; i < 30; i++) codes.push((await post({activities: [{userId: "g-real", summaryId: "f" + i, callbackURL: ""}]})).status);
  await sleep(3000);
  ok(codes.every(c => c === 200), "30 forged pings in a row all answered 200");
  ok(pulls("activities").length - b4 <= 20, "…but cost Garmin at most " + (pulls("activities").length - b4) + " calls (limit 10 a minute per member; 20 if the flood straddles a minute boundary)");
  // Dec 6: what the limit turned away is not silent: one failure per post, counts only
  // Every ping that didn't reach Garmin is one logged failure: 30 minus the calls made (10, or 11 to 20 when the flood
  // straddles a minute boundary; a fixed ">= 15" failed on Dec 8 when 19 calls went through and 11 were turned away).
  const made = pulls("activities").length - b4, dropped = sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_push' AND ok = 0 AND detail = 'rate limited, dropped 1'")[0].n;
  ok(made <= 20 && dropped >= 30 - made, "…and every ping the limit turned away is logged as a failure (rate limited, dropped " + dropped + " of " + (30 - made) + ")");

  // 4b. Dec 24: Garmin sends one day per post, so a watch that hadn't synced for two weeks posts 14 days at once. All are kept
  const g11 = await linkFresh(11), day = i => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
  for (let i = 1; i <= 14; i++) await post({dailies: [{userId: g11, calendarDate: day(i), steps: 5000 + i, restingHeartRateInBeatsPerMinute: 50}]});
  await sleep(3000);
  const kept = sql("SELECT COUNT(*) AS n FROM health_daily WHERE source = 'garmin' AND user_id = (SELECT user_id FROM garmin_links WHERE garmin_user_id = '" + g11 + "')")[0].n;
  ok(kept === 14, "14 days pushed one after another are all stored (" + kept + ")");

  // 5. bad input
  ok((await post(null, "", "{not json")).status === 400, "bad JSON answers 400");
  ok((await post(null, "", "[1,2]")).status === 200, "a JSON list answers 200 and is ignored");
  ok((await post(null, "", " ".repeat(8_100_000))).status === 413, "an oversize post answers 413");
  ok((await fetch(API + "/api/garmin/push")).status === 200, "a GET (Garmin's check that the address is alive) answers 200");

  // 6. prototype pollution (reviewer's PoC): a made-up user id that is a JavaScript property name must change nothing for anyone
  const evs0 = sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_push' AND ok = 0")[0].n;
  const W = "http://127.0.0.1:" + MOCK + "/wellness-api/rest/", t6 = Math.floor(Date.now() / 1000) - 600, win = "?uploadStartTimeInSeconds=" + t6 + "&uploadEndTimeInSeconds=" + (t6 + 300);
  for (const bad of ["__proto__", "constructor", "prototype"]) await post({activities: [{userId: bad, callbackURL: W + "activities" + win}], sleeps: [{userId: bad, callbackURL: W + "sleeps" + win}]});
  await sleep(2500);
  const b6 = pulls("activities").length;
  await post({activities: [{userId: g6, callbackURL: ""}], sleeps: [{userId: g6, callbackURL: ""}]}); await sleep(3000);
  ok(pulls("activities").length === b6 + 1, "after posts naming __proto__, constructor and prototype, a ping for a real member still pulls normally");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_push' AND ok = 0")[0].n === evs0, "…and no pull failed (no TypeError in the event log)");
  ok(!seen.some(s => s.q.includes("uploadStartTimeInSeconds=" + t6)), "…and no call was made on the attacker's window");

  // 7. a callback window that ended long ago is ignored (the normal window is used)
  const old7 = Math.floor(Date.now() / 1000) - 20000, b7 = seen.length;
  await post({activities: [{userId: g7, callbackURL: W + "activities?uploadStartTimeInSeconds=" + old7 + "&uploadEndTimeInSeconds=" + (old7 + 600)}]}); await sleep(2500);
  ok(seen.slice(b7).some(s => s.path === "/wellness-api/rest/activities" && !s.q.includes("uploadStartTimeInSeconds=" + old7)), "a callbackURL window that ended over 2 hours ago is not followed");

  // 8. before the secret is set: a record carrying the member's own Garmin access token is stored as a real push; a ping (it has a callbackURL) with a wrong token is only a ping
  const rec = (id, tok) => ({activities: [{userId: "g-real", userAccessToken: tok, callbackURL: "", summaryId: id, activityType: "RUNNING", activityName: "Token run", startTimeInSeconds: nowS - 400, startTimeOffsetInSeconds: 0, durationInSeconds: 1200, distanceInMeters: 3000}]});
  await post(rec("tok-wrong", "not-the-token")); await sleep(2500);
  ok(!acts().some(a => a.ext_id === "tok-wrong"), "a record with the wrong userAccessToken is not stored");
  const b8 = seen.length;
  await post(rec("tok-right", "tok-real")); await sleep(2500);
  ok(acts().some(a => a.ext_id === "tok-right") && seen.length === b8, "a record with the member's own userAccessToken is stored, with no call to Garmin");

  // 9. forged deregistrations are throttled like every other ping
  const b9 = seen.filter(s => s.path === "/wellness-api/rest/user/id").length, c9 = [];
  for (let i = 0; i < 30; i++) c9.push((await post({deregistrations: [{userId: g9}]})).status);
  await sleep(3000);
  ok(c9.every(c => c === 200) && seen.filter(s => s.path === "/wellness-api/rest/user/id").length - b9 <= 20, "30 forged deregistrations all answer 200 and cost Garmin at most " + (seen.filter(s => s.path === "/wellness-api/rest/user/id").length - b9) + " checks");

  // 10. Dec 5 (incident fail-garmin_push, follow-up): Garmin refuses a pull without its one-time token. That refusal is
  // noted as "missing token"; since Dec 6 it counts as a failed push like every other refused pull (it used to be logged
  // as ok, which cleared the Garmin alert while data was still not arriving). A late ping's window is followed with its
  // token for up to 7 days instead of falling back to a token-less default window
  const fails = () => sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'garmin_push' AND ok = 0")[0].n;
  const ev = d => sql("SELECT ok FROM events WHERE kind = 'garmin_push' AND detail = '" + d + "' ORDER BY ts DESC LIMIT 1")[0];
  refuse = "notoken"; const f10 = fails();
  await post({hrv: [{userId: g10, callbackURL: ""}]}); await sleep(2500);
  ok(ev("pull hrv 400 missing token") && ev("pull hrv 400 missing token").ok === 0 && fails() === f10 + 1, "a token-less pull Garmin refuses is noted as missing token and counts as a failed push");
  const t10 = Math.floor(Date.now() / 1000) - 3000;
  refuse = "all";
  await post({sleeps: [{userId: g10, callbackURL: W + "sleeps?uploadStartTimeInSeconds=" + t10 + "&uploadEndTimeInSeconds=" + (t10 + 600) + "&token=T10"}]}); await sleep(2500);
  ok(ev("pull sleeps 400") && ev("pull sleeps 400").ok === 0 && fails() === f10 + 2, "a refused pull that carried Garmin's token still counts as a failed push");
  refuse = "notoken";
  const old10 = Math.floor(Date.now() / 1000) - 3 * 86400, b10 = seen.length;
  await post({dailies: [{userId: g10, callbackURL: W + "dailies?uploadStartTimeInSeconds=" + old10 + "&uploadEndTimeInSeconds=" + (old10 + 600) + "&token=T10old"}]}); await sleep(2500);
  const d10 = seen.slice(b10).find(s => s.path === "/wellness-api/rest/dailies");
  ok(!!d10 && d10.q === "?uploadStartTimeInSeconds=" + old10 + "&uploadEndTimeInSeconds=" + (old10 + 600) + "&token=T10old" && fails() === f10 + 2, "a 3-day-old window that carries Garmin's token is followed with it (" + (d10 ? d10.q : "none") + ")");
  const old10b = Math.floor(Date.now() / 1000) - 8 * 86400, b10b = seen.length;
  await post({activities: [{userId: g10, callbackURL: W + "activities?uploadStartTimeInSeconds=" + old10b + "&uploadEndTimeInSeconds=" + (old10b + 600) + "&token=T10week"}]}); await sleep(2500);
  ok(!seen.slice(b10b).some(s => s.q.includes("uploadStartTimeInSeconds=" + old10b)), "a window over 7 days old is not followed, even with a token");
  refuse = "";
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " garmin ping check(s) failed" : "garmin ping: all checks pass");
process.exit(failed ? 1 : 0);
