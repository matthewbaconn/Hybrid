// Apple Health v2 (Dec 7, 2026). Runs its own local API against a fake Strava and a throwaway local database, so it never
// touches live data or a real member. Proves the two paths end to end and the failure cases Matthew listed:
//   end to end: a Strava webhook for an Apple Watch run lands and flips "Apple Health connected"; a Shortcut run's
//     workouts, sleep, HRV and resting heart rate land and show in /api/me (what the app reads)
//   failures: timeout then retry, the same post 5x at once stored once, out-of-order days, a 7-day gap backfill, a bad,
//     used or expired setup code, a bad key, a partial post, an empty run and an empty day, time zones and DST edges,
//     and a workout from both Strava and the Shortcut counted once (either order)
//   load: 100 members syncing at the same moment, no errors, no slowdown past the limit below
//   soak: 14 simulated days with 3 missed runs, zero lost or doubled records
// Fixtures: tests/fixtures/apple (shapes from Strava's API docs and the Shortcut build guide; not members' data).
//   cd api && node ../tests/apple_v2.mjs          (SKIP_LOAD=1 to leave out the load test)
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {createHash, randomBytes} from "node:crypto";
import {fileURLToPath} from "node:url";
import {d1exec} from "./d1_local.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const AH = await import(join(HERE, "../api/apple_health.mjs"));
const PORT = 8851, MOCK = 9951, API = "http://127.0.0.1:" + PORT;
let failed = 0, passed = 0;
const ok = (cond, msg, extra) => { console.log((cond ? "ok " : "::error::") + msg + (cond || extra == null ? "" : "  (" + (typeof extra === "string" ? extra : JSON.stringify(extra)).slice(0, 400) + ")")); if (cond) passed++; else failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = s => createHash("sha256").update(s).digest("hex");
const hex = n => randomBytes(n).toString("hex");
const TZ = "America/New_York";
// calendar days back from the member's today, not 24-hour steps: between 11 pm and midnight a step back across a clock change
// (Nov 1) lands on the same date twice, and the 90-day check counted 89 (CI, Dec 8, 04:27 UTC)
const dayIn = (tz, back = 0) => { const t = new Intl.DateTimeFormat("en-CA", {timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
  return new Date(Date.parse(t + "T12:00:00Z") - back * 864e5).toISOString().slice(0, 10); };
const D = n => dayIn(TZ, n);                       // the member's local date n days ago
const off = d => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {timeZone: TZ, timeZoneName: "longOffset"}).formatToParts(new Date(d + "T12:00:00Z")).map(x => [x.type, x.value])); const m = (p.timeZoneName || "GMT-05:00").match(/([+-]\d{2}):?(\d{2})/); return m ? m[1] + ":" + m[2] : "-05:00"; };
const at = (d, hm) => d + "T" + hm + ":00" + off(d);
// workouts sit at 6 am: the server skips anything more than 14 hours ahead, so a 5 pm "today" was skipped between midnight and 3 am (Dec 8)
const fixture = name => readFileSync(join(HERE, "fixtures/apple", name), "utf8");

// ---------- 0. the iPhone app hears a new Apple Health workout while it is closed (Dec 11, no server) ----------
// iOS only wakes an app for a new workout when the app has the background-delivery permission and registers its watch at
// every launch. Before, the permission was missing and the watch was set up only on the day Apple Health was connected.
{
  const ent = readFileSync(join(HERE, "../ios/App/App/App.entitlements"), "utf8"), sw = readFileSync(join(HERE, "../ios/App/App/MilesetHealthKitPlugin.swift"), "utf8");
  const page = readFileSync(join(HERE, "../index.html"), "utf8");
  ok(/<key>com\.apple\.developer\.healthkit\.background-delivery<\/key>\s*<true\/>/.test(ent), "the iPhone app may be woken by Apple Health for a new workout (background-delivery permission)");
  ok(/override public func load\(\)[\s\S]{0,200}startWorkoutWatch/.test(sw), "the workout watch is set up again every time the app starts");
  ok(/beginBackgroundTask/.test(sw) && /enableBackgroundDelivery\(for: wType, frequency: \.immediate\)/.test(sw), "the app stays awake long enough to send the workout, asked for at once");
  ok(/hkState\.connected && !hkBgOn[^\n]*enableBackgroundDelivery\(\)/.test(page), "the page turns the watch back on at each start for members with Apple Health connected");
}

