// More devices (Oura, WHOOP, COROS, Polar, Suunto, Wahoo), Dec 3, 2026. Runs its own local API against a fake Oura and a
// fake WHOOP and a throwaway local database, so it never touches live data or the real services. Checks: a device stays
// hidden until its keys are set (COROS stays hidden until its docs are checked), the sign-in round trip, the first sync
// (sleep, HRV, resting heart rate, recovery, workouts), Garmin winning over a device, a device replacing a Strava copy
// (keeping what the member added), Apple Health only filling gaps, and disconnect telling the maker and deleting the data.
//   cd api && node ../tests/devices.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";

const PORT = 8797, MOCK = 9917, API = "http://127.0.0.1:" + PORT, M = "http://127.0.0.1:" + MOCK;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// the local server drops idle connections while the slow database inserts run; retry once on a closed socket
const fetch = async (u, o) => { try { return await globalThis.fetch(u, o); } catch(e){ if (!/closed|ECONNRESET|socket/i.test(String(e && e.cause && (e.cause.message || e.cause.code)))) throw e; await sleep(300); return globalThis.fetch(u, o); } };
const day = k => new Date(Date.now() - k * 864e5).toISOString().slice(0, 10);
const Y = day(1), Y2 = day(2), Y3 = day(3), Y4 = day(4);
const hits = []; let ringOther = false;

// fake Oura under /oura and fake WHOOP under /whoop
const mock = http.createServer((req, res) => {
  const u = req.url.split("?")[0], send = (code, body) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(JSON.stringify(body)); };
  hits.push(req.method + " " + u + (req.headers["user-agent"] ? "" : " (no user-agent)"));
  if (u === "/oura/oauth/token") return send(200, {access_token: "oura-tok", refresh_token: "oura-r", expires_in: 86400});
  if (u === "/oura/oauth/revoke") return send(200, {});
  if (u === "/oura/v2/usercollection/personal_info") return send(200, {id: "oura-user-1"});
  if (u === "/oura/v2/usercollection/daily_sleep") return send(200, {data: [{day: Y, score: 85}], next_token: null});
  if (u === "/oura/v2/usercollection/daily_readiness") return send(200, {data: [{day: Y, score: 81}]});
  if (u === "/oura/v2/usercollection/sleep") return send(200, {data: [
    {day: Y, type: "long_sleep", total_sleep_duration: 27000, lowest_heart_rate: 48, average_hrv: 70, deep_sleep_duration: 5400, rem_sleep_duration: 6300, light_sleep_duration: 15300, awake_time: 1200},
    {day: Y, type: "rest", total_sleep_duration: 1800, lowest_heart_rate: 60, average_hrv: 20},   // a nap: ignored
    {day: Y3, type: "long_sleep", total_sleep_duration: 28800, lowest_heart_rate: 47, average_hrv: 72},
    {day: Y4, type: "long_sleep", total_sleep_duration: 25200, lowest_heart_rate: 49, average_hrv: 66}]});
  if (u === "/oura/v2/usercollection/workout") return send(200, {data: [
    {id: "ow1", activity: "running", start_datetime: Y + "T07:00:00-05:00", end_datetime: Y + "T07:45:00-05:00", distance: 8046.7, calories: 500, intensity: "hard"},
    ...(ringOther ? [{id: "ow2", activity: "other", start_datetime: Y + "T17:02:00-05:00", end_datetime: Y + "T17:48:00-05:00", distance: 0, calories: 210}] : [])]});
  if (u === "/whoop/oauth/oauth2/token") return send(200, {access_token: "whoop-tok", refresh_token: "whoop-r", expires_in: 3600});
  if (u === "/whoop/developer/v2/user/profile/basic") return send(200, {user_id: 777});
  if (u === "/whoop/developer/v2/user/access") return send(204, {});
  if (u === "/whoop/developer/v2/activity/sleep") return send(200, {records: [{id: "s1", nap: false, start: Y3 + "T03:00:00Z", end: Y2 + "T11:00:00Z", timezone_offset: "-05:00",
    score: {sleep_performance_percentage: 90, stage_summary: {total_in_bed_time_milli: 8 * 3600e3, total_awake_time_milli: 1800e3, total_slow_wave_sleep_time_milli: 6000e3, total_rem_sleep_time_milli: 5400e3, total_light_sleep_time_milli: 15600e3}}}], next_token: null});
  if (u === "/whoop/developer/v2/recovery") return send(200, {records: [{sleep_id: "s1", score_state: "SCORED", score: {recovery_score: 60, resting_heart_rate: 50, hrv_rmssd_milli: 65.4}}]});
  if (u === "/whoop/developer/v2/activity/workout") return send(200, {records: [{id: "ww1", sport_name: "running", start: Y2 + "T12:00:00Z", end: Y2 + "T12:40:00Z", timezone_offset: "-05:00",
    score: {distance_meter: 6437, kilojoule: 2000, average_heart_rate: 150, max_heart_rate: 170}},
    {id: "ww2", sport_name: "weightlifting", start: Y2 + "T21:00:00Z", end: Y2 + "T21:50:00Z", timezone_offset: "-05:00", score_state: "SCORED",
    score: {strain: 12.34, kilojoule: 1200, average_heart_rate: 118, max_heart_rate: 151, zone_durations: {zone_zero_milli: 60000, zone_one_milli: 600000, zone_two_milli: 1200000, zone_three_milli: 900000, zone_four_milli: 240000, zone_five_milli: 0}}}]});
  send(404, {});
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "dev-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const vars = {OURA_CLIENT_ID: "oura-id", OURA_CLIENT_SECRET: "oura-secret", OURA_BASE: M + "/oura", WHOOP_CLIENT_ID: "whoop-id", WHOOP_CLIENT_SECRET: "whoop-secret", WHOOP_BASE: M + "/whoop",
  COROS_CLIENT_ID: "coros-id", COROS_CLIENT_SECRET: "coros-secret"};
