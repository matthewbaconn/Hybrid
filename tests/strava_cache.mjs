// Strava workouts are a 7-day copy (Dec 21, 2026; api/strava_cache.mjs, migration 0070). The real Worker on a throwaway
// in-memory database (node:sqlite standing in for D1) with a made-up Strava. Never live data, no installs. Checks that
//   - opening the app reads the member's Strava window again once the last full read is 6 days old, before the screen fills
//   - a copy under 7 days old stays, an older one goes with its coach note, and nothing goes while the switch is off
//   - what the member typed (name, effort, notes, tag, shoes, how it felt) survives, and is back when the workout is
//   - the same workout keeps the same id; shoes on a workout from before the window still count
//   - laps are never older than the copy: a full read clears them, and opening the workout reads them again
//   - a workout deleted on Strava goes; removing Mileset inside Strava deletes everything that came from it
//   - the cron never asks Strava anything; no count includes a Strava workout or a check-off that came from one
//   node tests/strava_cache.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import {DatabaseSync} from "node:sqlite";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const ok = (c, name) => { console.log((c ? "ok   " : "::error::") + name); if (!c) bad++; };
function d1(db){
  const stmt = (q, args = []) => ({_q: q, _a: args,
    bind: (...a) => { if (a.length > 100) throw new Error("D1 allows 100 bound values"); return stmt(q, a); },
    first: async col => { const r = db.prepare(q).get(...args); return r === undefined ? null : col ? r[col] : {...r}; },
    all: async () => ({results: db.prepare(q).all(...args).map(r => ({...r}))}),
    run: async () => { const r = db.prepare(q).run(...args); return {success: true, meta: {changes: r.changes}}; }});
  return {prepare: q => stmt(q), batch: async list => { const out = []; for (const s of list) out.push(/^\s*(SELECT|WITH)/i.test(s._q) ? await s.all() : {results: [], ...(await s.run())}); return out; }};
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "stcache-")); fs.mkdirSync(path.join(tmp, "api"));
for (const f of fs.readdirSync(path.join(root, "api")).filter(f => /\.(m?js)$/.test(f)))
  fs.writeFileSync(path.join(tmp, "api", f), fs.readFileSync(path.join(root, "api", f), "utf8").replace(/from "@block65\/webcrypto-web-push"/, 'from "./_push_stub.mjs"'));
fs.writeFileSync(path.join(tmp, "api", "_push_stub.mjs"), "export async function buildPushPayload(){ throw new Error('push not in tests'); }\n");
for (const f of ["plan.js", "units.js"]) fs.copyFileSync(path.join(root, f), path.join(tmp, f));
if (fs.existsSync(path.join(root, "api", "next"))) fs.cpSync(path.join(root, "api", "next"), path.join(tmp, "api", "next"), {recursive: true});   // the server's own plan.js and units.js, when it has them (Dec 31)
fs.mkdirSync(path.join(tmp, "hq")); fs.copyFileSync(path.join(root, "hq", "srcname.js"), path.join(tmp, "hq", "srcname.js"));   // the Worker imports ../hq/srcname.js too (Dec 22)
const worker = (await import(path.join(tmp, "api", "worker.js"))).default;
const db = new DatabaseSync(":memory:"); db.exec("PRAGMA foreign_keys = ON");
for (const m of fs.readdirSync(path.join(root, "api", "migrations")).filter(f => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(root, "api", "migrations", m), "utf8"));