// ---------- 1. pure checks: dates, time zones and DST (no server) ----------
{
  const w = AH.parseWhen("2026-12-05T23:41:12-05:00", TZ);
  ok(w && w.off === -300 && new Date(w.ms).toISOString() === "2026-12-06T04:41:12.000Z", "ISO date with the phone's offset is read exactly");
  const us = AH.parseWhen("Dec 5, 2026 at 11:41 PM", TZ);
  ok(us && new Date(us.ms).toISOString() === "2026-12-06T04:41:00.000Z", "the iPhone's default US date format is read in the member's zone");
  ok(AH.parseWhen("5 décembre 2026", TZ) === null && AH.parseWhen("", TZ) === null, "an unreadable date is refused, never guessed");
  // DST: Nov 1, 2026 clocks go back at 2 AM in New York; Mar 8, 2026 they go forward
  const fall = AH.dayNumbers([{kind: "sleep", stage: "asleep", t0: new Date(AH.parseWhen("2026-10-31T23:00:00-04:00").ms).toISOString(), t1: new Date(AH.parseWhen("2026-11-01T07:00:00-05:00").ms).toISOString()}]);
  ok(fall.sleep_h === 9, "fall-back night (DST ends) counts the extra hour: 11 PM to 7 AM is 9 h", fall);
  const spring = AH.dayNumbers([{kind: "sleep", stage: "asleep", t0: new Date(AH.parseWhen("2026-03-07T23:00:00-05:00").ms).toISOString(), t1: new Date(AH.parseWhen("2026-03-08T07:00:00-04:00").ms).toISOString()}]);
  ok(spring.sleep_h === 7, "spring-forward night (DST starts) loses the hour: 11 PM to 7 AM is 7 h", spring);
  const amb = AH.parseWhen("2026-11-01T01:30:00", TZ), gap = AH.parseWhen("2026-03-08T02:30:00", TZ);
  ok(amb && gap && isFinite(amb.ms) && isFinite(gap.ms), "wall-clock times in the repeated and the skipped DST hour are still read (no offset sent)");
  const nightDay = AH.localDay(AH.parseWhen("2026-12-06T06:31:00-05:00"), 6 * 36e5), late = AH.localDay(AH.parseWhen("2026-12-06T23:30:00-05:00"), 6 * 36e5);
  ok(nightDay === "2026-12-06" && late === "2026-12-07", "a night counts for the morning it ended; an end late in the evening counts for the next day");
  const tokyo = AH.parseWhen("2026-12-06T23:30:00+09:00", TZ);
  ok(AH.localDay(tokyo) === "2026-12-06", "a traveller's sample keeps the day it had where they were (phone offset beats home zone)");
  const twoSources = AH.dayNumbers([{kind: "sleep", stage: "asleep", t0: "2026-12-06T04:00:00Z", t1: "2026-12-06T11:00:00Z"}, {kind: "sleep", stage: "asleep", t0: "2026-12-06T04:30:00Z", t1: "2026-12-06T11:30:00Z"}]);
  ok(twoSources.sleep_h === 7.5, "a night written by both the watch and the phone is joined, not added twice", twoSources);
}

// ---------- the local API and a fake Strava ----------
const strava = {acts: {}, details: {}, listCalls: 0, detailCalls: 0};
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"), json = (c, b) => { res.writeHead(c, {"Content-Type": "application/json"}); res.end(JSON.stringify(b)); };
  const ath = (req.headers.authorization || "").replace("Bearer ", "");   // the fake token is the athlete id
  if (u.pathname === "/api/v3/athlete/activities"){ strava.listCalls++; return json(200, (strava.acts[ath] || []).slice().reverse().slice(0, +(u.searchParams.get("per_page") || 30))); }
  const m = u.pathname.match(/^\/api\/v3\/activities\/(\d+)$/);
  if (m){ strava.detailCalls++; const d = strava.details[m[1]]; return d ? json(200, d) : json(404, {message: "Record Not Found"}); }
  if (u.pathname === "/api/v3/athlete") return json(200, {id: 1});
  json(404, {message: "x"});
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "ah2-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK, "--var", "STRAVA_CLIENT_ID:test", "--var", "STRAVA_CLIENT_SECRET:test"], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

