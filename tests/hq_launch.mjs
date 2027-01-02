// HQ > Home > Launch day (Dec 31, 2026): the real HQ page against the real API on a throwaway local database, with made-up
// people. Checks: only a mailbox Vesper writes to gets an answer; every number is right and "today" starts at midnight Eastern;
// the owner, robots, test purchases and founding members' money never count; nothing personal leaves the server; a turned-away
// sign-up or log-in is counted without saying who, and never as a failure; the read changes nothing; a number that can't be
// read says Unknown, not zero; the page fits a phone and a desktop.   cd api && node ../tests/hq_launch.mjs   (SHOTS=<folder>)
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, statSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import http from "node:http";
import crypto from "node:crypto";
import {createRequire} from "node:module";
import {dayStart, healthBlock, refusedDetail, refusedWhy, noteDoor, fromApp, launchState} from "../api/hq_launch.mjs";
import {checkNewPassword} from "../api/totp.mjs";
import {safeDetail} from "../api/events_safe.mjs";
const leaks = t => /@|hl\.test|[a-f0-9]{32}/i.test(t);
const {chromium} = createRequire(import.meta.url)("playwright");
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
// The local server drops a connection it kept open while this file was busy (a browser starting, a database write), and Node then
// answers "fetch failed" without asking (seen Dec 31). Ask again on a new one; every call here is safe to repeat. An HTTP answer is never repeated.
const call = async (url, o) => { for (let i = 0; ; i++) try { return await fetch(url, o); } catch(e){ if (i >= 3) throw new Error("no connection: " + (e.cause && (e.cause.code || e.cause.message) || e.message)); console.log("asked again: " + (e.cause && (e.cause.code || e.cause.message))); await sleep(500 * (i + 1)); } };
const sleep = ms => new Promise(r => setTimeout(r, ms)), iso = t => new Date(t).toISOString();

