// Watch workouts check themselves off, the daily push budget, the new member pushes and iPhone notifications (Dec 11, 2026).
// Part 1 (pure, no server): the budget helper (3 a day since Dec 18, quiet hours, ranks), the copy of the new pushes, and the APNs
// request builder (a fake key made here with WebCrypto: JWT shape and signature, URL, headers, body, dead-token removal
// with a stubbed fetch). Part 2: its own local API on a throwaway local database, with a stand-in Apple server, so it
// never touches live data or sends a real notification. Checks: a synced run matching today's planned run gets a done
// row and a done_auto row; unticking it is not undone by the next cron; a non-matching activity adds nothing; test
// accounts are skipped; checked_off leaves server check-offs out while trained still counts them; the iOS token routes;
// the settings toggles; the evening reminder, the comeback line, the logged push and the 3-a-day cap (Dec 18), the lunch photo nudge and the stats line.
//   cd api && node ../tests/watch_autodone.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {d1exec} from "./d1_local.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import "../units.js";
import "../plan.js";
import { budgetCheck, pendingKinds, isQuiet, quietWindow, sessionPhrase, eveningCopy, recapCopy, comebackLine, loggedCopy, openSessions, foodNudge, statsLine, joinDay, MAX_PER_DAY } from "../api/member_push.mjs";
import { providerToken, apnsRequest, sendApns, deadToken, resetApnsCache, JWT_TTL_MS } from "../api/apns.mjs";
const HP = globalThis.HP;

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

/* ---------------- Part 1: pure functions ---------------- */
ok(joinDay("2026-12-21T21:30:00.000Z", "Australia/Hobart") === "2026-12-22" && joinDay("2026-12-23 01:20:17", "America/New_York") === "2026-12-22" && joinDay("2026-12-22T12:00:00.000Z", "Europe/London") === "2026-12-22" && joinDay("", "Europe/London") === "", "the day a member joined is read where they live, not in UTC");
const st = {morning: "07:00", bedtime: "21:30"};
ok(budgetCheck({kind: "evening", hm: "18:00", st, sent: []}).ok, "budget: first push of the day goes");
ok(budgetCheck({kind: "evening", hm: "18:00", st, sent: ["morning"]}).ok, "budget: second push goes");
ok(MAX_PER_DAY === 3 && budgetCheck({kind: "bed", hm: "21:30", st, sent: ["morning", "evening"]}).ok, "budget: a third push in a day goes (Dec 18: 3 a day)");
ok(budgetCheck({kind: "bed", hm: "21:30", st, sent: ["morning", "food", "evening"]}).why === "full", "budget: a fourth push in a day is held");
// Dec 18: the lunch photo nudge and the stats line
ok(foodNudge({eatenToday: false}) && /photo of your plate/.test(foodNudge({eatenToday: false}).body), "food: nothing logged today, the photo nudge");
ok(foodNudge({eatenToday: true}) === null, "food: something logged today, nothing");
ok(foodNudge({eatenToday: false, foodNudges3d: 3, eaten3d: false}) === null && !!foodNudge({eatenToday: false, foodNudges3d: 3, eaten3d: true}), "food: three ignored days in a row and it goes quiet, until they log again");
{ const wed = "2026-12-16", A = (date, minutes, type = "easy") => ({date, minutes, type});
  const s1 = statsLine([A("2026-12-07", 40), A("2026-12-09", 40), A("2026-12-14", 50), A("2026-12-16", 50)], wed);
  ok(s1 && s1.pct === 25 && s1.title === "Training up 25% this week" && /1 h 40 min so far, vs 1 h 20 min by now last week/.test(s1.body), "stats: 100 min vs 80 min by Wednesday is up 25% (" + (s1 && s1.title) + ")");
  ok(statsLine([A("2026-12-07", 40), A("2026-12-09", 40), A("2026-12-10", 90), A("2026-12-14", 50), A("2026-12-16", 50)], wed).pct === 25, "stats: last week's Thursday isn't counted against this Wednesday");
  ok(statsLine([A("2026-12-07", 40), A("2026-12-09", 40), A("2026-12-14", 50), A("2026-12-16", 50), A("2026-12-16", 48)], wed).pct === 25, "stats: a Garmin and Strava copy of one workout counts once");
  ok(statsLine([A("2026-12-07", 40), A("2026-12-09", 40), A("2026-12-14", 45), A("2026-12-16", 45)], wed) === null, "stats: up under 20%, nothing");
  ok(statsLine([A("2026-12-07", 20), A("2026-12-14", 50), A("2026-12-16", 50)], wed) === null, "stats: under an hour last week, nothing");
  ok(statsLine([A("2026-12-07", 40), A("2026-12-08", 40), A("2026-12-14", 90)], "2026-12-15") === null, "stats: not before Wednesday"); }