// members are made straight in the throwaway database (sign-up has its own tests and a per-address limit)
let mk = 0;
function members(n, opts = {}){
  const out = [], q = [];
  for (let i = 0; i < n; i++){
    const id = "ah" + (++mk) + "-" + hex(4), token = hex(32), key = opts.key ? "hk_" + hex(24) : null;
    q.push(`INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES ('${id}', '${id}@example.com', 'T', 'x', 'x', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')`);
    q.push(`INSERT INTO sessions (token_hash, user_id, created, expires) VALUES ('${sha(token)}', '${id}', '2026-11-01T00:00:00Z', '2099-01-01T00:00:00Z')`);
    if (key) q.push(`INSERT INTO import_keys (user_id, key_hash, created) VALUES ('${id}', '${sha(key)}', '2026-11-01T00:00:00Z')`);
    if (opts.strava){ const ath = "ath-" + id; q.push(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${id}', '${ath}', '${ath}', 'r', 4102444800)`); }
    out.push({id, token, key, ath: opts.strava ? "ath-" + id : null});
  }
  for (let i = 0; i < q.length; i += 300) sql(q.slice(i, i + 300).join(";\n"));
  return out;
}
const call = (path, o = {}) => fetch(API + path, {method: o.method || "POST", headers: {"Content-Type": "application/json", ...(o.token ? {Authorization: "Bearer " + o.token} : {})}, ...(o.body !== undefined ? {body: JSON.stringify(o.body)} : {}), signal: o.signal})
  .then(async r => ({status: r.status, j: await r.json().catch(() => ({}))}));
const sync = (m, body, signal) => call("/api/apple/sync", {body: {key: m.key, ...body}, signal});
const me = m => call("/api/me", {method: "GET", token: m.token}).then(r => r.j);
const healthOn = (j, d) => (j.health || []).find(h => h.date === d) || {};
const count = q => sql(q)[0].n;
// one night of sleep stages, two HRV readings and a resting heart rate for the night ending on local day d
function night(d, seed = 0){
  const prev = new Date(Date.parse(d + "T12:00:00Z") - 864e5).toISOString().slice(0, 10), b = 22 + (seed % 2), mins = 15 + seed % 30;
  return {
    sleep: [{start: at(prev, b + ":" + String(mins).padStart(2, "0")), end: at(d, "02:10"), value: "Core"}, {start: at(d, "02:10"), end: at(d, "02:30"), value: "Awake"}, {start: at(d, "02:30"), end: at(d, "06:" + String(10 + seed % 40).padStart(2, "0")), value: "REM"}],
    hrv: [{date: at(d, "01:30"), value: (50 + seed % 20) + " ms"}, {date: at(d, "04:30"), value: (54 + seed % 20) + " ms"}],
    rhr: [{date: at(d, "08:00"), value: (48 + seed % 9) + " count/min"}]
  };
}
const expectNight = (d, seed = 0) => { const n = night(d, seed), ms = s => Date.parse(s.end) - Date.parse(s.start), asl = n.sleep.filter(s => s.value !== "Awake").reduce((a, s) => a + ms(s), 0);
  return {sleep_h: Math.round(asl / 36e5 * 100) / 100, hrv: Math.round(((50 + seed % 20) + (54 + seed % 20)) / 2), rhr: 48 + seed % 9}; };
const merge = (...ns) => ({sleep: ns.flatMap(n => n.sleep || []), hrv: ns.flatMap(n => n.hrv || []), rhr: ns.flatMap(n => n.rhr || []), workouts: ns.flatMap(n => n.workouts || [])});
const same = (h, e) => h.sleep_h === e.sleep_h && h.hrv === e.hrv && h.rhr === e.rhr;

try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }

  // ---------- 2. Shortcut end to end: setup code, first run, everything lands and shows ----------
  {
    const [m] = members(1);
    const c = await call("/api/apple/setup", {token: m.token});
    ok(c.status === 200 && /^msc_[0-9a-f]{40}$/.test(c.j.code), "the app gets a one-time setup code");
    const body = JSON.parse(fixture("shortcut_v2_week.json").replaceAll("@D0@", D(0)).replaceAll("@D1@", D(1)));
    const r = await call("/api/apple/sync", {body: {...body, code: c.j.code}});
    ok(r.status === 200 && r.j.ok && /^hk_[0-9a-f]{48}$/.test(r.j.key || ""), "first run trades the code for the Shortcut's own key", r.j);
    ok(/^Synced 1 day and 1 workout/.test(r.j.message || ""), "the Shortcut is told in plain words what synced", r.j.message);
    m.key = r.j.key;
    const j = await me(m), h = healthOn(j, D(0));
    ok(h.sleep_h === 7.37 && h.hrv === 61 && h.rhr === 52 && h.source === "apple", "sleep (watch stages joined, awake left out, in-bed ignored), HRV and resting HR show in the app", h);
    const w = (j.activities || []).filter(a => a.source === "apple");
    ok(w.length === 1 && w[0].type === "lift" && w[0].minutes === 45 && w[0].date === D(1) && w[0].cal === 310, "the Shortcut's workout shows in the app", w);
    ok(j.health_link && j.health_link.on && j.health_link.v2 && !!j.health_link.last_used && !j.health_link.err, "status: connected, last synced just now", j.health_link);
    const again = await call("/api/apple/sync", {body: {...body, code: c.j.code}});
    ok(again.status === 401 && /expired or was already used/.test(again.j.error || ""), "a setup code works once", again.j);
    // the real Shortcut keeps sending its used code next to the new key on the rest of its first run: the key wins
    const both = await call("/api/apple/sync", {body: {...body, key: r.j.key, code: c.j.code}});
    ok(both.status === 200 && both.j.ok && !both.j.key, "key plus an already-used code: the key works, no new key", both.j);

    // ---------- 3. the same post 5x at once is stored once ----------
    const before = count(`SELECT COUNT(*) AS n FROM health_samples WHERE user_id = '${m.id}'`);
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => sync(m, body)));
    ok(five.every(x => x.status === 200 && x.j.ok), "5 identical posts at once all answer ok", five.map(x => x.status));
    ok(five.reduce((a, x) => a + x.j.samples.new, 0) === 0 && count(`SELECT COUNT(*) AS n FROM health_samples WHERE user_id = '${m.id}'`) === before, "nothing new stored by the repeats (" + before + " samples)");
    ok(count(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${m.id}' AND source = 'apple'`) === 1, "the workout is still stored once");
    ok(same(healthOn(await me(m), D(0)), {sleep_h: 7.37, hrv: 61, rhr: 52}), "the day's numbers are unchanged by the repeats");
  }

  // ---------- 4. timeout, then retry ----------
  {
    const [m] = members(1, {key: true}), body = merge(night(D(2), 3));
    let threw = false; try { await sync(m, body, AbortSignal.timeout(3)); } catch(e){ threw = true; }
    ok(threw, "the first try times out on the phone's side");
    await sleep(800);
    const r = await sync(m, body);
    ok(r.status === 200 && r.j.ok, "the retry answers ok", r.j);
    ok(count(`SELECT COUNT(*) AS n FROM health_samples WHERE user_id = '${m.id}'`) === 5, "the night is stored once whether or not the timed-out try got through (5 samples)");
    ok(same(healthOn(await me(m), D(2)), expectNight(D(2), 3)), "and the day is right");
  }

  // ---------- 5. out-of-order days, a 7-day gap backfill ----------
  {
    const [m] = members(1, {key: true});
    for (const n of [3, 5, 4]) await sync(m, merge(night(D(n), n)));
    const j = await me(m);
    ok([3, 4, 5].every(n => same(healthOn(j, D(n)), expectNight(D(n), n))), "days sent out of order (3, 5, then 4 days ago) each land right");
    const [g] = members(1, {key: true});
    const r = await sync(g, merge(...[0, 1, 2, 3, 4, 5, 6].map(n => night(D(n), n))));
    const jg = await me(g);
    ok(r.j.ok && Object.keys(r.j.days).length === 7 && [0, 1, 2, 3, 4, 5, 6].every(n => same(healthOn(jg, D(n)), expectNight(D(n), n))), "after a week with no runs, one run backfills all 7 days", r.j.days);
  }

  // ---------- 6. bad, used or expired setup code; bad key ----------
  {
    const [m] = members(1);
    const bad = await call("/api/apple/sync", {body: {code: "msc_" + hex(20)}});
    ok(bad.status === 401 && /tap Connect again/.test(bad.j.error || ""), "a made-up setup code gets a clear 401", bad.j);
    const c = await call("/api/apple/setup", {token: m.token});
    sql(`UPDATE apple_setup SET created = '${new Date(Date.now() - 31 * 60e3).toISOString()}' WHERE user_id = '${m.id}'`);
    const old = await call("/api/apple/sync", {body: {code: c.j.code, ...night(D(0))}});
    ok(old.status === 401 && /expired/.test(old.j.error || ""), "a setup code older than 30 minutes is refused", old.j);
    ok(count(`SELECT COUNT(*) AS n FROM health_samples WHERE user_id = '${m.id}'`) === 0, "and nothing from that post is stored");
    const c2 = await call("/api/apple/setup", {token: m.token}), c3 = await call("/api/apple/setup", {token: m.token});
    const first = await call("/api/apple/sync", {body: {code: c2.j.code}});
    ok(first.status === 401, "asking for a new code replaces the old one");
    ok((await call("/api/apple/sync", {body: {code: c3.j.code}})).status === 200, "the newest code works");
    const nokey = await call("/api/apple/sync", {body: {key: "hk_" + hex(24), ...night(D(0))}});
    ok(nokey.status === 401 && /doesn't recognise this Shortcut/.test(nokey.j.error || ""), "an unknown key gets a clear 401", nokey.j);
    const nobody = await fetch(API + "/api/apple/sync", {method: "POST", headers: {"Content-Type": "application/json"}, body: "not json"});
    ok(nobody.status === 400, "a body that isn't JSON gets a 400, not a crash");
    const get = await fetch(API + "/api/apple/sync");
    ok(get.status === 405, "a GET is refused with a reason");
  }

  // ---------- 6a. first connect: an import that fails after the code is used keeps the connection (Dec 15) ----------
  // Matthew: "if the import fails after the setup code is used, keep the connection so the member doesn't have to tap Connect again"
  {
    const [m] = members(1);
    const c = await call("/api/apple/setup", {token: m.token});
    sql("CREATE TRIGGER ah_fail BEFORE INSERT ON health_samples BEGIN SELECT RAISE(ABORT, 'database busy'); END;");
    let r; try { r = await call("/api/apple/sync", {body: {code: c.j.code, ...night(D(0))}}); } finally { sql("DROP TRIGGER IF EXISTS ah_fail"); }
    ok(r.status === 200 && r.j.ok === false && /^hk_/.test(r.j.key || "") && /no need to tap Connect again/.test(r.j.message || ""), "a first import that fails still hands the Shortcut its key, with a plain message", r.j);
    const again = await call("/api/apple/sync", {body: {key: r.j.key, ...night(D(0))}});
    ok(again.status === 200 && again.j.ok && count(`SELECT COUNT(*) AS n FROM health_samples WHERE user_id = '${m.id}'`) > 0, "the Shortcut's next run with that key syncs, without a new setup code", again.j);
  }

  // ---------- 6b. a Shortcut workout gets its review (and "logged" notification) right away (Dec 11) ----------
  // Matthew: "My set should be getting the activity from every single integration ASAP". Garmin, Strava and the iPhone app's
  // own Apple Health sync already reviewed a new workout the moment it landed; the Shortcut path saved it and told nobody.
  {
    const [m] = members(1, {key: true});
    // a member with a plan (a review is written against the plan; members without one have nothing to review against)
    const prof = JSON.stringify({name: "T", goal: "half", start: D(14), raceDate: D(-70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6});
    sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${m.id}', '${prof}', '${D(14)}T12:00:00.000Z')`);
    const r = await sync(m, {workouts: [{start: at(D(0), "06:05"), duration: "41 min", type: "Running", distance: "4.2 mi", energy: "430 kcal"}]});
    ok(r.status === 200 && r.j.workouts && r.j.workouts.new === 1, "a Shortcut post with today's run stores it", r.j);
    let n = 0; for (let i = 0; i < 40 && !n; i++){ await sleep(250); n = count(`SELECT COUNT(*) AS n FROM reviews WHERE user_id = '${m.id}'`); }
    ok(n === 1, "and the run is reviewed within 10 seconds, without waiting for the app to open", n);
    const again = await sync(m, {workouts: [{start: at(D(0), "06:05"), duration: "41 min", type: "Running", distance: "4.2 mi", energy: "430 kcal"}]});
    await sleep(1500);
    ok(again.j.workouts.new === 0 && count(`SELECT COUNT(*) AS n FROM reviews WHERE user_id = '${m.id}'`) === 1, "the same run sent again is not reviewed (or announced) twice", again.j.workouts);
  }

  // ---------- 7. partial post, empty run, empty day ----------
  {
    const [m] = members(1, {key: true});
    const r = await sync(m, {hrv: [{date: at(D(1), "03:00"), value: "70 ms"}], sleep: [{start: "last night", end: "this morning", value: "Core"}], rhr: [{date: at(D(1), "08:00"), value: "900 count/min"}]});
    ok(r.status === 200 && r.j.ok && healthOn(await me(m), D(1)).hrv === 70, "a partial post saves the good part (HRV)", r.j);
    ok(r.j.skipped["sleep: date not readable"] === 1 && r.j.skipped["rhr: value out of range"] === 1, "and says what it skipped and why", r.j.skipped);
    const junk = await sync(m, {sleep: [{start: "?", end: "?"}]});
    ok(junk.status === 200 && junk.j.ok === false && /Nothing readable came in/.test(junk.j.message), "a post with nothing readable says so (never a silent ok)", junk.j);
    ok(/Nothing readable/.test((await me(m)).health_link.err || ""), "and the app's status shows the problem");
    const empty = await sync(m, {});
    ok(empty.status === 200 && empty.j.ok && /Synced \d+ days? to Mileset|Turn On All/.test(empty.j.message), "an empty run is fine and says what Mileset holds (or where the Health switch is)", empty.j.message);
    const jm = await me(m);
    ok(!jm.health_link.err && Date.now() - Date.parse(jm.health_link.last_used) < 60e3, "an empty run still counts as synced and clears the old problem");
    ok(!(jm.health || []).some(h => h.date === D(4)), "an empty day stays empty (no made-up numbers)");
  }

  // ---------- 8. time zones: phone offsets win, the member's zone fills in, US format ----------
  {
    const [m] = members(1, {key: true});
    const r = await sync(m, {tz: "Asia/Tokyo", hrv: [{date: D(1) + "T23:30:00+09:00", value: "66 ms"}, {date: D(2) + "T09:00:00", value: "40 ms"}]});
    const j = await me(m);
    ok(r.j.ok && healthOn(j, D(1)).hrv === 66, "a sample with a +09:00 offset keeps its own day", r.j.days);
    ok(healthOn(j, D(2)).hrv === 40, "a sample with no offset uses the time zone the Shortcut sent");
    const [u] = members(1, {key: true}), dd = new Date(D(1) + "T12:00:00Z"), us = dd.toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric", timeZone: "UTC"}) + " at 3:15 AM";
    const r2 = await sync(u, {hrv: [{date: us, value: "59 ms"}]});
    ok(r2.j.ok && healthOn(await me(u), D(1)).hrv === 59, "\"" + us + "\" (the iPhone's default format) is read in the member's zone", r2.j);
  }

  // ---------- 9. Apple Watch through Strava, end to end ----------
  const run = (id, d, extra = {}) => { const det = JSON.parse(fixture("strava_apple_watch_run.json").replaceAll("@DAY@", d)); det.id = id; Object.assign(det, extra); strava.details[id] = det;
    return {id, name: det.name, sport_type: det.sport_type, type: det.type, distance: det.distance, moving_time: det.moving_time, start_date_local: det.start_date_local, start_date: det.start_date, average_heartrate: det.average_heartrate, map: {summary_polyline: ""}}; };
  {
    const [m, g] = members(2, {strava: true});
    const r0 = await call("/api/apple/strava", {token: m.token});
    ok(r0.status === 200 && r0.j.apple_on && !r0.j.apple_seen, "choosing the Strava path before any Apple Watch workout: waiting", r0.j);
    strava.acts[m.ath] = [run(13000000001, D(1))];
    const wh = await call("/api/strava/webhook", {body: {object_type: "activity", aspect_type: "create", owner_id: m.ath, object_id: 13000000001}});
    ok(wh.status === 200, "Strava's webhook for the new Apple Watch run is accepted");
    let j = null; for (let i = 0; i < 20; i++){ await sleep(500); j = await me(m); if (j.strava && j.strava.apple_seen) break; }
    const sa = (j.activities || []).filter(a => a.source === "strava");
    ok(sa.length === 1 && sa[0].type === "run" && Math.abs(sa[0].mi - 5) < 0.01 && sa[0].date === D(1), "the run lands in the app", sa);
    ok(!!j.strava.apple_seen && j.strava.apple_on, "\"Apple Health connected\": the run was recorded on an Apple Watch", j.strava);
    // a Garmin watch on Strava is not mistaken for an Apple Watch
    sql(`UPDATE strava_links SET apple_on = '2026-12-07' WHERE user_id = '${g.id}'`);
    strava.acts[g.ath] = [run(13000000002, D(1), {device_name: "Garmin Forerunner 265", external_id: "garmin_ping_1234"})];
    await call("/api/strava/webhook", {body: {object_type: "activity", aspect_type: "create", owner_id: g.ath, object_id: 13000000002}});
    let jg = null; for (let i = 0; i < 12; i++){ await sleep(500); jg = await me(g); if ((jg.activities || []).length) break; }
    ok((jg.activities || []).length === 1 && !jg.strava.apple_seen, "a Garmin run through Strava does not flip Apple Health on", jg.strava);

    // ---------- 10. a workout from both Strava and the Shortcut is counted once (both orders) ----------
    m.key = "hk_" + hex(24); sql(`INSERT INTO import_keys (user_id, key_hash, created) VALUES ('${m.id}', '${sha(m.key)}', '2026-11-01')`);
    const twin = {workouts: [{start: at(D(1), "06:41"), duration: "44 min", type: "Running", distance: "5.01 mi", energy: "540 kcal"}]};
    const t1 = await sync(m, twin);
    ok(t1.j.ok && t1.j.workouts.already_here === 1 && t1.j.workouts.new === 0, "Strava first, then the Shortcut: the Shortcut's copy is not added", t1.j.workouts);
    ok(count(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${m.id}' AND date = '${D(1)}' AND type = 'run'`) === 1, "one run that day");
    const [s2] = members(1, {strava: true, key: true});
    const t2 = await sync(s2, twin);
    ok(t2.j.workouts.new === 1, "Shortcut first: its copy is stored");
    strava.acts[s2.ath] = [run(13000000003, D(1))];
    const sy = await call("/api/strava/sync", {token: s2.token});
    ok(sy.status === 200, "then Strava syncs the same run", sy.j);
    ok(count(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${s2.id}' AND date = '${D(1)}' AND type = 'run'`) === 1, "still one run that day (Strava's copy is skipped)");
  }

  // ---------- 10b. history on connect: the first run backfills 90 days in three 30-day posts ----------
  {
    const [m] = members(1);
    const c = await call("/api/apple/setup", {token: m.token});
    // a realistic watch night: 12 sleep stages, 8 HRV readings a night, one resting HR, a workout every other day
    const full = n => { const d = D(n), prev = D(n + 1), st = [], hrv = [];
      let t = Date.parse(at(prev, "22:40")); const stages = ["Core", "Deep", "Core", "REM", "Awake", "Core", "Deep", "REM", "Core", "REM", "Awake", "Core"];
      for (const v of stages){ const len = (v === "Awake" ? 6 : 38) * 60e3; st.push({start: new Date(t).toISOString().replace(".000Z", "Z"), end: new Date(t + len).toISOString().replace(".000Z", "Z"), value: v, source: "Apple Watch"}); t += len; }
      for (let i = 0; i < 8; i++) hrv.push({date: at(d, "0" + i + ":15"), value: (45 + (n + i) % 25) + " ms"});
      return {sleep: st, hrv, rhr: [{date: at(d, "08:00"), value: (50 + n % 7) + " count/min"}], workouts: n % 2 ? [] : [{start: at(d, "06:00"), duration: "40 min", type: "Running", distance: "4 mi"}]}; };
    const expH = n => { const st = full(n).sleep.filter(x => x.value !== "Awake"); return Math.round(st.reduce((a, x) => a + Date.parse(x.end) - Date.parse(x.start), 0) / 36e5 * 100) / 100; };
    const chunks = [[0, 29], [30, 59], [60, 89]], times = [];
    let key = null, size = 0, allOk = true;
    for (const [a, z] of chunks){
      const body = merge(...Array.from({length: z - a + 1}, (_, i) => full(a + i)));
      size = Math.max(size, JSON.stringify(body).length);
      const t0 = Date.now(), r = await call("/api/apple/sync", {body: {...body, ...(key ? {key} : {code: c.j.code})}}); times.push(Date.now() - t0);
      if (!key) key = r.j.key; if (!(r.status === 200 && r.j.ok)) { allOk = false; console.log("   ", r.status, JSON.stringify(r.j).slice(0, 200)); }
    }
    console.log(`   history: 3 posts of 30 days, largest ${Math.round(size / 1024)} KB, ${times.join(" / ")} ms`);
    ok(allOk && !!key, "the first run's three 30-day posts all land (the first one trades the setup code)");
    m.key = key;
    const n90 = count(`SELECT COUNT(DISTINCT date) AS n FROM health_daily WHERE user_id = '${m.id}' AND sleep_h IS NOT NULL`);
    ok(n90 === 90, "90 days of sleep, HRV and resting HR stored from day one", n90);
    const rows = sql(`SELECT date, sleep_h, hrv, rhr FROM health_daily WHERE user_id = '${m.id}'`), byD = Object.fromEntries(rows.map(r => [r.date, r]));
    const off90 = [0, 17, 45, 89].filter(n => !byD[D(n)] || byD[D(n)].sleep_h !== expH(n) || byD[D(n)].rhr !== 50 + n % 7);
    ok(!off90.length, "spot days across the 90 (today, 17, 45 and 89 days ago) have exactly the right numbers", off90);
    ok(count(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${m.id}' AND source = 'apple'`) === 45, "45 workouts from the last 90 days stored once each");
    const again = await sync(m, merge(...Array.from({length: 30}, (_, i) => full(i))));
    ok(again.j.ok && again.j.samples.new === 0 && again.j.workouts.new === 0, "re-sending the first 30 days adds nothing");
    const ancient = await sync(m, {hrv: [{date: "2025-06-01T03:00:00-04:00", value: "60 ms"}]});
    ok(ancient.j.skipped["hrv: older than 400 days"] === 1, "a sample older than about a year is skipped, with the reason", ancient.j.skipped);
  }

  // ---------- 11. load: 100 members at once ----------
  if (!process.env.SKIP_LOAD){
    const crowd = members(100, {key: true}), body = n => merge(night(D(0), n), night(D(1), n + 1));
    const one = Date.now(); await sync(crowd[0], body(0)); const base = Date.now() - one;
    const t0 = Date.now(), times = [];
    const res = await Promise.all(crowd.slice(1).map((m, i) => { const s = Date.now(); return sync(m, body(i + 1)).then(r => { times.push(Date.now() - s); return r; }); }));
    const wall = Date.now() - t0; times.sort((a, b) => a - b);
    const p50 = times[Math.floor(times.length * .5)], p95 = times[Math.floor(times.length * .95)], bad = res.filter(r => r.status !== 200 || !r.j.ok);
    console.log(`   load: 99 at once, single run ${base} ms, p50 ${p50} ms, p95 ${p95} ms, max ${times[times.length - 1]} ms, all done in ${wall} ms`);
    ok(!bad.length, "100 members syncing at once: no errors", bad.slice(0, 3).map(r => r.status + " " + JSON.stringify(r.j).slice(0, 120)));
    ok(p95 < 8000, "p95 under 8 s on the local test server (single run " + base + " ms)");
    ok(count(`SELECT COUNT(*) AS n FROM health_samples WHERE user_id IN (${crowd.map(m => "'" + m.id + "'").join(",")})`) === 1000, "every member's 10 samples stored, none doubled (1000)");
    const spot = await me(crowd[57]);
    ok(same(healthOn(spot, D(0)), expectNight(D(0), 57)), "a member picked from the crowd has exactly their own numbers");
  }

  // ---------- 12. soak: 14 simulated days, 3 missed runs ----------
  {
    const [m] = members(1, {key: true}), DAYS = 14, MISSED = new Set([10, 6, 5]);   // days ago when the Shortcut didn't run
    const wk = n => n % 2 ? [] : [{start: at(D(n), "06:00"), duration: (30 + n) + " min", type: n % 4 ? "Running" : "Cycling", distance: (3 + n / 10) + " mi", energy: (300 + n) + " kcal"}];
    let runs = 0, statuses = [], limited = 0;
    for (let k = DAYS - 1; k >= 0; k--){
      if (MISSED.has(k)) continue;
      // the run on day k sends the last 7 days as of that day: nights k+6 .. k and their workouts
      const span = [0, 1, 2, 3, 4, 5, 6].map(i => k + i).filter(n => n <= DAYS - 1);
      const post = merge(...span.map(n => ({...night(D(n), n), workouts: wk(n)})));
      let r = await sync(m, post);
      // 14 days squeezed into a minute or two meets the 10-a-minute limit per Shortcut: wait it out and send again
      if (r.status === 429){ limited++; await sleep(61000); r = await sync(m, post); }
      runs++; statuses.push(r.status === 200 && r.j.ok ? true : r.status + " " + (r.j.error || r.j.message));
    }
    ok(statuses.every(x => x === true), runs + " runs over 14 simulated days, all ok" + (limited ? " (" + limited + " waited out the per-Shortcut limit, then resent)" : ""), statuses.filter(x => x !== true));
    const j = await me(m), wrong = [];
    for (let n = 0; n < DAYS; n++) if (!same(healthOn(j, D(n)), expectNight(D(n), n))) wrong.push(D(n));
    ok(!wrong.length, "all 14 days have exactly the right sleep, HRV and resting HR (missed days filled by later runs)", wrong);
    ok(count(`SELECT COUNT(*) AS n FROM health_samples WHERE user_id = '${m.id}'`) === DAYS * 5, "zero lost or doubled samples: " + DAYS * 5 + " stored");
    const wn = [...Array(DAYS).keys()].filter(n => !(n % 2)).length;
    ok(count(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${m.id}' AND source = 'apple'`) === wn, "zero lost or doubled workouts: " + wn + " stored");
    ok(count(`SELECT COUNT(*) AS n FROM health_daily WHERE user_id = '${m.id}'`) === DAYS, "one row per day, 14 days");
  }
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { stop(); }
console.log(failed ? `\n${failed} failed, ${passed} passed` : `\nall ${passed} Apple Health v2 checks passed`);
process.exit(failed ? 1 : 0);