// ---------- the pure parts ----------
for (const [t, want, why] of [["2027-01-01T04:59:59.000Z", "2026-12-31T05:00:00.000Z", "a second before midnight is still Dec 31"], ["2027-01-01T05:00:00.000Z", "2027-01-01T05:00:00.000Z", "midnight Eastern starts Jan 1"],
  ["2027-01-02T03:00:00.250Z", "2027-01-01T05:00:00.000Z", "10 PM Eastern on Jan 1 is still Jan 1"], ["2027-03-14T18:00:00.000Z", "2027-03-14T05:00:00.000Z", "the day the clocks go forward"], ["2027-11-07T18:00:00.000Z", "2027-11-07T04:00:00.000Z", "the day the clocks go back"], ["2027-07-01T12:00:00.000Z", "2027-07-01T04:00:00.000Z", "summer time"]])
  ok(iso(dayStart(Date.parse(t))) === want, why + " (" + iso(dayStart(Date.parse(t))) + ")");
{ const h = healthBlock([{kind: "server_error", detail: "POST /api/login TypeError", failed: 2, failed_hour: 1}, {kind: "server_error", detail: "GET /api/me Error", failed: 5}, {kind: "slow_answer", detail: "POST /api/signup 9, db 0", failed: 1},
    {kind: "auth_refused", detail: "POST /api/login HTTP 401", ok: 4}, {kind: "auth_refused", detail: "POST /api/signup HTTP 409 used", ok: 2}, {kind: "garmin_connect", detail: "cancelled", failed: 9}, {kind: "device_connect", detail: "oura token", failed: 1},
    {kind: "garmin_connect", detail: "token HTTP 400", failed: 2}, {kind: "welcome_mail", detail: "", ok: 7, failed: 1}, {kind: "referral", detail: "mail", failed: 1}, {kind: "app_error", detail: "web TypeError", failed: 3}, {kind: "push_ios", detail: "", failed: 2}]);
  ok(h.server_errors === 7 && h.server_errors_hour === 1 && h.door_errors === 2 && h.door_slow === 1 && h.routes[0][0] === "/api/me" && h.refused.login[401] === 4 && h.refused.signup[409] === 2 && h.links.garmin === 2 && h.links.oura === 1 && h.mail_failed === 2 && h.welcome_ok === 7 && h.app_errors_web === 3 && h.push_failed === 2, "events sort into the right rows; pressing Cancel on a watch's page is no failure"); }
{ const T = 1e12, r = (p, s, t = T, m = "POST") => refusedDetail(m, p, s, p, t);
  ok(r("/api/login", 401) === "POST /api/login HTTP 401 unclear" && !r("/api/login", 500) && !r("/api/me", 401) && !r("/api/login", 401, T, "GET"), "only refused sign-ups and log-ins are noted");
  let n = 0; for (let i = 0; i < 500; i++) if (r("/api/login", 401)) n++; ok(n === 59 && r("/api/login", 401, T + 6e4), "at most 60 a minute, then it starts again"); }
{ const w = (m, st = 400) => refusedWhy(st, m); ok(w("Enter a valid email.") === "bad_email" && w(checkNewPassword("Aa1!")) === "pw_short" && w(checkNewPassword("lowercase-only-1")) === "pw_simple" && w(checkNewPassword("NoSymbolHere12")) === "pw_simple" && w(checkNewPassword("aaaaaaaaaaaa")) === "pw_common" && w(checkNewPassword("Jordansmith-1!", "jordansmith@hl.test") || "too common") === "pw_common"
    && w("Please confirm you're 18 or older and agree to the terms.") === "terms" && w("That email already has a Mileset account.", 409) === "used" && w("Email or password is wrong.", 401) === "wrong" && w("Your sign-in code expired. Log in again.", 401) === "bad_code" && w("Google sign-in didn't go through. Try again, or use your email and password.", 401) === "provider" && w("Too many tries.", 429) === "often" && w("No such thing") === "unclear", "every reason has its own word");
  ok(["bad_email", "pw_short", "pw_simple", "pw_common", "terms", "used", "wrong", "bad_code", "provider", "often", "unclear"].every(k => safeDetail("POST /api/signup HTTP 400 " + k) !== "[removed]"), "the event log keeps each reason word");
  const q = {}, q2 = {}; noteDoor(q, "/api/signup", {email: "no-agree-1@example.com"}); noteDoor(q2, "/api/signup", {email: "a@example.com.hl.test"}); const T = 2e12;
  ok(refusedDetail("POST", "/api/signup", 400, "/api/signup", T, "x", q) === null && refusedDetail("POST", "/api/signup", 400, "/api/signup", T, "x", q2) && refusedDetail("POST", "/api/auth/google", 409, "/api/auth/:id", T, "No Mileset account uses a@b.c yet. Tick the 18+ and terms box, then continue") === null, "our own tests, and the step that asks a new Google member for the terms box, aren't counted"); }
{ const R = o => ({headers: new Headers(o ? {Origin: o} : {})}); ok(fromApp(R("capacitor://localhost"), {}) && fromApp(R("https://app.milesetapp.com"), {ios: true}) && !fromApp(R("https://app.milesetapp.com"), {}) && !fromApp(R(), {}), "the iPhone app is told apart from the website"); }