// the made-up Strava
const DAY = 864e5, iso = ms => new Date(ms).toISOString(), at = n => Date.now() - n * DAY;
const run = (id, ago, over = {}) => ({id, athlete: {id: 501}, name: "Run " + id, sport_type: "Run", start_date: iso(at(ago)).slice(0, 19) + "Z", start_date_local: iso(at(ago)).slice(0, 19) + "Z", distance: 8046.7, moving_time: 2700, average_heartrate: 150, map: {summary_polyline: "abc"}, ...over});
let strava = [run(1, 0.1), run(2, 10), run(3, 40), run(4, 100), run(5, 200)], calls = [], authorized = true;
const mock = http.createServer((req, res) => { const u = new URL(req.url, "http://x"); calls.push(u.pathname); res.setHeader("Content-Type", "application/json");
  const send = (j, s = 200) => { res.statusCode = s; res.end(JSON.stringify(j)); };
  if (!authorized) return send({message: "Authorization Error"}, 401);
  if (u.pathname === "/api/v3/athlete") return send({id: 501});
  if (u.pathname === "/api/v3/athlete/activities"){
    const after = +(u.searchParams.get("after") || 0) * 1000, before = +(u.searchParams.get("before") || 9e12) * 1000, pg = +(u.searchParams.get("page") || 1);
    return send(pg > 1 ? [] : strava.filter(a => Date.parse(a.start_date) > after && Date.parse(a.start_date) < before)); }
  const m = u.pathname.match(/^\/api\/v3\/activities\/(\d+)$/), a = m && strava.find(x => x.id === +m[1]);
  return a ? send({...a, calories: 512, laps: [{distance: 1609, moving_time: 540, average_heartrate: 148}, {distance: 1609, moving_time: 530, average_heartrate: 152}], map: {polyline: "abcdefghij"}}) : send({}, 404);
}).listen(0, "127.0.0.1"); await new Promise(r => mock.once("listening", r));