ok(budgetCheck({kind: "morning", hm: "09:00", st, sent: ["morning"]}).why === "repeat", "budget: never the same kind twice a day");
ok(budgetCheck({kind: "stress", hm: "22:05", st, sent: []}).why === "quiet", "budget: nothing at 22:05");
ok(budgetCheck({kind: "stress", hm: "06:59", st, sent: []}).why === "quiet", "budget: nothing at 06:59");
ok(budgetCheck({kind: "stress", hm: "07:00", st, sent: []}).ok, "budget: 07:00 is open");
ok(budgetCheck({kind: "morning", hm: "04:30", st: {morning: "04:30", bedtime: "21:30"}, sent: []}).ok, "budget: an early riser's own 04:30 morning push still goes");
ok(isQuiet("04:29", {morning: "04:30"}) && !isQuiet("04:30", {morning: "04:30"}), "quiet hours end at the member's own earlier morning time");
ok(quietWindow({bedtime: "23:00"}).from === "23:15" && !isQuiet("23:05", {bedtime: "23:00"}), "a 23:00 bedtime reminder still goes");
ok(quietWindow({bedtime: "21:30"}).from === "22:00" && quietWindow({}).to === "07:00", "default quiet hours 22:00-07:00");
// priority: when one slot is left, a lower-ranked push gives way to a higher one still due today
let pend = pendingKinds("15:00", {...st}, ["morning"], "Tue");
ok(pend.includes("evening") && !pend.includes("morning"), "pending at 15:00 after the morning push: the evening reminder (" + pend + ")");
ok(budgetCheck({kind: "first", hm: "15:00", st, sent: ["morning", "food"], pending: pend}).why === "reserved", "priority: the first-workout nudge gives the last slot to the evening reminder");
ok(budgetCheck({kind: "bed", hm: "15:00", st, sent: ["stress", "food"], pending: pend}).why === "reserved", "priority: bedtime gives way to the evening reminder");
ok(budgetCheck({kind: "logged", hm: "15:00", st, sent: ["morning"], pending: pend}).ok, "priority: logged outranks the evening reminder");
ok(budgetCheck({kind: "first", hm: "15:00", st, sent: [], pending: pend}).ok, "priority: with slots free the nudge goes");
ok(budgetCheck({kind: "first", hm: "06:30", st: {morning: "06:00"}, sent: ["gquiet"], pending: ["morning", "evening"]}).why === "reserved", "priority: two higher pushes still due take the last two slots");
pend = pendingKinds("06:30", {morning: "07:00"}, [], "Tue");
ok(pend.includes("morning"), "pending before the morning push: morning");
ok(budgetCheck({kind: "stress", hm: "07:00", st: {morning: "08:00"}, sent: ["gquiet"], pending: pendingKinds("07:00", {morning: "08:00"}, ["gquiet"], "Tue")}).why === "reserved", "priority: a stress push gives the last slot to the morning push");
ok(pendingKinds("12:00", {n_recap: true}, [], "Sun").includes("recap") && !pendingKinds("12:00", {n_recap: true}, [], "Sun").includes("evening"), "Sunday: the recap replaces the evening reminder");
ok(pendingKinds("12:00", {n_recap: false, n_evening: true}, [], "Sun").includes("evening"), "Sunday with the recap off: the evening reminder");
ok(!pendingKinds("19:00", {}, [], "Tue").includes("evening"), "after 18:15 the evening reminder is no longer held a slot");