const dev = spawn("npx", ["wrangler", "dev", "--var", "PAYWALL_ENABLED:off", "--var", "AI_ASK_ALL:0", "--var", "PAYWALL_ENABLED:off", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, ...Object.entries(vars).flatMap(([k, v]) => ["--var", k + ":" + v])], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
const H = token => ({"Content-Type": "application/json", Origin: "http://localhost:8000", Authorization: "Bearer " + token});

// one sign-in: start, then the maker sends the member back with a code
async function connect(token, id){
  const s = await (await fetch(API + "/api/device/" + id + "/start", {method: "POST", headers: H(token)})).json();
  const url = new URL(s.url || "http://x/"), st = url.searchParams.get("state");
  ok(url.searchParams.get("client_id") === id + "-id" && /\/api\/device\/[a-z]+\/callback$/.test(url.searchParams.get("redirect_uri") || "") && st && st.length >= 8, id + ": start gives the maker's sign-in page with our redirect and a state");
  const r = await fetch(API + "/api/device/" + id + "/callback?state=" + st + "&code=c", {redirect: "manual"});
  ok(r.status === 302 && new RegExp("device=" + id + "&r=connected").test(r.headers.get("location") || ""), id + ": callback sends the member back connected");
  for (let i = 0; i < 30; i++){ await sleep(500); if (sql(`SELECT 1 FROM events WHERE kind = 'device_sync' AND detail LIKE '${id} %'`).length) break; }
}

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "dev-" + Date.now() + "@example.com", password: "Devices-test-123!", name: "Dev", agree: true})});
  const {token} = await r.json(); ok(!!token, "signed up a throwaway local member");
  const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id;

  // hidden until set up
  let me = await (await fetch(API + "/api/me", {headers: H(token)})).json();
  const av = Object.fromEntries((me.devices || []).map(d => [d.id, d.available]));
  ok(av.oura === true && av.whoop === true, "Oura and WHOOP show once their keys are set");
  ok(av.polar === false && av.suunto === false && av.wahoo === false, "devices without keys stay hidden");
  ok(av.coros === false, "COROS stays hidden even with keys until its docs are checked");
  const nope = await fetch(API + "/api/device/polar/start", {method: "POST", headers: H(token)});
  ok(nope.status === 503, "starting a device that isn't set up is refused");

  // a stale or wrong state never links anything
  sql(`INSERT INTO oauth_states (state, user_id, created, provider) VALUES ('wrongdev123', '${uid}', '${new Date().toISOString()}', 'whoop')`);
  const wr = await fetch(API + "/api/device/oura/callback?state=wrongdev123&code=c", {redirect: "manual"});
  ok(/r=expired/.test(wr.headers.get("location") || "") && !sql("SELECT 1 FROM device_links").length, "a state made for another device is refused");

  // Dec 31: WHOOP is full at 10. Whoever is already linked can still sign in again. Oura lifted its limit, so nobody is turned away.
  const at = new Date().toISOString(), start = id => fetch(API + "/api/device/" + id + "/start", {method: "POST", headers: H(token)});
  const ten = [...Array(10).keys()];
  sql("INSERT INTO users (id, email, pass_hash, salt, created) VALUES " + ten.map(i => `('full-${i}', 'full-${i}@example.com', 'x', 'x', '${at}')`).join(", "));
  sql("INSERT INTO device_links (user_id, provider, ext_user_id, access_token, connected, status) VALUES " + ten.flatMap(i => ["whoop", "oura"].map(p => `('full-${i}', '${p}', 'x${i}', 't', '${at}', 'ok')`)).join(", "));
  { const o = await start("oura"), oj = await o.json(); ok(o.status === 200 && !!oj.url, "Oura with 10 linked: the next member can still link " + o.status); }
  for (const [p, n] of [["whoop", "WHOOP"]]){
    const full = await start(p), fj = await full.json();
    ok(full.status === 409 && (fj.error || "").startsWith(n + " is full for now") && !fj.url, n + " at 10: a new member is told it's full, no sign-in opens " + JSON.stringify(fj));
    ok(!sql(`SELECT 1 FROM oauth_states WHERE user_id = '${uid}' AND provider = '${p}' AND state != 'wrongdev123'`).length, n + " at 10: no sign-in was started");
    sql(`UPDATE device_links SET user_id = '${uid}', status = 'reconnect' WHERE user_id = 'full-0' AND provider = '${p}'`);
    ok(!!(await (await start(p)).json()).url, n + " at 10: someone already linked can sign in again");
    sql(`DELETE FROM device_links WHERE user_id = '${uid}'`);
    ok(!!(await (await start(p)).json()).url, n + " at 9: the next member can link");
  }
  sql("DELETE FROM device_links"); sql("DELETE FROM users WHERE id LIKE 'full-%'"); sql("DELETE FROM oauth_states");

  // what's already there before the first sync
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, start_local, title, rpe, created) VALUES ('stv1', '${uid}', 'strava', 's-99', '${Y}', 'run', 'Morning Run', 5.02, 43, '${Y}T07:02', 'Tempo with Sam', 7, '${new Date().toISOString()}')`);
  sql(`INSERT INTO reviews (activity_id, user_id, date, data, created) VALUES ('stv1', '${uid}', '${Y}', '{"headline":"Done"}', '${new Date().toISOString()}')`);
  // the same run from Apple Health as well (Dec 15, build 9 audit: only the Strava copy was replaced, the Apple one stayed as a second workout)
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, start_local, created) VALUES ('ap1', '${uid}', 'apple', 'a-1', '${Y}', 'run', 'Outdoor Run', 5.0, 44, '${Y}T07:01', '${new Date().toISOString()}')`);
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, start_local, created) VALUES ('gm1', '${uid}', 'garmin', 'g-1', '${Y2}', 'run', 'Run', 4.01, 40, '${Y2}T07:01', '${new Date().toISOString()}')`);
  sql(`INSERT INTO health_daily (user_id, date, sleep_h, rhr, source, updated) VALUES ('${uid}', '${Y3}', 6, 52, 'garmin', '${new Date().toISOString()}')`);
  sql(`INSERT INTO health_daily (user_id, date, steps, source, updated) VALUES ('${uid}', '${Y4}', 9000, 'apple', '${new Date().toISOString()}')`);

  await connect(token, "oura");
  const link = sql(`SELECT ext_user_id, refresh_token, status FROM device_links WHERE user_id = '${uid}' AND provider = 'oura'`)[0] || {};
  ok(link.ext_user_id === "oura-user-1" && link.refresh_token === "oura-r" && link.status === "ok", "Oura link saved with the member's Oura id");
  const hy = sql(`SELECT * FROM health_daily WHERE user_id = '${uid}' AND date = '${Y}'`)[0] || {};
  ok(hy.source === "oura" && hy.sleep_h === 7.5 && hy.rhr === 48 && hy.hrv === 70 && hy.sleep_score === 85 && hy.recovery === 81, "Oura night saved: sleep, resting HR, HRV, sleep score, readiness (naps left out) " + JSON.stringify(hy));
  const h3 = sql(`SELECT * FROM health_daily WHERE user_id = '${uid}' AND date = '${Y3}'`)[0] || {};
  ok(h3.source === "garmin" && h3.sleep_h === 6 && h3.rhr === 52 && h3.hrv === null, "a Garmin day is left alone by Oura " + JSON.stringify(h3));
  const h4 = sql(`SELECT * FROM health_daily WHERE user_id = '${uid}' AND date = '${Y4}'`)[0] || {};
  ok(h4.source === "oura" && h4.sleep_h === 7 && h4.steps === 9000, "Oura fills an Apple Health day and keeps its steps " + JSON.stringify(h4));
  const oa = sql(`SELECT * FROM activities WHERE user_id = '${uid}' AND source = 'oura'`);
  ok(oa.length === 1 && oa[0].date === Y && oa[0].type === "run" && oa[0].minutes === 45 && oa[0].mi === 5 && oa[0].start_local === Y + "T07:00", "Oura workout saved as a 5 mi, 45 min run " + JSON.stringify(oa[0]));
  ok(oa[0] && oa[0].title === "Tempo with Sam" && oa[0].rpe === 7, "what the member added to the Strava copy moved to the Oura copy");
  ok(!sql("SELECT 1 FROM activities WHERE id = 'stv1'").length && !sql("SELECT 1 FROM reviews WHERE activity_id = 'stv1'").length, "the Strava copy and its review are gone");
  ok(!sql("SELECT 1 FROM activities WHERE id = 'ap1'").length, "the Apple Health copy of the same run is gone too (one workout, not two)");
  ok(!hits.some(h => /no user-agent/.test(h)), "every call to Oura sends a User-Agent");

  ok(oa[0] && JSON.parse(oa[0].stats || "{}").int === "hard", "Oura's effort word is kept for the workout page " + (oa[0] || {}).stats);

  // a Garmin day and workout beat WHOOP
  await connect(token, "whoop");
  const h2 = sql(`SELECT * FROM health_daily WHERE user_id = '${uid}' AND date = '${Y2}'`)[0] || {};
  ok(h2.source === "whoop" && h2.sleep_h === 7.5 && h2.recovery === 60 && h2.rhr === 50 && h2.hrv === 65 && h2.sleep_score === 90, "WHOOP night lands on the day you woke up, with recovery " + JSON.stringify(h2));
  ok(!sql(`SELECT 1 FROM activities WHERE user_id = '${uid}' AND source = 'whoop' AND type = 'run'`).length && sql("SELECT 1 FROM activities WHERE id = 'gm1'").length, "a WHOOP workout already here from Garmin is skipped, Garmin's stays");
  const ws = JSON.parse((sql(`SELECT stats FROM activities WHERE user_id = '${uid}' AND source = 'whoop'`)[0] || {}).stats || "{}");
  ok(ws.strain === 12.3 && JSON.stringify(ws.z) === "[60,600,1200,900,240,0]", "WHOOP's strain and time in zones are kept for the workout page " + JSON.stringify(ws));

  // the app's view
  me = await (await fetch(API + "/api/me", {headers: H(token)})).json();
  const om = (me.devices || []).find(d => d.id === "oura") || {};
  ok(om.connected === true && !!om.last_sync && om.reconnect === false, "/api/me shows Oura linked with its last sync");
  ok((me.health || []).some(x => x.date === Y && x.recovery === 81), "/api/me sends the recovery score to the app");
  // sleep stages (Dec 21): only nights whose own tracker sent stages carry them, in minutes
  const HM = (me.health || []).reduce((m, x) => (m[x.date] = x, m), {});
  ok(HM[Y] && HM[Y].deep_m === 90 && HM[Y].rem_m === 105 && HM[Y].light_m === 255 && HM[Y].awake_m === 20, "/api/me sends Oura's sleep stages for that night " + JSON.stringify(HM[Y]));
  ok(HM[Y2] && HM[Y2].deep_m === 100 && HM[Y2].rem_m === 90 && HM[Y2].light_m === 260 && HM[Y2].awake_m === 30, "/api/me sends WHOOP's sleep stages for its night " + JSON.stringify(HM[Y2]));
  ok(HM[Y3] && HM[Y3].deep_m === undefined && HM[Y4] && HM[Y4].deep_m === undefined, "nights whose tracker sent no stages carry none (no guessing)");
  ok((me.activities || []).some(a => a.source === "oura"), "/api/me lists the Oura workout");
  const sy = await fetch(API + "/api/device/oura/sync", {method: "POST", headers: H(token)});
  ok(sy.ok && (await sy.json()).fresh === 0, "sync now works and finds nothing new the second time");
  ok(sql(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${uid}' AND source = 'oura'`)[0].n === 1, "a second sync doesn't duplicate the workout");
  const ev = sql("SELECT detail FROM events WHERE kind LIKE 'device%'");
  ok(ev.length && ev.every(e => e.detail !== "[removed]"), "device events log plain codes " + JSON.stringify(ev.map(e => e.detail)));

  // Dec 22: a workout started on the ring as "Other" that the Apple Watch recorded as Strength is one workout, a strength one
  const T5 = day(1) + "T17:0", acts5 = async () => sql(`SELECT source, type, name, sport, minutes FROM activities WHERE user_id = '${uid}' AND start_local LIKE '${Y}T1%' ORDER BY start_local`);
  ringOther = true;
  const wk = (b, tz = "America/New_York") => fetch(API + "/api/healthkit/sync", {method: "POST", headers: H(token), body: JSON.stringify({tz, workouts: b})}).then(r => r.json());
  const watchLift = {uuid: "11111111-2222-3333-4444-555555555555", type: "Traditional Strength Training", start: T5 + "4:00-05:00", end: T5.slice(0, -1) + "48:00-05:00", duration: "44 min"};
  // ring first, then the watch
  await fetch(API + "/api/device/oura/sync", {method: "POST", headers: H(token)});
  let a5 = await acts5(); ok(a5.length === 1 && a5[0].type === "other", "the ring's workout comes in as Other " + JSON.stringify(a5));
  const h5 = await wk([watchLift]); a5 = await acts5();
  ok(h5.workouts && h5.workouts.already_here === 1 && h5.workouts.new === 0 && a5.length === 1 && a5[0].source === "oura" && a5[0].type === "lift" && a5[0].name === "Traditional Strength Training" && a5[0].minutes === 46, "the watch's copy isn't added twice, it names the ring's " + JSON.stringify([h5.workouts, a5]));
  await fetch(API + "/api/device/oura/sync", {method: "POST", headers: H(token)}); a5 = await acts5();
  ok(a5.length === 1 && a5[0].type === "lift" && a5[0].name === "Traditional Strength Training", "the next ring sync doesn't turn it back into Other " + JSON.stringify(a5));
  // watch first, then the ring
  sql(`DELETE FROM activities WHERE user_id = '${uid}' AND start_local LIKE '${Y}T1%'`);
  await wk([watchLift]); a5 = await acts5(); ok(a5.length === 1 && a5[0].source === "apple" && a5[0].type === "lift", "watch first: saved as strength " + JSON.stringify(a5));
  await fetch(API + "/api/device/oura/sync", {method: "POST", headers: H(token)}); a5 = await acts5();
  ok(a5.length === 1 && a5[0].source === "oura" && a5[0].type === "lift" && a5[0].name === "Traditional Strength Training", "then the ring: one workout, still strength " + JSON.stringify(a5));
  const again = await wk([watchLift, {...watchLift, uuid: "11111111-2222-3333-4444-666666666666", type: "Yoga", start: Y + "T19:00:00-05:00", end: Y + "T19:30:00-05:00", duration: "30 min"}]); a5 = await acts5();
  ok(again.workouts.new === 1 && a5.length === 2 && a5[1].name === "Yoga", "a different workout later that day is still added " + JSON.stringify(a5));
  sql(`DELETE FROM activities WHERE user_id = '${uid}' AND start_local LIKE '${Y}T1%'`); ringOther = false;

  // sleep source (Dec 5): with two or more sleep trackers the member picks which one Mileset uses
  sql(`INSERT INTO health_nights (user_id, date, source, sleep_h, rhr, updated) VALUES ('${uid}', '${Y3}', 'garmin', 6, 52, '${new Date().toISOString()}')`);
  const on3 = sql(`SELECT * FROM health_nights WHERE user_id = '${uid}' AND date = '${Y3}' AND source = 'oura'`)[0] || {};
  ok(on3.sleep_h === 8 && on3.rhr === 47 && on3.hrv === 72, "Oura's own night is kept on a Garmin day " + JSON.stringify(on3));
  const PUT = b => fetch(API + "/api/settings", {method: "PUT", headers: H(token), body: JSON.stringify(b)}).then(r => r.json());
  const day3 = async () => ((await (await fetch(API + "/api/me", {headers: H(token)})).json()).health || []).reduce((m, x) => (m[x.date] = x, m), {});
  me = await (await fetch(API + "/api/me", {headers: H(token)})).json();
  ok(me.sleep && me.sleep.pref === null && ["garmin", "oura", "whoop"].every(x => me.sleep.sources.includes(x)), "/api/me lists the sleep trackers and no pick yet " + JSON.stringify(me.sleep));
  let H3 = await day3();
  ok(H3[Y3].sleep_h === 6 && !H3[Y3].sleep_src, "with no pick, Garmin's night shows (whichever has the night)");
  ok(!(await PUT({sleep_src: "strava"})).settings.sleep_src, "a tracker that isn't a sleep source can't be picked");
  ok((await PUT({sleep_src: "oura"})).settings.sleep_src === "oura", "picking Oura is saved");
  H3 = await day3();
  ok(H3[Y3].sleep_h === 8 && H3[Y3].rhr === 47 && H3[Y3].hrv === 72 && H3[Y3].sleep_src === "oura", "with Oura picked, Oura's night shows on the Garmin day " + JSON.stringify(H3[Y3]));
  ok(H3[Y3].deep_m === undefined, "Oura's Y3 night sent no stages, so none show with Oura picked");
  ok(H3[Y2].sleep_h === 7.5 && H3[Y2].recovery === 60 && !H3[Y2].sleep_src, "a night Oura missed comes from WHOOP");
  await PUT({sleep_src: "auto"}); H3 = await day3();
  ok(H3[Y3].sleep_h === 6 && !H3[Y3].sleep_src, "back to whichever has the night");
  await PUT({sleep_src: "oura"});

  // disconnect: the maker is told and everything from that device goes
  hits.length = 0;
  const dc = await fetch(API + "/api/device/oura/disconnect", {method: "POST", headers: H(token)});
  ok(dc.ok && hits.includes("POST /oura/oauth/revoke"), "disconnect tells Oura");
  ok(!sql(`SELECT 1 FROM device_links WHERE user_id = '${uid}' AND provider = 'oura'`).length && !sql(`SELECT 1 FROM activities WHERE user_id = '${uid}' AND source = 'oura'`).length && !sql(`SELECT 1 FROM health_daily WHERE user_id = '${uid}' AND source = 'oura'`).length,
    "disconnect deletes the Oura link, workouts and days");
  ok(sql(`SELECT 1 FROM health_daily WHERE user_id = '${uid}' AND source = 'whoop'`).length === 1, "WHOOP's data stays");
  ok(!sql(`SELECT 1 FROM health_nights WHERE user_id = '${uid}' AND source = 'oura'`).length && sql(`SELECT 1 FROM health_nights WHERE user_id = '${uid}' AND source = 'whoop'`).length, "disconnect deletes Oura's own nights too, WHOOP's stay");
  const H5 = await day3();
  ok(H5[Y3].sleep_h === 6 && !H5[Y3].sleep_src, "with Oura picked but gone, Garmin's night shows again");
  const k4 = sql(`SELECT * FROM health_daily WHERE user_id = '${uid}' AND date = '${Y4}'`)[0] || {};
  ok(k4.steps === 9000 && k4.source === "apple" && k4.sleep_h === null && k4.hrv === null, "Apple Health's steps on an Oura day stay after disconnect " + JSON.stringify(k4));
  hits.length = 0;
  await fetch(API + "/api/device/whoop/disconnect", {method: "POST", headers: H(token)});
  ok(hits.includes("DELETE /whoop/developer/v2/user/access"), "disconnect tells WHOOP");
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { stop(); }
console.log(failed ? failed + " device check(s) failed" : "devices: all checks pass");
process.exit(failed ? 1 : 0);
