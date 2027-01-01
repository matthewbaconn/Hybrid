// The numbers members see are the right ones (Dec 29, 2026; Matthew: "check for bugs like Ryan's and Johnathan's and anything similar,
// every morning"). Made-up athletes with made-up workouts go through the real way in and out: Garmin's delivery -> this checkout's own API on a
// throwaway local database -> the check-off cron -> the real app in a phone-sized browser. Then every number on Plan, Weekly
// totals, Activities, Progress and the workout's own page is held against the right answer, worked out here by hand.
// Never touches live data, real members, or anything that costs money (no AI key).
// A mistake a member reported stays here for good. One that is still being fixed is in KNOWN (tests/morning.json): it is printed
// as "known" and doesn't fail the run until its date (never during a release check, RELEASE=1); when it passes, take its line out.
// Run: cd api && node ../tests/right_numbers.mjs     (SHOTS=<dir> for pictures, SHOW=1 to print the screens)
import {chromium} from "playwright";
import {spawn, spawnSync, execFileSync} from "node:child_process";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {d1exec} from "./d1_local.mjs";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.env.SHOTS || "", win = process.platform === "win32";
process.chdir(path.join(root, "api"));
const PORT = +process.env.PORT || 8821, API = "http://127.0.0.1:" + PORT, KEY = "right-numbers-secret-0123456789", WR = "node_modules/wrangler/bin/wrangler.js", sleep = ms => new Promise(r => setTimeout(r, ms));
const KNOWN = Object.fromEntries((JSON.parse(fs.readFileSync(path.join(root, "tests", "morning.json"), "utf8")).known || []).map(k => [k.check, k])), day0 = new Date().toISOString().slice(0, 10);
let failed = 0, passed = 0; const known = [];
const ok = (cond, name, got) => { const k = KNOWN[name];
  if (cond){ passed++; console.log("ok    " + name + (k ? "   (fixed now: take it out of tests/morning.json)" : "")); return; }
  if (k && (day0 < k.until || process.env.RELEASE)){ known.push(k); console.log("known " + name + " :: " + String(got).slice(0, 200) + "   (" + k.by + ")"); return; }
  failed++; console.log("FAIL  " + name + " :: " + String(got).slice(0, 300)); };

/* ---- the API, on a throwaway database ---- */
const dir = fs.mkdtempSync(path.join(tmpdir(), "rn-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync(process.execPath, [WR, "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn(process.execPath, [WR, "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled", "--var", "OUTBOX_URL:http://127.0.0.1:1/none",
  "--var", "GARMIN_PUSH_SECRET:" + KEY], {stdio: process.env.API_LOG ? "inherit" : "ignore", detached: !win});
/* ---- the app's own files ---- */
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
let b = null;
const stop = async () => { try { if (b) await b.close(); } catch(e){} srv.close(); try { win ? spawnSync("taskkill", ["/pid", String(dev.pid), "/T", "/F"], {stdio: "ignore"}) : process.kill(-dev.pid); } catch(e){} await sleep(800); try { fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); } catch(e){} };

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, async () => { await stop(); process.exit(1); });   // a run cut short leaves no server behind

// a time zone where it's about 11 am now, so "this morning" is always today and quiet hours are never in the way
let off = 11 - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24;
const TZ = off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off), T = new Date(Date.now() + off * 36e5).toISOString().slice(0, 10);
const at = hm => Math.floor((Date.parse(T + "T" + hm + ":00Z") - off * 36e5) / 1000);
const MI = 1609.344, YD = .9144;