// copy, against a real plan
const mon0 = HP.mondayOf(day(0)), start = HP.addDays(mon0, -14);
const profile = {name: "T", goal: "half", start, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const T = day(0), plan = HP.applyAuto(HP.buildPlan(profile, T), [], T), s0 = HP.dayOf(plan, T).sessions[0];
ok(sessionPhrase({title: "Easy run · 3 mi"}) === "easy 3 mi run" && sessionPhrase({title: "Easy run · 3 mi"}, "metric") === "easy 4.8 km run", "session phrase: easy 3 mi run (metric: km)");
ok(sessionPhrase({title: "Strength · lower body · light"}) === "light lower body strength session", "session phrase: lifts");
let ev = eveningCopy(plan, [], T, new Set(), "imperial");
ok(ev && ev.title === "Still time today" && /^Your .+ is still open\.$/.test(ev.body) && ev.body.includes(sessionPhrase(s0)) && ev.url === "./#today", "evening copy: " + (ev && ev.title + " / " + ev.body));
const run = {id: "r1", date: T, type: "run", mi: 4.2, minutes: 38};
const runOnly = HP.dayOf(plan, T).sessions.length === 1;
ev = eveningCopy(plan, [run], T, new Set(), "imperial");
ok(runOnly ? ev === null : ev && !ev.body.includes(sessionPhrase(s0)), "evening copy: a matched synced run counts as done");
ok(eveningCopy(plan, [], T, new Set(HP.dayOf(plan, T).sessions.map((x, i) => T + "-" + i)), "imperial") === null, "evening copy: nothing when every session has a done row");
const paused = HP.applyAuto(HP.buildPlan({...profile, pauses: [{from: T, to: T}]}, T), [], T);
ok(eveningCopy(paused, [], T, new Set(), "imperial") === null, "evening copy: nothing on a paused day");
const later = HP.applyAuto(HP.buildPlan({...profile, startOn: day(3)}, T), [], T);
ok(eveningCopy(later, [], T, new Set(), "imperial") === null, "evening copy: nothing before the member's Day 1");
ok(comebackLine(plan, [], T, new Set()) === "Yesterday got away.", "comeback: yesterday's planned run missed");
const yOnly = HP.dayOf(plan, day(-1)).sessions.length === 1;  // on a run + lift day the lift is still open, so the line stays
ok(yOnly ? comebackLine(plan, [{...run, date: day(-1)}], T, new Set()) === "" : comebackLine(plan, [{...run, date: day(-1)}], T, new Set(HP.dayOf(plan, day(-1)).sessions.map((x, i) => /run/i.test(x.title || "") ? "" : day(-1) + "-" + i))) === "", "comeback: nothing when yesterday's run synced");
ok(comebackLine(plan, [], T, new Set(), T) === "", "comeback: nothing for a member who joined today");
// Today's word follows today's planned session (a long-run day says "long run"), so the check holds on every weekday.
const w0 = s0.type === "long" ? "long run" : "run";
const lg = loggedCopy(run, s0, T, T, "imperial");
ok(lg.title === HP.dayOf(plan, T).sessions[0].title.split(" · ")[0].replace(/\s+[\d.]+\s*mi\b.*$/, "") + " · 4.2 mi" && lg.body === "Checked off from your watch." && lg.url === "./#recap=r1", "logged copy: " + lg.title + " / " + lg.body + " -> " + lg.url);
void w0;
const yd = HP.addDays(T, -1), lgY = loggedCopy({...run, date: yd}, {type: "easy"}, yd, T, "imperial");
ok(lgY.body === HP.DAYF[HP.dow(yd)] + "'s run, checked off from your watch.", "logged copy, yesterday: " + lgY.body);
{ const lf = loggedCopy({...run, mi: 0, minutes: 50, type: "lift"}, {type: "lift", title: "Strength · full body"}, T, T);
  ok(lf.title === "Full body · 50 min" && lf.body === "Checked off from your watch. Add your weights.", "logged copy: lifts (" + lf.title + " / " + lf.body + ")"); }
ok(/ · 6\.8 km$/.test(loggedCopy(run, s0, T, T, "metric").title), "logged copy: metric");
const sun = HP.addDays(mon0, 6), rc = recapCopy(plan, [], sun, new Set([mon0 + "-0"]), "imperial");
ok(rc && /^Week · 1 of \d+ workouts done$/.test(rc.title) && /^Next week's key session: \w+'s .+\.$/.test(rc.body) && rc.url === "./#plan", "recap copy: " + (rc && rc.title + " / " + rc.body));
ok(/long \d+(\.\d)? mi run/.test(rc.body), "recap: the key session is next week's long run");
const rcNew = recapCopy(plan, [], sun, new Set(), "imperial", sun);
ok(rcNew && rcNew.planned <= HP.dayOf(plan, sun).sessions.length, "recap: days before the member joined are not counted");

// APNs: a fake .p8 made here, never a real key
const kp = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", kp.privateKey)).toString("base64");
const pem = "-----BEGIN PRIVATE KEY-----\n" + der.match(/.{1,64}/g).join("\n") + "\n-----END PRIVATE KEY-----";
const aenv = {APNS_KEY: pem, APNS_KEY_ID: "ABC123DEFG"};
resetApnsCache();
const t0 = Date.parse("2026-12-11T12:00:00Z"), jwt = await providerToken(aenv, t0);
const [h64, c64, s64] = jwt.split("."), dec = x => JSON.parse(Buffer.from(x, "base64url").toString());
ok(jwt.split(".").length === 3 && dec(h64).alg === "ES256" && dec(h64).kid === "ABC123DEFG", "JWT header {alg: ES256, kid}");
ok(dec(c64).iss === "64M99NJFKH" && dec(c64).iat === t0 / 1000 && Object.keys(dec(c64)).length === 2, "JWT claims {iss: team, iat}");
ok(await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, kp.publicKey, Buffer.from(s64, "base64url"), new TextEncoder().encode(h64 + "." + c64)), "JWT signature verifies (raw r||s, 64 bytes: " + Buffer.from(s64, "base64url").length + ")");
ok(await providerToken(aenv, t0 + 49 * 60e3) === jwt, "provider token is reused for 50 minutes");
ok(await providerToken(aenv, t0 + JWT_TTL_MS + 1000) !== jwt, "and made again after");
ok(await providerToken({...aenv, APNS_KEY: der}, t0 + JWT_TTL_MS + 1000) && true, "a key without the BEGIN/END lines works too");
const tok = "ab".repeat(32), msg = {title: "Workout checked off", body: "Nice 4.2 mi.", tag: "logged-x", url: "./#today"};
let rq = apnsRequest(aenv, {token: tok, env: "prod"}, msg, "J");
ok(rq.url === "https://api.push.apple.com/3/device/" + tok, "prod URL");
ok(apnsRequest(aenv, {token: tok, env: "dev"}, msg, "J").url === "https://api.sandbox.push.apple.com/3/device/" + tok, "dev tokens go to the sandbox");
ok(rq.init.method === "POST" && rq.init.headers.authorization === "bearer J" && rq.init.headers["apns-topic"] === "com.milesetapp.app" && rq.init.headers["apns-push-type"] === "alert" && rq.init.headers["apns-priority"] === "10", "headers: bearer token, topic, alert, priority 10");
const bd = JSON.parse(rq.init.body);
ok(bd.aps.alert.title === msg.title && bd.aps.alert.body === msg.body && bd.aps.sound === "default" && bd.aps["thread-id"] === "logged-x" && bd.url === "./#today", "body: {aps: {alert, sound, thread-id}, url}");
ok(rq.init.headers["apns-collapse-id"] === "logged-x" && apnsRequest(aenv, {token: tok, env: "prod"}, {...msg, tag: "run-a1", collapse: "run-2026-12-15T07:03"}, "J").init.headers["apns-collapse-id"] === "run-2026-12-15T07:03", "apns-collapse-id: the message's collapse id when it has one, else its tag (Dec 15)");
ok(apnsRequest({...aenv, APNS_TOPIC: "x.y"}, {token: tok, env: "prod"}, msg, "J").init.headers["apns-topic"] === "x.y", "APNS_TOPIC overrides the topic");
ok(deadToken(410, "") && deadToken(400, "BadDeviceToken") && deadToken(400, "Unregistered") && deadToken(400, "DeviceTokenNotForTopic") && !deadToken(400, "BadTopic") && !deadToken(500, ""), "which answers remove a token");
const calls = [], stub = async (url, init) => { calls.push({url, init}); const t = url.split("/").pop();
  return t.startsWith("41") ? new Response("", {status: 410}) : t.startsWith("40") ? new Response(JSON.stringify({reason: "BadDeviceToken"}), {status: 400}) : t.startsWith("50") ? new Response(JSON.stringify({reason: "InternalServerError"}), {status: 500}) : new Response("", {status: 200}); };