let waits = []; const ctx = {waitUntil(p){ waits.push(Promise.resolve(p).catch(() => {})); }}, settle = async () => { while (waits.length) await Promise.all(waits.splice(0)); };
const env = {DB: d1(db), STRAVA_BASE: "http://127.0.0.1:" + mock.address().port, STRAVA_CLIENT_ID: "1", STRAVA_CLIENT_SECRET: "s"};
const call = async (method, p, token, data) => { const r = await worker.fetch(new Request("https://hybrid-api.test" + p, {method, headers: {"content-type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined}), env, ctx); const j = await r.json().catch(() => ({})); await settle(); return {status: r.status, j}; };
const cron = async () => { await worker.scheduled({}, env, ctx); await settle(); };
const q = (s, ...a) => db.prepare(s).all(...a), one = (s, ...a) => db.prepare(s).get(...a) || {};
const id0 = Date.now().toString(36);
await call("POST", "/api/signup", null, {email: `owner-${id0}@stc.test`, password: "Password123-1!", name: "Owner", agree: true});
const tok = (await call("POST", "/api/signup", null, {email: `m-${id0}@stc.test`, password: "Password123-1!", name: "Member", agree: true})).j.token;
const uid = one("SELECT id FROM users WHERE name = 'Member'").id; ok(!!tok && !!uid, "signed up a made-up member");
q("UPDATE users SET created = ? WHERE id = ?", iso(at(150)), uid);
q("INSERT INTO strava_links (user_id, athlete_id, athlete_name, access_token, refresh_token, expires_at) VALUES (?, '501', 'Pat', 't', 'r', ?)", uid, Math.floor(Date.now() / 1000) + 9e5);

// 0. rows from before migration 0070 (which only adds columns) are filled in by the first cron, once
q("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('old1', ?, 'strava', '999', '2026-01-02', 'run', 'Old', '2026-01-02T08:00:00Z'), ('old2', ?, 'garmin', '998', '2026-01-02', 'run', 'Old', '2026-01-02T08:00:00Z')", uid, uid);
q("INSERT INTO done_auto (user_id, key, act_id, created) VALUES (?, '2026-01-02-0', 'old1', '2026-01-02T08:00:00Z'), (?, '2026-01-02-1', 'old2', '2026-01-02T08:00:00Z')", uid, uid);
ok(!one("SELECT 1 AS k FROM app_config WHERE key = 'strava_filled'").k, "nothing is filled in before the first cron"); await cron();
ok(one("SELECT fetched_at AS f FROM activities WHERE id = 'old1'").f === "2026-01-02T08:00:00Z" && one("SELECT fetched_at AS f FROM activities WHERE id = 'old2'").f === null, "the first cron says when an existing Strava workout was read, and leaves the others alone");
ok(q("SELECT src FROM done_auto ORDER BY key").map(r => r.src).join() === "strava,garmin", "an existing check-off knows which app it came from");
q("UPDATE activities SET fetched_at = NULL WHERE id = 'old1'"); await cron(); ok(one("SELECT fetched_at AS f FROM activities WHERE id = 'old1'").f === null, "it runs once");
{ const sql = fs.readFileSync(path.join(root, "api", "migrations", "0070_strava_cache.sql"), "utf8").replace(/--[^\n]*/g, "");
  ok(!/\b(DROP|DELETE|UPDATE|TRUNCATE|REPLACE|RENAME)\b/i.test(sql), "the migration only adds (the ship gate refuses anything else)"); }
q("DELETE FROM done_auto"); q("DELETE FROM activities WHERE id IN ('old1', 'old2')");

// 1. the first open
let me = (await call("GET", "/api/me", tok)).j;
const S = m => m.activities.filter(a => a.source === "strava").map(a => +a.ext_id).sort((x, y) => x - y).join();
ok(S(me) === "1,2,3,4", "the first open already has the 120 days the app shows (" + S(me) + ")");
const ids1 = Object.fromEntries(me.activities.map(a => [a.ext_id, a.id]));
ok(/^[a-f0-9]{20}$/.test(ids1[1]) && ids1[1] !== "1", "workout ids don't give away Strava's");
ok(!!one("SELECT loaded_at FROM strava_links").loaded_at, "the full read is noted");
calls = []; await call("GET", "/api/me", tok); ok(!calls.length, "opening again right away asks Strava nothing");

// 2. the member types on two workouts; one has shoes and is from before the window
const shoe = (await call("POST", "/api/gear", tok, {name: "Daily pair", start_mi: 0})).j; const gid = one("SELECT id FROM gear").id; ok(!!gid, "added a pair of shoes" + (gid ? "" : " " + JSON.stringify(shoe)));
await call("PUT", "/api/activity/" + ids1[2] + "/details", tok, {descr: "Windy", note: "left calf", tag: "easy", rpe: 6, gear_id: gid});
await call("PUT", "/api/activity/" + ids1[2] + "/name", tok, {name: "River loop"});
await call("PUT", "/api/activity/" + ids1[4] + "/details", tok, {gear_id: gid});
q("INSERT OR REPLACE INTO reviews (activity_id, user_id, date, data, created) VALUES (?, ?, '2026-01-01', ?, ?)", ids1[2], uid, JSON.stringify({headline: "Good call", numbers: "5 mi · 9:00/mi · 150 bpm", meaning: "Easy felt easy.", next: "Rest.", verdict: "ok", title: "Run 2", feel: "easy"}), iso(at(8)));
q("INSERT OR REPLACE INTO reviews (activity_id, user_id, date, data, created) VALUES (?, ?, '2026-01-01', ?, ?)", ids1[3], uid, JSON.stringify({headline: "On target", numbers: "5 mi", meaning: "Averaged 9:00/mi", next: "", askFeel: true}), iso(at(8)));

// 3. eight days without opening the app
const age = d => { q("UPDATE activities SET fetched_at = ? WHERE source = 'strava'", iso(at(d))); q("UPDATE strava_links SET loaded_at = ?, last_sync = ?, load_try = ?", iso(at(d)), iso(at(d)), iso(at(d))); };
age(8); calls = []; await cron();
ok(q("SELECT 1 FROM activities WHERE source = 'strava'").length === 4, "with the switch off nothing is deleted");
ok(!calls.length, "the cron asks Strava nothing (" + calls.length + " calls)");
q("UPDATE app_config SET value = 'on' WHERE key = 'strava_expire'");
age(6.5); await cron(); ok(q("SELECT 1 FROM activities WHERE source = 'strava'").length === 4, "copies under 7 days old stay");
age(6.9); await cron();
ok(!q("SELECT 1 FROM activities WHERE source = 'strava'").length && !q("SELECT 1 FROM reviews WHERE user_id = ?", uid).length, "just before 7 days the copies and their coach notes are gone");
const own = q("SELECT * FROM strava_own");
ok(own.length === 2, "what the member typed is kept (" + own.length + " of 4 workouts had something typed)");
ok(!/Run 2|9:00|150 bpm|"2"|\b20\d\d-/.test(JSON.stringify(own)), "…with nothing of Strava's in it: no name, number, id or date");

// 4. back in the app
strava = strava.filter(a => a.id !== 3);   // deleted on Strava meanwhile
me = (await call("GET", "/api/me", tok)).j;
ok(S(me) === "1,2,4", "opening the app brings the workouts back, without the one deleted on Strava (" + S(me) + ")");
const a2 = me.activities.find(a => a.ext_id === "2");
ok(a2.id === ids1[2], "the same workout has the same id");
ok(a2.name === "River loop" && a2.src_name === "Run 2" && a2.rpe === 6 && a2.note === "left calf" && a2.descr === "Windy" && a2.tag === "easy" && a2.gear_id === gid, "name, effort, notes, tag and shoes are back");
ok(me.reviews[a2.id] && me.reviews[a2.id].feel === "easy" && me.reviews[a2.id].meaning === "Easy felt easy." && !me.reviews[a2.id].numbers, "the coach note they answered is back, without Strava's numbers");
ok(!q("SELECT 1 FROM strava_own").length, "nothing is kept twice");

// 5. a workout from before the window keeps its shoes' miles
await call("PUT", "/api/activity/" + ids1[4] + "/details", tok, {gear_id: null});
q("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, gear_id, created, fetched_at) VALUES ('b5', ?, 'strava', '5', ?, 'run', 'Run 5', 5, 45, ?, ?, ?)", uid, iso(at(200)).slice(0, 10), gid, iso(at(8)), iso(at(6.9)));
const miles = async () => ((await call("GET", "/api/me", tok)).j.gear.find(g => g.id === gid) || {}).mi;
ok(await miles() === 10, "shoes: 10 miles before (" + await miles() + ")");
age(6.9); await cron(); ok(q("SELECT 1 FROM activities WHERE source = 'strava'").length === 0, "all copies expired again");
ok(await miles() === 10, "shoes: still 10 miles after the workouts were read again (" + await miles() + ")");

// 6. laps
let row = one("SELECT laps, cal, poly FROM activities WHERE ext_id = '2'");
ok(row.laps && row.poly === "abcdefghij" && row.cal === 512, "laps, route and calories of the last 2 weeks are read with a full read");
row = one("SELECT id, laps FROM activities WHERE ext_id = '4'"); ok(row.laps === null, "an older run comes without laps");
let r = await call("POST", "/api/strava/activity/" + row.id, tok); ok(r.status === 200 && JSON.parse(r.j.activity.laps).length === 2, "…until it's opened: then its laps are read from Strava");
const t2 = (await call("POST", "/api/signup", null, {email: `x-${id0}@stc.test`, password: "Password123-1!", name: "Other", agree: true})).j.token;
ok((await call("POST", "/api/strava/activity/" + row.id, t2)).status === 404, "another member can't read it");
q("UPDATE activities SET fetched_at = ? WHERE ext_id = '4'", iso(at(3))); await call("POST", "/api/strava/sync", tok);
ok(one("SELECT fetched_at FROM activities WHERE ext_id = '4'").fetched_at < iso(at(2.9)), "a small sync doesn't restart a copy's 7 days");
age(6.1); await call("GET", "/api/me", tok);
ok(one("SELECT laps FROM activities WHERE ext_id = '4'").laps === null && one("SELECT fetched_at FROM activities WHERE ext_id = '4'").fetched_at > iso(at(0.1)), "a full read clears old laps and starts the 7 days over");

// 6b. Strava's list leaves a workout out: it goes, and what was typed on it waits in case it comes back
await call("PUT", "/api/activity/" + ids1[4] + "/details", tok, {rpe: 8}); const four = strava.find(a => a.id === 4); strava = strava.filter(a => a.id !== 4);
age(6.1); await call("GET", "/api/me", tok); ok(!one("SELECT id FROM activities WHERE ext_id = '4'").id && one("SELECT rpe FROM strava_own").rpe === 8, "a workout Strava stops listing goes, its typed effort is set aside");
strava.push(four); age(6.1); await call("GET", "/api/me", tok); ok(one("SELECT rpe FROM activities WHERE ext_id = '4'").rpe === 8, "…and is back when the workout is");

// 7. deleted on Strava: the notice
const hook = b => call("POST", "/api/strava/webhook", null, {subscription_id: 1, ...b});
strava = strava.filter(a => a.id !== 2); await hook({object_type: "activity", aspect_type: "delete", owner_id: 501, object_id: 2});
ok(!one("SELECT id FROM activities WHERE ext_id = '2'").id && !one("SELECT activity_id AS id FROM reviews WHERE activity_id = ?", ids1[2]).id, "a workout deleted on Strava goes, with its coach note");
await hook({object_type: "activity", aspect_type: "delete", owner_id: 501, object_id: 1}); ok(!!one("SELECT id FROM activities WHERE ext_id = '1'").id, "a false delete notice changes nothing");

// 8. counts
const day = n => iso(at(n)).slice(0, 10);
q("DELETE FROM done"); q("INSERT INTO done (user_id, key) VALUES (?, ?)", uid, day(1) + "-0"); q("INSERT INTO done_auto (user_id, key, act_id, created, src) VALUES (?, ?, ?, ?, 'strava')", uid, day(1) + "-0", ids1[1], iso(at(1)));
q("INSERT INTO profiles (user_id, data, updated) VALUES (?, '{\"name\":\"T\"}', ?)", uid, iso(at(3)));   // "has a plan" for the counts; taken away again below
await cron(); let f = one("SELECT * FROM funnel_daily ORDER BY day DESC LIMIT 1");
ok(f.trained === 0 && f.trained_7d === 0 && f.workouts_7d === 0 && f.started === 0 && f.returned <= 1 && f.synced_7d === "{}", "a Strava workout, and the check-off it made, are in no count (" + JSON.stringify({t: f.trained, w: f.workouts_7d, s: f.started, y: f.synced_7d}) + ")");
ok(!q("SELECT 1 FROM member_trained").length, "…nor in the per-member list");
q("INSERT INTO done (user_id, key) VALUES (?, ?)", uid, day(2) + "-0"); await cron(); f = one("SELECT * FROM funnel_daily ORDER BY day DESC LIMIT 1");
ok(f.trained === 1 && f.workouts_7d === 1, "the member's own check-off still counts"); q("DELETE FROM profiles");

// 9. Mileset removed inside Strava
await call("PUT", "/api/activity/" + ids1[1] + "/details", tok, {note: "mine"});
await hook({object_type: "athlete", aspect_type: "update", owner_id: 501, object_id: 501, updates: {authorized: "false"}}); ok(q("SELECT 1 FROM strava_links").length === 1, "a false removal notice changes nothing");
authorized = false; await hook({object_type: "athlete", aspect_type: "update", owner_id: 501, object_id: 501, updates: {authorized: "false"}});
ok(!q("SELECT 1 FROM strava_links").length && !q("SELECT 1 FROM activities WHERE source = 'strava'").length && !q("SELECT 1 FROM strava_own").length && !q("SELECT 1 FROM done_auto").length, "removing Mileset inside Strava deletes the link, workouts, notes and their check-offs");
ok(q("SELECT key FROM done").length === 1, "the member's own check-off stays");

// 10. Strava stops accepting the sign-in, and stays that way
authorized = true; q("INSERT INTO strava_links (user_id, athlete_id, athlete_name, access_token, refresh_token, expires_at) VALUES (?, '501', 'Pat', 't', 'r', ?)", uid, Math.floor(Date.now() / 1000) + 9e5);
await call("GET", "/api/me", tok); ok(q("SELECT 1 FROM activities WHERE source = 'strava'").length === 2, "connected again: the workouts are back");
q("UPDATE strava_links SET status = 'reconnect', off_at = ?", iso(at(15))); await cron();
ok(!q("SELECT 1 FROM strava_links").length && !q("SELECT 1 FROM activities WHERE source = 'strava'").length, "two weeks without a working sign-in: everything from Strava is deleted and the spot is free");

const evs = q("SELECT DISTINCT detail FROM events WHERE kind LIKE 'strava%' AND detail = '[removed]'"); ok(!evs.length, "the event log takes every line as it is");
const errs = q("SELECT kind, detail FROM events WHERE ok = 0 AND kind != 'signup_notice' AND detail NOT LIKE 'ignored:%'");   // no email service here; the two false notices are meant to be refused
ok(!errs.length, "nothing failed on the way " + JSON.stringify(errs));
mock.close(); fs.rmSync(tmp, {recursive: true, force: true});
console.log(bad ? bad + " strava cache check(s) failed" : "strava cache: all checks pass"); process.exit(bad ? 1 : 0);