try {
  let up = false; for (let i = 0; i < 60 && !up; i++){ try { up = (await fetch(API + "/api/health")).ok; } catch(e){} if (!up) await sleep(1000); }
  if (!up) throw new Error("the local API didn't start");
  await import("../units.js"); await import("../plan.js"); const HP = globalThis.HP, add = HP.addDays, mon = HP.mondayOf(T);
  const call = async (tk, method, p, data) => { const r = await fetch(API + p, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tk ? {Authorization: "Bearer " + tk} : {})}, body: data ? JSON.stringify(data) : undefined}); return r.json().catch(() => ({})); };
  const mkRunner = weekly => ({name: "Test", goal: "half", raceDate: add(mon, 10 * 7 + 6), weekly, longest: 9, prDist: "10k", prSec: 3000, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, age: 30, sex: "m", start: add(mon, -14), built: add(mon, -14), pv: HP.PLAN_V, rwFit: 1});
  // Jan 1, 2027: a 24-mile runner has no run planned on some days (Fridays and Saturdays of a rebuild week), so the test
  // stopped on "reading 'mi'". Every check below needs a run planned today: take the lowest weekly mileage that has one.
  let RUNNER = mkRunner(24);
  for (const w of [24, 30, 36, 40, 50]) { RUNNER = mkRunner(w); if (HP.dayOf(HP.applyAuto(HP.buildPlan(RUNNER, T), [], T), T).sessions.length) break; }
  const who = {}, person = async (k, prof = {}, set = {}) => { const s = await call(null, "POST", "/api/signup", {email: k.toLowerCase() + "@right-numbers.test", password: "Right-numbers-123!", name: k, agree: true, adult: true});
    if (!s.token) throw new Error("couldn't sign up " + k + ": " + JSON.stringify(s)); who[k] = {tk: s.token};
    await call(s.token, "PUT", "/api/settings", {tz: TZ, ...set}); await call(s.token, "PUT", "/api/profile", {profile: {...RUNNER, ...prof}}); };
  let ext = 0; const g = (k, activityType, hm, m, sec, x = {}) => ({userId: "g-" + k, summaryId: "rn" + ++ext, activityType, activityName: x.name || activityType, startTimeInSeconds: at(hm), startTimeOffsetInSeconds: off * 3600, durationInSeconds: sec, distanceInMeters: m, averageHeartRateInBeatsPerMinute: 140, maxHeartRateInBeatsPerMinute: 160, activeKilocalories: 400, ...x.f});
  const push = body => fetch(API + "/api/garmin/push?k=" + KEY, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});

  /* ---- the athletes ---- */
  for (const k of ["Owner", "Run", "Copy", "Tick", "Double"]) await person(k);   // the oldest account is the owner's, and is left out of the check-off cron
  await person("Metric", {}, {units_pref: "metric"});
  // Same for the swimmer: which weekday carries the swim moves with the long day, so take the first long day that puts one on today.
  const swimProf = ld => ({goal: "swim", swimEvent: "2000", swimLevel: "ok", raceDate: add(mon, 69), longDay: ld});
  let swimLD = 6; for (const ld of [6, 0, 1, 2, 3, 4, 5]){ swimLD = ld; if (HP.dayOf(HP.applyAuto(HP.buildPlan({...RUNNER, ...swimProf(ld)}, T), [], T), T).sessions.some(x => /swim/.test(x.type))) break; }
  await person("Swim", swimProf(swimLD));
  for (const u of sql("SELECT id, name FROM users")) if (who[u.name]) who[u.name].id = u.id;
  const ME = Object.keys(who).filter(k => k !== "Owner");   // each sql() starts wrangler again (2 to 3 s), so everything goes in one
  const setup = ME.map(k => `INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${who[k].id}', 'g-${k}', 't', 'r', ${Math.floor(Date.now() / 1000) + 86400}, '${T}'); UPDATE users SET created = '${add(T, -13)}T12:00:00.000Z' WHERE id = '${who[k].id}';`).join("\n");
  const plan = HP.applyAuto(HP.buildPlan(RUNNER, T), [], T), first = HP.dayOf(plan, T).sessions[0], planned = first.mi;
  if (!(planned > 0)) throw new Error("the made-up runner has no run today: " + JSON.stringify(first));

  // Run: 6 miles in 54 minutes, six 9:00 laps
  const run6 = g("Run", "RUNNING", "07:00", 6 * MI, 3240, {name: "Easy six"});
  // Copy: the same run from a WHOOP band, a little different (longer: it counts the walk home), then Garmin's
  sql(setup + `UPDATE users SET created = '${add(T, -60)}T12:00:00.000Z' WHERE id = '${who.Owner.id}'; INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, start_local, created) VALUES ('rn-whoop', '${who.Copy.id}', 'whoop', 'w1', '${T}', 'run', 'Running', 5.6, 63, '${T}T06:57', '${new Date().toISOString()}')`);
  // Swim (member report, Dec 2026): 80 lengths of a 25 yd pool in 58:00 on the clock, 32:02 of it swimming
  const swim = g("Swim", "LAP_SWIMMING", "07:00", 2000 * YD, 3480, {name: "Pool Swimming", f: {numberOfActiveLengths: 80, averageSpeedInMetersPerSecond: 2000 * YD / 1922}});
  await push({activities: [run6, g("Copy", "RUNNING", "07:00", 6 * MI, 3240), swim,
    g("Double", "RUNNING", "06:00", 4 * MI, 2160, {name: "Morning run"}), g("Double", "STRENGTH_TRAINING", "08:00", 0, 2700), g("Double", "RUNNING", "09:00", 3 * MI, 1800, {name: "Second run"}), g("Double", "CYCLING", "09:45", 20 * MI, 3600),
    g("Metric", "TREADMILL_RUNNING", "07:00", 5000, 1500)]});
  const lapsOf = (a, n, move) => { const D = a.distanceInMeters, S = a.durationInSeconds, sm = []; for (let i = 0; i <= n * 4; i++) sm.push({startTimeInSeconds: a.startTimeInSeconds + Math.round(S * i / (n * 4)), totalDistanceInMeters: move ? 0 : D * i / (n * 4), timerDurationInSeconds: Math.round(S * i / (n * 4)), heartRate: 140});
    return {userId: a.userId, summaryId: a.summaryId + "-detail", summary: a, samples: sm, laps: Array.from({length: n}, (_, i) => ({startTimeInSeconds: a.startTimeInSeconds + Math.round(S * i / n)}))}; };
  await push({activityDetails: [lapsOf(run6, 6), lapsOf(swim, 10, true)]});
  // Tick (member report, Dec 2026): today's run checked off by hand, no watch
  await call(who.Tick.tk, "PUT", "/api/done", {key: T + "-0", done: true});
  for (let i = 0; i < 12 && sql("SELECT COUNT(*) AS n FROM reviews")[0].n < 7; i++) await sleep(1000);
  await fetch(API + "/__scheduled?cron=*+*+*+*+*");
  for (let i = 0; i < 8 && sql("SELECT COUNT(DISTINCT user_id) AS n FROM done_auto")[0].n < 5; i++) await sleep(1500);

  /* ---- what the server stored ---- */
  const DA = sql("SELECT user_id, act_id FROM done_auto WHERE act_id IS NOT NULL"), RW = sql("SELECT a.id, a.user_id, a.source, a.name, r.data FROM activities a LEFT JOIN reviews r ON r.activity_id = a.id");
  const autos = k => DA.filter(x => x.user_id === who[k].id).map(x => x.act_id), rows = k => RW.filter(x => x.user_id === who[k].id), note = k => { const x = rows(k).find(x => x.source === "garmin" && x.data); return x ? JSON.parse(x.data) : {}; };
  const idOf = (k, nm) => rows(k).find(x => x.source === "garmin" && (!nm || x.name === nm)).id;
  ok(autos("Run").length === 1, "a synced run checks off the planned one", autos("Run").length + " check-offs");
  ok(autos("Swim").length === 1, "a synced swim checks off the planned one", autos("Swim").length + " check-offs");
  ok(autos("Double").length === 1, "a second run the same day doesn't check off another workout", autos("Double").length + " check-offs");
  ok(rows("Double").length === 4, "a double day keeps its four workouts", rows("Double").length);
  ok(/^6 mi · 9:00\/mi/.test(note("Run").numbers || ""), "the coach note of a run has its distance and pace", note("Run").numbers);
  ok(!/\bmi\b/.test(note("Swim").numbers || "none: no note, mi"), "the coach note of a swim is in yards, not miles", note("Swim").numbers);

  /* ---- what the app shows ---- */
  b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const open = async (k, theme = "dark") => { const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: TZ, locale: "en-US", serviceWorkers: "block"});
    await ctx.addInitScript(([tk, th]) => { for (const [a, v] of [["hp-token", tk], ["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-theme", th]]) localStorage.setItem(a, v); }, [who[k].tk, theme]);
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(u => u.origin !== ORIGIN, async r => { const q = r.request(), u = new URL(q.url());
      if (!/workers\.dev$|^api\./.test(u.hostname)) return r.abort();
      try { const a = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(q.headers().authorization ? {Authorization: q.headers().authorization} : {})}, body: ["GET", "HEAD"].includes(q.method()) ? undefined : q.postData() || undefined});
        return r.fulfill({status: a.status, headers: {"content-type": a.headers.get("content-type") || "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}, body: Buffer.from(await a.arrayBuffer())}); } catch(e){ return r.abort(); } });
    await p.goto(ORIGIN + "/"); await p.waitForSelector(".tabbar", {timeout: 20000}); await p.waitForTimeout(1200); await clear(p); return p; };
  const clear = p => p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  const screen = async (p, name) => { const s = await p.evaluate(() => { const bk = [...document.querySelectorAll(".back:not(.out)")].pop(); return (bk || document.querySelector(".pane:not(.off)") || document.body).innerText.replace(/\s+/g, " ").trim(); });
    if (process.env.SHOW) console.log("\n[" + name + "] " + s.slice(0, 1500)); if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name + ".png")}); } return s; };
  const tab = async (p, k, name) => { await clear(p); await p.evaluate(k => document.querySelector('.tabbar [data-tab="' + k + '"]').click(), k); await p.waitForTimeout(800); return screen(p, name); };
  const workout = async (p, id, name) => { await p.evaluate(id => { location.hash = "#recap=" + id; }, id); await p.waitForTimeout(2500); return screen(p, name); };
  const S = {};
  await Promise.all(ME.map(async k => { const p = await open(k); S[k] = {today: await screen(p, k + "-today"), plan: await tab(p, "plan", k + "-plan"), acts: await tab(p, "activities", k + "-activities")};
    if (k !== "Tick") S[k].page = await workout(p, idOf(k, k === "Double" ? "Second run" : ""), k + "-workout"); S[k].errs = p.errs; await p.context().close(); }));

  /* ---- the right answers ---- */
  const at1 = (txt, re) => { const m = re.exec(txt); return m ? m.slice(1).join(" ") : "not on the screen: " + txt.slice(0, 160); }, is = (name, txt, re, want) => { const got = at1(txt, re); ok(got === want, name, got + ", should be " + want); };
  const WEEK = /done this week ([\d.]+) of [\d.]+ (mi|km)/, D = "([\\d.,]+) (mi|yd|km|m)\\b", card = nm => new RegExp(nm + " Today at [\\d:]+ [AP]M · Garmin Distance " + D + " (?:Pace|Speed) ([\\d:]+) ?(\\/\\w+(?: yd)?|mph) Time ([\\d:]+)");
  is("Plan: a 6 mile run is 6 miles this week", S.Run.plan, WEEK, "6.0 mi");
  is("Activities: a 6 mile run in 54 minutes is 9:00 a mile", S.Run.acts, card("Easy six"), "6.0 mi 9:00 /mi 54:00");
  is("Plan: two runs in a day are added, the ride isn't", S.Double.plan, WEEK, "7.0 mi");
  is("Activities: a 20 mile ride in an hour is 20 mph", S.Double.acts, card("CYCLING"), "20.0 mi 20 mph 1:00:00");
  is("Plan: a 5 km treadmill run is 5 km for a member on km", S.Metric.plan, WEEK, "5.0 km");
  is("Activities: 5 km in 25 minutes is 5:00 a km", S.Metric.acts, card("TREADMILL_RUNNING"), "5.0 km 5:00 /km 25:00");
  is("Plan: a run from a watch and a band counts once", S.Copy.plan, WEEK, "6.0 mi");
  ok(at1(S.Tick.plan, WEEK) !== "0.0 mi" && /1 of \d+ done/.test(S.Tick.plan), "Plan: a run checked off by hand isn't 0.0 miles", at1(S.Tick.plan, WEEK));
  is("Activities: 80 lengths of 25 yd is 2,000 yd", S.Swim.acts, /Garmin Distance ([\d,]+) (yd)/, "2,000 yd");
  is("Activities: a swim's pace leaves out the rest", S.Swim.acts, /Pace ([\d:]+) \/100 yd/, "1:36");
  ok(/2,000 yd/.test(S.Swim.page) && !/2,010/.test(S.Swim.page), "the swim's own page says 2,000 yd", at1(S.Swim.page, /([\d,]+ yd)/));
  ok(/6(\.0+)? mi/.test(S.Run.page) && /9:00/.test(S.Run.page), "the run's own page has its distance and pace", S.Run.page.slice(0, 200));
  ok(/Distance 5(\.0+)? km/.test(S.Metric.page), "a 5,000 m run is 5 km on its own page", at1(S.Metric.page, /Distance ([\d.]+ km)/));
  for (const k of ME) ok(!S[k].errs.length && !/\bNaN\b|undefined|\[object/.test(Object.values(S[k]).join(" ")), k + ": no broken text or error on any screen", S[k].errs[0] || "NaN or undefined on a screen");
} catch(e){ failed++; console.log("FAIL  the test stopped :: " + (e.stack || e)); }
await stop();
console.log(failed ? failed + " FAILED" : "all passed (" + passed + " right" + (known.length ? ", " + known.length + " known and being fixed" : "") + ")"); process.exit(failed ? 1 : 0);