const rs = await sendApns(aenv, [{token: tok, env: "prod"}, {token: "41" + "0".repeat(62), env: "prod"}, {token: "40" + "0".repeat(62), env: "dev"}, {token: "50" + "0".repeat(62), env: "prod"}], msg, stub);
ok(rs.sent === 1 && rs.removed.length === 2 && rs.failed === 1 && calls.length === 4, "send: 1 sent, 410 and BadDeviceToken removed, a 500 kept (" + JSON.stringify(rs) + ")");
ok((await sendApns({}, [{token: tok}], msg, stub)).sent === 0 && calls.length === 4, "without the secrets: nothing sent, no request");

/* ---------------- Part 2: local API ---------------- */
const PORT = 8796, MOCK = 9916, API = "http://127.0.0.1:" + PORT;
const apple = [];   // stand-in APNs: records every request; tokens starting "41" are gone (410)
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => {
  const token = req.url.split("/").pop(); apple.push({token, path: req.url, headers: req.headers, body: (() => { try { return JSON.parse(b); } catch(e){ return {}; } })()});
  if (token.startsWith("41")){ res.writeHead(410, {"Content-Type": "application/json"}); res.end('{"reason":"Unregistered"}'); } else { res.writeHead(200); res.end(""); } }); }).listen(MOCK, "127.0.0.1");