// ---------- the real API ----------
const PORT = 8811, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "hl-")), qdir = mkdtempSync(join(tmpdir(), "hlq-")); let qn = 0;
const wr = (...a) => execFileSync("npx", ["wrangler", ...a], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: {...process.env, CI: "1"}, maxBuffer: 64 * 1024 * 1024});
const sql = q => { const f = join(qdir, "q" + (++qn) + ".sql"); writeFileSync(f, q); for (let i = 0; ; i++) try { const o = JSON.parse(wr("d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--file", f)); return (o[o.length - 1] || {}).results || []; } catch(e){ if (i > 3) throw new Error(String(e.stdout || e.stderr || e).slice(-500)); execFileSync("sleep", ["1"]); } };
wr("d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir);
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "HQ_GITHUB:off"], {stdio: process.env.HL_DEBUG ? "inherit" : "ignore", detached: true});
const root = fileURLToPath(new URL("../", import.meta.url)), TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2"};
const srv = http.createServer((q, r) => { const f = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); r.end(readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const HQURL = "http://127.0.0.1:" + srv.address().port + "/hq/";
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, {recursive: true});
const KEY = crypto.randomBytes(32).toString("base64url"); let browser;
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const post = (p, b, o = "http://localhost:8000") => call(API + p, {method: "POST", headers: {"Content-Type": "application/json", Origin: o}, body: JSON.stringify(b)});
  const PW = "Launch-page-123!", up = async (email, name, o, x) => (await post("/api/signup", {email, password: PW, name, agree: true, ...x}, o)).status;
  // the browser works out its own mailbox name from the key: let it, and use that one everywhere
  browser = await chromium.launch();
  let BOX = ""; { const p = await browser.newPage(); await p.route(/^https:\/\//, r => { const m = /box=([a-f0-9]{64})/.exec(r.request().url()); if (m) BOX = m[1]; r.fulfill({status: 404, headers: {"access-control-allow-origin": "*"}, body: ""}); });
    await p.goto(HQURL + "#k=" + KEY); for (let i = 0; i < 50 && !BOX; i++) await sleep(100); await p.close(); }
  ok(/^[a-f0-9]{64}$/.test(BOX), "HQ asks with its own mailbox name");
  const read = async box => { const r = await call(API + "/api/hq/launch?box=" + box), t = await r.text(); return {s: r.status, t, j: r.ok ? JSON.parse(t) : null}; };
  ok((await read("xyz")).s === 400 && (await read(BOX)).s === 404, "no mailbox, no numbers");
  sql(`INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${BOX}', 'tel', 'AAAAAAAAAAAAAAAA', 'Q2lwaGVy', '${iso(Date.now())}');`);

  ok(await up("owner@hl.test", "Owner") < 300 && await up("ann@hl.test", "Annabel Quist", "capacitor://localhost") < 300 && await up("bo@hl.test", "Bo") < 300 && await up("cy@hl.test", "Cy") < 300 && await up("old@hl.test", "Old") < 300 && await up("prev@hl.test", "Prev") < 300 && await up("robot@example.com", "Robot") < 300, "made-up people signed up through the real sign-up");
  const twice = (await post("/api/signup", {email: "ann@hl.test", password: "Another-one-456!", name: "Ann", agree: true})).status, wrong = (await post("/api/login", {email: "bo@hl.test", password: "not-it-123"})).status;
  await post("/api/signup", {email: "robot@example.com", password: "x"}); await post("/api/login", {email: "robot@example.com", password: "not-it-123"}); await post("/api/signup", {email: "new@hl.test", password: "short"}); await sleep(800);   // two of ours, one real mistake
  const now = Date.now(), S0 = dayStart(now), at = m => iso(Math.max(S0 + 1000, now - m * 6e4)), id = Object.fromEntries(sql("SELECT id, email FROM users").map(r => [r.email.split("@")[0], r.id]));
  const hrs = m => Math.max(S0 + 1000, now - m * 6e4) >= Date.now() - 36e5 ? 1 : 0, utc = iso(now).slice(0, 10), FE = Date.parse("2027-01-01T05:00:00.000Z"), after = now >= FE + 6e4;
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.owner}', 'owner', '${iso(now)}');
    UPDATE users SET created = '${iso(S0 - 40 * 864e5)}' WHERE id = '${id.old}'; UPDATE users SET created = '${iso(S0 - 60e3)}' WHERE id = '${id.prev}'; UPDATE users SET src = 'ig' WHERE id = '${id.ann}';
    INSERT OR REPLACE INTO profiles (user_id, data, updated) VALUES ('${id.ann}', '{}', '${iso(now)}'), ('${id.bo}', '{}', '${iso(now)}'), ('${id.old}', '{}', '${iso(now)}'), ('${id.owner}', '{}', '${iso(now)}');
    INSERT INTO done (user_id, key) VALUES ('${id.ann}', '${utc}-0'), ('${id.old}', '${utc}-0');
    INSERT INTO events (ts, kind, ok, detail) VALUES ('${at(180)}', 'server_error', 0, 'GET /api/me TypeError'), ('${at(2)}', 'server_error', 0, 'POST /api/signup TypeError'), ('${iso(S0 - 60e3)}', 'server_error', 0, 'GET /api/me TypeError'),
      ('${at(5)}', 'garmin_connect', 0, 'token HTTP 400'), ('${at(5)}', 'garmin_connect', 0, 'cancelled'), ('${at(4)}', 'cron', 1, ''), ('${at(3)}', 'push', 0, 'HTTP 500'), ('${iso(now)}', 'ai_guard', 0, 'limited'), ('${iso(now)}', 'ai_guard', 0, 'user limited');
    INSERT INTO ai_spend (k, micros, calls) VALUES ('g:${utc}', 4200000, 900) ON CONFLICT(k) DO UPDATE SET micros = 4200000, calls = 900;
    INSERT INTO paid_check (case_id, kind, seen_at, alerted_at, open) VALUES ('c1', 'missing', '${iso(now)}', '${iso(now)}', 1);
    INSERT INTO subscription_status (sub_id, user_id, source, test, trial_started, updated) VALUES ('s1', '${id.bo}', 'stripe', 0, '${at(9)}', '${iso(now)}'), ('s2', '${id.cy}', 'apple', 1, '${at(9)}', '${iso(now)}'), ('s3', '${id.old}', 'stripe', 0, '${at(9)}', '${iso(now)}');
    INSERT INTO subscription_payments (id, user_id, source, amount_cents, paid_at, created, test) VALUES ('p1', NULL, 'apple', 1299, '${at(8)}', '${iso(now)}', 0), ('p2', NULL, 'stripe', 1299, '${at(8)}', '${iso(now)}', 1), ('p3', NULL, 'apple', -1299, '${at(7)}', '${iso(now)}', 0), ('p4', '${id.old}', 'stripe', 1299, '${at(7)}', '${iso(now)}', 0);`);
  const TABLES = ["users", "profiles", "events", "subscription_status", "subscription_payments", "paid_check", "ai_spend", "hq_box"], snap = () => JSON.stringify(TABLES.map(t => sql("SELECT COUNT(*) AS n FROM " + t)[0].n)), was = snap();
  const A = await read(BOX), j = A.j || {}; if (process.env.HL_DEBUG) console.log(JSON.stringify(j, null, 1));
  const p = j.people || {}, m = j.money || {}, h = j.health || {};
  ok(p.signups === 3 && p.hour >= 1 && p.plan === 2 && p.workout === 1 && p.yesterday.whole === 1, "3 sign-ups, 2 plans, 1 first workout; the owner, the robot and yesterday's person aren't in it " + JSON.stringify(p));
  ok(p.iphone === 1 && p.sources.ig === 1 && p.sources.direct === 2, "one of them came through the iPhone app; sources add up " + JSON.stringify([p.iphone, p.web, p.sources]));
  ok(m.trials.n === (after ? 1 : 0) && m.paid.n === 1 && m.paid.cents === 1299 && m.paid.refunds === 1 && m.no_pro === 1, "money: test purchases and members who are free for life don't count " + JSON.stringify(m));
  ok(h.server_errors === 2 && h.server_errors_hour === 1 + hrs(180) && h.door_errors === 1 && h.links.garmin === 1 && h.push_failed === 1, "health: today's errors only " + JSON.stringify(h));
  ok(twice === 409 && h.refused.signup[409] === 1 && wrong === 401 && h.refused.login[401] === 1 && JSON.stringify(h.refused_why) === JSON.stringify({signup: {pw_short: 1, used: 1}, login: {wrong: 1}}), "a used address and a wrong password are counted as turned away, each with its reason; our own test accounts are not " + JSON.stringify(h.refused_why));
  ok(j.ai.today_usd === 4.2 && j.ai.cap_usd > 0 && j.ai.stopped.cap === 1 && j.ai.stopped.person === 1 && j.cron_last_ok, "the AI allowance and what it refused");
  const ev = sql("SELECT kind, ok, detail FROM events WHERE kind IN ('auth_refused', 'signup_from')"); ok(ev.every(r => r.ok === 1) && !leaks(JSON.stringify(ev)) && !/removed/.test(JSON.stringify(ev)), "the new event lines are never failures and say nothing about who");
  ok(!leaks(A.t) && !Object.values(id).some(x => A.t.includes(x)) && !/Annabel|Quist/.test(A.t), "no name, address or id in the answer"); ok(snap() === was, "reading it changes nothing");
  { const none = {prepare: q => ({bind(){ return this; }, first: async () => { if (/hq_box/.test(q)) return {1: 1}; throw new Error("down"); }, all: async () => { throw new Error("down"); }})};
    const x = await launchState({DB: none}, BOX, {REAL: () => "1", FOUNDING_END: "2027-01-01T05:00:00.000Z", charging: true}); ok(x.people === null && x.health === null && x.money.trials === null && x.money.no_pro === null, "a part that can't be read is empty, never zero"); globalThis.DOWN = x; }

  // ---------- the page ----------
  // Made-up numbers for the pictures: a busy but healthy launch day, then one with things to look at
  const good = {v: 1, iphone_builds: [["17", 3], ["16", 24]], now: iso(now), day_start: iso(S0), db_ms: 21, people: {signups: 42, hour: 6, plan: 31, workout: 9, yesterday: {by_now: 5, whole: 7}, sources: {ig: 14, "app-store": 11, direct: 9, google: 5, ref: 3}, iphone: 27, web: 15},
    money: {charging: true, trials: {n: 8, iphone: 6, web: 2}, paid: {n: 0, iphone: 0, web: 0, cents: 0, refunds: 0}, no_pro: 0, checked: iso(now - 6 * 6e4)},
    health: {server_errors: 0, server_errors_hour: 0, routes: [], door_errors: 0, door_slow: 0, slow: 0, db_busy: 0, refused: {signup: {409: 2, 400: 1}, login: {401: 5}}, refused_why: {signup: {used: 2, pw_short: 1}, login: {wrong: 5}}, app_errors_web: 0, app_errors_iphone: 0, links: {}, links_ok: 12, mail_failed: 0, welcome_ok: 42, welcome_failed: 0, reset_failed: 0, push_failed: 0, iphone_errors_on: false},
    cron_last_ok: iso(now - 4 * 6e4), ai: {today_usd: 2.35, cap_usd: 10, stopped: {cap: 0, person: 0, busy: 0}}};
  const busy = structuredClone(good); Object.assign(busy.money, {no_pro: 1}); Object.assign(busy.health, {server_errors: 4, server_errors_hour: 2, routes: [["/api/me", 3], ["/api/login", 1]], door_errors: 1, links: {garmin: 2}, mail_failed: 1}); busy.ai.today_usd = 8.4; busy.ai.stopped.busy = 3;
  const PHONE = {viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, DESK = {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2};
  const open = async (opt, answer, state) => { const ctx = await browser.newContext(opt), pg = await ctx.newPage(), bad = [], reads = []; pg.setDefaultTimeout(15000); pg.on("pageerror", e => bad.push(String(e))); pg.on("console", c => { if (/Content Security/i.test(c.text())) bad.push(c.text()); });
    await ctx.route(/^https:\/\//, async r => { const u = new URL(r.request().url()), H = {"access-control-allow-origin": "*"}; if (u.pathname === "/api/hq-state" && state) return r.fulfill({contentType: "application/json", headers: H, body: JSON.stringify(state)});
      if (u.pathname !== "/api/hq/launch") return r.fulfill({status: 404, headers: H, body: ""}); reads.push(r.request().method()); if (answer) await sleep(140);   // a phone's usual wait
      if (answer) return r.fulfill(typeof answer === "number" ? {status: answer, headers: H, body: ""} : {contentType: "application/json", headers: H, body: JSON.stringify(answer)});
      const a = await call(API + u.pathname + u.search); return r.fulfill({status: a.status, contentType: "application/json", headers: H, body: await a.text()}); });
    await pg.goto(HQURL + "#k=" + KEY); await pg.click('#tabs [data-tab="overview"]'); await pg.click('[data-subtab="launch"]'); await pg.waitForSelector(typeof answer === "number" ? "#launch" : "#ld-missing"); await sleep(400);
    return {ctx, pg, bad, reads, text: async () => (await pg.innerText("#t-overview")).replace(/\s+/g, " ")}; };
  const fits = pg => pg.evaluate(() => { const bad = [...document.querySelectorAll("#t-overview *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || (!e.children.length && e.textContent.trim() && e.tagName !== "STYLE" && parseFloat(getComputedStyle(e).fontSize) < 12)); }).map(e => e.outerHTML.slice(0, 90)); return document.documentElement.scrollWidth > innerWidth + 1 ? "page scrolls sideways" : bad.join(" | "); });
  for (const [n, opt] of [["phone", PHONE], ["desktop", DESK]]){
    for (const [k, a] of [["good", good], ["look", busy], ["real", null]]){ const {ctx, pg, bad, reads, text} = await open(opt, a), t = await text(), f = await fits(pg);
      ok(!f && !bad.length && reads.length === 1 && reads[0] === "GET", n + ", " + k + ": fits, no errors, one read " + f + bad.join(" | ")); ok(!/undefined|NaN|\[object|null/.test(t), n + ", " + k + ": every number is a number");
      if (k === "good") ok(/Nothing needs a look right now/.test(t) && /Signed up 42/.test(t) && /AI limit used 24%/i.test(t) && /only in App Store Connect/.test(t), n + ": a good day says so, and says what isn't tracked");
      if (k === "look") ok(/1 person paid or started a free week and doesn't have Pro/.test(t) && /Sign-up or log-in broke 1 time/.test(t) && /84% of today's limit/.test(t) && !/Nothing needs a look/.test(t), n + ": what needs a look is on top");
      if (k === "real") ok(/Signed up 3/.test(t) && /AI reached today's limit/.test(t), n + ": the real server's numbers show");
      if (SHOTS && k !== "real"){ await pg.screenshot({path: join(SHOTS, `launch-${n}-${k}.png`)}); const hgt = await pg.evaluate(() => document.documentElement.scrollHeight); await pg.setViewportSize({width: opt.viewport.width, height: hgt + 90}); await sleep(200); await pg.screenshot({path: join(SHOTS, `launch-${n}-${k}-all.png`)}); }
      await ctx.close(); } }
  const STATE = {now: iso(now), activation: {signed_up: 164, first_workout: 71}, signups: {d7: 48}, training: {trained_7d: 52, workouts_7d: 140}, founding: {max: 100, claimed: 100}, history: [], sources: {}, active_today: {day: utc, hm: "07:30", active: 38, trained: 14, food: 11, members: 164, yesterday: {hm: "07:30", active: 12, trained: 5, food: 4}, days: []}};
  // Overview: one line and two numbers, and it opens the page
  for (const [n, opt] of [["phone", PHONE], ["desktop", DESK]]) for (const [k, x, want] of [["good", good, /See today Vesper Relay hasn't sent a heartbeat to HQ yet, so its live status is unknown\. Sign/], ["look", busy, /doesn't have Pro\. And 5 more\./]]){ const {ctx, pg, bad} = await open(opt, x, STATE); await pg.click('[data-subtab="overview"]'); await pg.waitForSelector("#hlook"); await pg.waitForSelector("#htoday"); if (SHOTS) await pg.screenshot({path: join(SHOTS, `overview-${n}-${k}.png`)});
    const t = (await pg.innerText("#hlook")).replace(/\s+/g, " "), f = await fits(pg); ok(want.test(t) && /Sign-ups today 42/i.test(t) && /First workouts 9/i.test(t) && !f && !bad.length, n + ", " + k + ": Overview has the line and two numbers " + f + " [" + t + "] " + bad.join(" ; "));
    await pg.click("#hlook button"); await pg.waitForSelector("#ld-missing"); ok(await pg.locator('[data-subtab="launch"]').innerText() === "Today", n + ": a tap opens Today"); await ctx.close(); }
  { const {ctx, text} = await open(PHONE, globalThis.DOWN), t = await text(); ok(/couldn't be read this time/.test(t) && /Signed up Unknown/.test(t) && !/Signed up 0/.test(t), "numbers that can't be read say Unknown"); await ctx.close(); }
  { const {ctx, text} = await open(PHONE, 404), t = await text(); ok(/doesn't send these numbers yet/.test(t), "before the server has it, the page says so"); await ctx.close(); }
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { if (browser) await browser.close(); srv.close(); srv.closeAllConnections(); try { process.kill(-dev.pid); } catch(e){} for (const d of [dir, qdir]) try { rmSync(d, {recursive: true, force: true}); } catch(e){} }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