// a time zone where it's about 11 am now (quiet hours never in the way, and before the 12:30 lunch photo nudge, which would add a
// second push to the evening member between :30 and :59 of every hour); the test's evening time and morning time are "now"
let off = 11 - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24;
const tz = off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off);
const localHm = () => new Intl.DateTimeFormat("en-GB", {timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false}).format(new Date());
const localDay = n => new Intl.DateTimeFormat("en-CA", {timeZone: tz}).format(new Date(Date.now() + n * 864e5));
const hm0 = localHm();
const dir = mkdtempSync(join(tmpdir(), "wa-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;   // tries again when the dev server has the database locked (d1_local.mjs)
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "APNS_KEY:" + der, "--var", "APNS_KEY_ID:TESTKEY123", "--var", "APNS_HOST:http://127.0.0.1:" + MOCK,
  "--var", "EVENING_AT:" + hm0], {stdio: process.env.WA_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = async (method, path, token, b) => { for (let i = 0; ; i++){ try {
    const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: b ? JSON.stringify(b) : undefined});
    return {status: r.status, json: await r.json().catch(() => ({}))};
  } catch(e){ if (i >= 3) throw e; await sleep(1000); } } };
  const signup = async (email, name) => (await call("POST", "/api/signup", null, {email, password: "Watch-autodone-123!", name, agree: true})).json.token;
  const s0 = Date.now(), tk = {};
  tk.Owner = await signup("owner-" + s0 + "@wa.test", "Owner");
  const names = ["Auto", "Own", "Nomatch", "Robot", "Evening", "Comeback", "Budget", "Third", "Dead", "Other"];
  for (const k of names) { tk[k] = await signup(k === "Robot" ? "robot-" + s0 + "@example.com" : k.toLowerCase() + "-" + s0 + "@wa.test", k); ok(!!tk[k], "signed up " + k); }
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${day(0)}');`);

  // settings: the new toggles and the "Not now" day are kept; junk is ignored
  let r = await call("PUT", "/api/settings", tk.Other, {n_evening: false, n_recap: false, notif_ask: "2026-12-11"});
  ok(r.json.settings && r.json.settings.n_evening === false && r.json.settings.n_recap === false && r.json.settings.notif_ask === "2026-12-11", "settings accept n_evening, n_recap and notif_ask");
  r = await call("PUT", "/api/settings", tk.Other, {n_evening: "no", notif_ask: "<b>soon</b>"});
  ok(r.json.settings.n_evening === false && r.json.settings.notif_ask === "2026-12-11", "settings ignore a non-boolean toggle and a non-date notif_ask");
  r = await call("PUT", "/api/settings", tk.Other, {notif_ask: null});
  ok(!("notif_ask" in r.json.settings), "notif_ask: null clears it");
  r = await call("GET", "/api/me", tk.Auto);
  ok(r.json.settings && r.json.settings.n_evening === true && r.json.settings.n_recap === true, "new toggles default to on");
  ok(r.json.push && r.json.push.ios_push === false && r.json.push.ios === 0, "/api/me: push.ios_push false before a token");

  // iOS token routes
  const T64 = n => (n + "c".repeat(64)).slice(0, 64);
  ok((await call("POST", "/api/push/ios", tk.Other, {token: "abc"})).status === 400, "a short token is refused");
  ok((await call("POST", "/api/push/ios", tk.Other, {token: "zz".repeat(32)})).status === 400, "a non-hex token is refused");
  ok((await call("POST", "/api/push/ios", tk.Other, {token: T64("e0"), env: "beta"})).status === 400, "an unknown env is refused");
  ok((await call("POST", "/api/push/ios", null, {token: T64("e1")})).status === 401, "signed out: refused");
  r = await call("POST", "/api/push/ios", tk.Other, {token: T64("e1").toUpperCase(), env: "dev"});
  ok(r.status === 200 && r.json.ios_push === true, "token saved");
  ok(sql(`SELECT env, user_id FROM push_ios WHERE token = '${T64("e1")}'`).map(x => x.env + x.user_id).join() === "dev" + id.Other, "stored lower-case with env dev");
  ok((await call("GET", "/api/me", tk.Other)).json.push.ios_push === true, "/api/me: push.ios_push true");
  await call("POST", "/api/push/ios/off", tk.Auto, {token: T64("e1")});
  ok(sql(`SELECT COUNT(*) AS n FROM push_ios WHERE token = '${T64("e1")}'`)[0].n === 1, "another member can't remove it");
  r = await call("POST", "/api/push/ios/off", tk.Other, {token: T64("e1")});
  ok(r.status === 200 && r.json.ios_push === false && sql(`SELECT COUNT(*) AS n FROM push_ios WHERE user_id = '${id.Other}'`)[0].n === 0, "the member's own off removes it");
  ok((await call("POST", "/api/push/ios/off", tk.Other, {token: "nope"})).status === 400, "off with a bad token is refused");
  const tokOf = {Auto: T64("a1"), Own: T64("a2"), Evening: T64("a3"), Comeback: T64("a4"), Budget: T64("a5"), Third: T64("a7"), Dead: "41" + "d".repeat(62), Robot: T64("a6")};
  for (const [k, t] of Object.entries(tokOf)) ok((await call("POST", "/api/push/ios", tk[k], {token: t})).status === 200, "iPhone token for " + k);

  // fixtures: a plan two weeks in, everyone at noon local; Comeback joined 3 days ago and has its morning push due now
  const LT = localDay(0), LY = localDay(-1), p = JSON.stringify({...profile, start, raceDate: day(70)}).replace(/'/g, "''");
  for (const k of ["Owner", ...names]) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${id[k]}', '${p}', '${day(-5)}T12:00:00.000Z');`);
  for (const k of names) await call("PUT", "/api/settings", tk[k], {tz, n_recap: false, ...(k === "Comeback" ? {morning: hm0} : {})});
  sql(`UPDATE users SET created = '${day(-3)}T00:00:00.000Z' WHERE id = '${id.Comeback}'; UPDATE users SET created = '${day(-10)}T00:00:00.000Z' WHERE id = '${id.Owner}';`);   // the owner stays the oldest account
  const lplan = HP.applyAuto(HP.buildPlan({...profile, start}, LT), [], LT), today0 = HP.dayOf(lplan, LT).sessions[0];
  ok(today0 && ["easy", "long", "workout"].includes(today0.type), "today's first session is a run (" + (today0 && today0.title) + ")");
  const act = (k, n, date, type, mi, min) => `INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('wa-${k}-${n}', '${id[k]}', 'garmin', 'g-${k}-${n}', '${date}', '${type}', 'Run', ${mi}, ${min}, '${new Date().toISOString()}');`;
  // Own ticked today's run in the app BEFORE its watch run synced; Budget already had two pushes today
  ok((await call("PUT", "/api/done", tk.Own, {key: LT + "-0", done: true})).status === 200, "Own checked off today's run in the app");
  sql(`${act("Auto", 1, LT, "run", 4.2, 38)} ${act("Own", 1, LT, "run", 3.1, 29)} ${act("Robot", 1, LT, "run", 4, 36)} ${act("Nomatch", 1, LT, "swim", 0.1, 3)} ${act("Nomatch", 2, day(-10), "run", 4, 36)}
       INSERT INTO notif_log (user_id, kind, day) VALUES ('${id.Budget}', 'p:morning', '${LT}'); INSERT INTO notif_log (user_id, kind, day) VALUES ('${id.Budget}', 'p:stress', '${LT}'); INSERT INTO notif_log (user_id, kind, day) VALUES ('${id.Budget}', 'p:gquiet', '${LT}');
       INSERT INTO notif_log (user_id, kind, day) VALUES ('${id.Third}', 'p:stress', '${LT}'); INSERT INTO notif_log (user_id, kind, day) VALUES ('${id.Third}', 'p:gquiet', '${LT}');`);   // Third had two
  const before = {acts: sql("SELECT COUNT(*) AS n FROM activities")[0].n, profiles: sql("SELECT COUNT(*) AS n FROM profiles")[0].n};

  const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(5000); };
  apple.length = 0;
  await tick();
  const doneOf = k => sql(`SELECT key FROM done WHERE user_id = '${id[k]}' ORDER BY key`).map(x => x.key);
  const autoOf = k => sql(`SELECT key, act_id FROM done_auto WHERE user_id = '${id[k]}' ORDER BY key`);
  ok(doneOf("Auto").join() === LT + "-0", "synced run matching today's planned run: done row " + LT + "-0 (" + doneOf("Auto") + ")");
  ok(autoOf("Auto").length === 1 && autoOf("Auto")[0].key === LT + "-0" && autoOf("Auto")[0].act_id === "wa-Auto-1", "and a done_auto row with the activity (" + JSON.stringify(autoOf("Auto")) + ")");
  ok(doneOf("Own").join() === LT + "-0" && autoOf("Own").length === 1 && autoOf("Own")[0].act_id === null, "a session the member checked off first: their row kept, done_auto marks it theirs (act_id NULL)");
  ok(doneOf("Nomatch").length === 0 && autoOf("Nomatch").length === 0, "a non-matching activity (a 3-minute swim, a 10-day-old run) adds nothing");
  ok(doneOf("Robot").length === 0 && autoOf("Robot").length === 0, "test accounts are skipped");

  // HQ funnel: checked_off = in-app only (Own), trained still counts Auto's and Nomatch's synced workouts
  const fr = await call("GET", "/api/admin/funnel", tk.Owner), fn = fr.json.funnel || {};
  ok(fr.status === 200, "owner reads the funnel (" + fr.status + ")");
  ok(fn.checked_off === 1, "checked_off leaves out the server's check-off (" + fn.checked_off + ")");
  ok(fn.trained === 3, "trained still counts Auto, Own and Nomatch (" + fn.trained + ")");
  ok(fn.stuck_push === 4, "stuck_push counts iPhone tokens as notifications on (Evening, Comeback, Budget, Third; Dead's token was gone) (" + fn.stuck_push + ")");

  // pushes, through the stand-in Apple server
  const to = k => apple.filter(x => x.token === tokOf[k]);
  const bodyOf = k => to(k).map(x => x.body.aps.alert.title + " / " + x.body.aps.alert.body);
  const isLogged = x => /^logged-/.test(x.body.aps["thread-id"] || "");
  const lgd = to("Auto").filter(isLogged);
  // Dec 21: WHOOP style, "<session> · 4.2 mi" / "Checked off from your watch.", and it opens that workout's recap
  ok(lgd.length === 1 && / · 4\.2 mi$/.test(lgd[0].body.aps.alert.title) && lgd[0].body.aps.alert.body === "Checked off from your watch." && /^\.\/#recap=[\w-]+$/.test(lgd[0].body.url || ""), "logged push: " + bodyOf("Auto") + " -> " + (lgd[0] && lgd[0].body.url));
  const ah = (lgd[0] || {}).headers || {};
  ok(/^bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(ah.authorization || "") && ah["apns-topic"] === "com.milesetapp.app" && ah["apns-push-type"] === "alert", "APNs request carries the provider token and topic");
  ok(!to("Own").some(isLogged), "no logged push for a session the member checked off themselves");
  ok(to("Robot").length === 0, "no push for a test account");
  const ev1 = to("Evening").filter(x => !/^(Last week|Your week is set)/.test(x.body.aps.alert.title));   // on a Monday the "Last week" push can go too (its own test is weekly_push_goal)
  ok(ev1.length === 1 && ev1[0].body.aps.alert.title === "Still time today" && ev1[0].body.aps.alert.body === "Your " + (HP.dayOf(lplan, LT).sessions.length > 1 ? sessionPhrase(today0) + " and " + sessionPhrase(HP.dayOf(lplan, LT).sessions[1]) : sessionPhrase(today0)) + " is still open.", "evening reminder: " + bodyOf("Evening"));
  const cb = bodyOf("Comeback");
  // Dec 18 (build 11): the cap went from 2 to 3 a day, so this member, who has never logged a workout, now also gets the
  // first-workout nudge, which stands in for the evening reminder (one push names today's workout, not two). Still 2 pushes.
  ok(cb.length === 2 && cb.some(x => /Yesterday got away\. .+ today\.$/.test(x)) && cb.some(x => /^(Still time today|Your first workout is ready) \//.test(x)), "comeback line folded into the morning push, plus one push naming today's workout: " + JSON.stringify(cb));
  ok(to("Budget").length === 0, "a member who already had 3 pushes today gets no fourth");
  // Dec 28: the server's own count still stopped at 2 while the budget said 3, so the evening reminder and Sunday recap were dropped
  ok(to("Third").length === 1 && sql(`SELECT COUNT(*) AS n FROM notif_log WHERE user_id = '${id.Third}' AND kind LIKE 'p:%' AND day = '${LT}'`)[0].n === 3, "a member who had 2 pushes today gets the third, and it is counted: " + JSON.stringify(bodyOf("Third")));
  ok(sql(`SELECT COUNT(*) AS n FROM push_ios WHERE user_id = '${id.Dead}'`)[0].n === 0, "a token Apple says is gone (410) is removed");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'push_ios' AND ok = 0 AND detail LIKE 'expired token removed%'")[0].n === 0 && sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'push_ios' AND ok = 1 AND detail LIKE 'expired token removed%'")[0].n >= 1, "a removed dead token is logged as housekeeping, not a failure (incident fail-other)");
  ok(sql(`SELECT COUNT(*) AS n FROM notif_log WHERE user_id = '${id.Dead}' AND kind LIKE 'p:%'`)[0].n === 0, "a push that reached no phone isn't counted against the budget");
  ok(sql(`SELECT COUNT(*) AS n FROM notif_log WHERE user_id = '${id.Comeback}' AND kind LIKE 'p:%' AND day = '${LT}'`)[0].n === 2, "Comeback's two pushes are counted");

  // untick: the next cron never adds it back, and nothing is pushed twice
  ok((await call("PUT", "/api/done", tk.Auto, {key: LT + "-0", done: false})).status === 200, "Auto unticked today's run");
  apple.length = 0;
  await tick();
  ok(doneOf("Auto").length === 0 && autoOf("Auto").length === 1, "unticked session stays unticked after the next cron (" + doneOf("Auto") + ")");
  ok(apple.length === 0, "second cron run: no pushes repeated (" + apple.length + ")");
  // a new synced run later the same day matching nothing new (today's run is taken): nothing added
  sql(act("Auto", 2, LT, "run", 2, 20));
  await tick();
  ok(!doneOf("Auto").includes(LT + "-0"), "a second run today doesn't re-add the unticked session (" + doneOf("Auto") + ")");
  ok(sql("SELECT COUNT(*) AS n FROM activities")[0].n === before.acts + 1 && sql("SELECT COUNT(*) AS n FROM profiles")[0].n === before.profiles, "member workouts and plans unchanged");
  const ev = sql("SELECT kind, ok, detail FROM events WHERE kind IN ('device_autodone', 'push_ios', 'push_budget')");
  ok(ev.some(e => e.kind === "device_autodone" && e.ok === 1 && /^\d+ done$/.test(e.detail)) && ev.some(e => e.kind === "push_ios" && e.ok === 1), "events: counts only (" + JSON.stringify(ev.slice(0, 6)) + ")");
  ok(!ev.some(e => e.detail === "[removed]"), "no event detail was scrubbed (all codes and counts)");

  // a deleted account takes its iPhone tokens and watch check-off records with it
  ok((await call("DELETE", "/api/account", tk.Auto, {password: "Watch-autodone-123!"})).status === 200, "Auto deleted their account");
  ok(sql(`SELECT (SELECT COUNT(*) FROM push_ios WHERE user_id = '${id.Auto}') + (SELECT COUNT(*) FROM done_auto WHERE user_id = '${id.Auto}') AS n`)[0].n === 0, "their push_ios and done_auto rows are gone");
  for (let k = 0; k < 7; k++) await call("POST", "/api/push/ios", tk.Other, {token: T64("f" + k)});
  ok(sql(`SELECT COUNT(*) AS n FROM push_ios WHERE user_id = '${id.Other}'`)[0].n === 5, "at most 5 iPhone tokens kept per member");

  // without the iPhone token table (an older database): everything keeps working, that part just does nothing. done_auto stays:
  // since migration 0070 (Dec 21) every count reads which app a check-off came from, and a deploy runs the migrations first
  sql("DROP TABLE push_ios;");
  const evN = () => sql("SELECT COUNT(*) AS n FROM events WHERE ok = 0 AND kind IN ('cron_user', 'device_autodone', 'funnel_daily', 'server_error')")[0].n, bad0 = evN();
  sql(act("Evening", 1, LT, "run", 3, 28));
  await tick();
  ok(evN() === bad0, "without the new tables: the cron runs with no failures");
  ok(sql(`SELECT COUNT(*) AS n FROM funnel_daily WHERE day = '${day(0)}'`)[0].n === 1, "without the new tables: funnel_daily is still written");
  const old = await call("GET", "/api/admin/funnel", tk.Owner);
  ok(old.status === 200 && old.json.funnel.checked_off === 1 && old.json.funnel.trained === 3, "without the new tables: the funnel reads as before (Own, Nomatch, Evening trained) (" + JSON.stringify({c: old.json.funnel && old.json.funnel.checked_off, t: old.json.funnel && old.json.funnel.trained}) + ")");
  const me0 = await call("GET", "/api/me", tk.Evening);
  ok(me0.status === 200 && me0.json.push.ios_push === false, "without the new tables: /api/me works (ios_push false)");
  ok((await call("PUT", "/api/done", tk.Evening, {key: LT + "-0", done: true})).status === 200, "without the new tables: checking off still works");
} catch(e){ ok(false, "test crashed: " + (e && e.message) + " " + (e && e.stack || "").split("\n").slice(1, 3).join(" ")); }
stop();
console.log(failed ? failed + " check(s) failed" : "ALL PASS");
process.exit(failed ? 1 : 0);
