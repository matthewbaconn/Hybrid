// Live calendar link (Dec 6, 2026, Matthew: "every member's planned workouts show in Apple Calendar, Google Calendar and
// Outlook and keep updating when the plan changes"). Runs its own local API with a throwaway local database and two made-up
// members, then the app against a mocked API. Checks that
//   - POST /api/cal/token makes a link (192-bit base64url token), a second POST returns the same one, GET reports it,
//     /api/cal/reset makes a new one and the old link 404s, DELETE turns it off and the link 404s; logged out = 401
//   - the feed is valid iCalendar: one VCALENDAR, CRLF lines folded at 75 octets, escaped text, Mileset name, 6-hour refresh,
//     the same event ids on two fetches, private cache headers; an unknown or malformed link is a bare 404
//   - its events are the member's own plan (7 days back to 8 weeks ahead, rest days left out, at their usual run time in
//     their own time zone), never the other member's plan, never a Strava workout's name, and the token never lands in events
//   - the app: Settings > Notifications shows Sync to calendar, then Apple Calendar (webcal://), Google Calendar (?cid=) and Copy link
//   cd api && node ../tests/cal_feed.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import {d1exec} from "./d1_local.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
createRequire(import.meta.url)(path.join(root, "plan.js")); const HP = globalThis.HP;

const PORT = 8811, API = "http://127.0.0.1:" + PORT, APP = 8812;
let failed = 0; const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "calfeed-"));
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ if (i >= 4) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500 * i); } } };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "API_URL:" + API], {stdio: "ignore", detached: true});
let srv = null;
const stop = () => { try { process.kill(-dev.pid); } catch(e){} if (srv) srv.close(); rmSync(dir, {recursive: true, force: true}); };
const unfold = t => t.replace(/\r\n[ \t]/g, "");
const props = (t, name) => [...unfold(t).matchAll(new RegExp("^" + name + "(?:;[^:\\r\\n]*)?:(.*)$", "gm"))].map(m => m[1]);
const tokOf = url => (/\/api\/cal\/([^/]+)\.ics$/.exec(url || "") || [])[1];

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, p, data) => fetch(API + p, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const json = async r => { try { return await r.json(); } catch(e){ return {}; } };
  const signup = async (email, name) => (await json(await call(null, "POST", "/api/signup", {email, password: "Cal-feed-test-123!", name, agree: true, adult: true}))).token;
  const A = await signup("cal-a@mileset-test.dev", "Cal A"), B = await signup("cal-b@mileset-test.dev", "Cal B");
  ok(!!A && !!B, "signed up two throwaway local members");
  const utcToday = new Date().toISOString().slice(0, 10), dw = d => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;
  const PA = {name: "Cal A", goal: "half", raceDate: HP.addDays(utcToday, 84), weekly: 20, longest: 8, prDist: "none", days: [0, 2, 4, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 170, start: HP.addDays(utcToday, -dw(utcToday) - 7), pv: 1};
  const PB = {name: "Cal B", goal: "marathon", raceDate: HP.addDays(utcToday, 120), weekly: 30, longest: 12, prDist: "none", days: [1, 3, 5], longDay: 5, lifts: 0, liftExp: "Some", weight: 160, start: HP.addDays(utcToday, -dw(utcToday)), pv: 1};
  await call(A, "PUT", "/api/settings", {tz: "UTC", run_time: "06:30"});
  await call(B, "PUT", "/api/settings", {tz: "America/Los_Angeles", run_time: "18:00"});
  ok((await call(A, "PUT", "/api/profile", {profile: PA})).ok && (await call(B, "PUT", "/api/profile", {profile: PB})).ok, "both plans saved");
  const aid = sql("SELECT id FROM users WHERE email = 'cal-a@mileset-test.dev'")[0].id;
  sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('calfeedstrava0000001', '${aid}', 'strava', 'st-1', '${HP.addDays(utcToday, -2)}', 'other', 'STRAVA ONLY Secret Loop', 0, 40, '${new Date().toISOString()}')`);

  // tokens
  ok((await call(null, "POST", "/api/cal/token")).status === 401, "logged out: no calendar link (401)");
  ok((await json(await call(A, "GET", "/api/cal/token"))).on === false, "a member starts with no calendar link");
  const a1 = await json(await call(A, "POST", "/api/cal/token")), t1 = tokOf(a1.url);
  ok(a1.on === true && /^[A-Za-z0-9_-]{32}$/.test(t1 || ""), "Subscribe makes a link with a 32-character base64url token (24 random bytes, 192 bits): " + String(a1.url).replace(t1, "<token>"));
  ok(a1.url.startsWith(API + "/api/cal/"), "the link points at the API host");
  const a2 = await json(await call(A, "POST", "/api/cal/token"));
  ok(a2.url === a1.url, "asking again returns the same link (it doesn't change behind their back)");
  ok((await json(await call(A, "GET", "/api/cal/token"))).url === a1.url, "GET /api/cal/token shows the link they have");
  const b1 = await json(await call(B, "POST", "/api/cal/token")), tb = tokOf(b1.url);
  ok(tb && tb !== t1, "each member gets their own link");

  // the feed
  const r1 = await fetch(API + "/api/cal/" + t1 + ".ics"), text = await r1.text();
  ok(r1.status === 200 && /^text\/calendar/.test(r1.headers.get("content-type") || ""), "the link serves text/calendar");
  ok(/private/.test(r1.headers.get("cache-control") || "") && /max-age=1800/.test(r1.headers.get("cache-control") || ""), "cached privately for 30 minutes (" + r1.headers.get("cache-control") + ")");
  ok(/^BEGIN:VCALENDAR\r\n/.test(text) && /END:VCALENDAR\r\n$/.test(text) && (text.match(/BEGIN:VCALENDAR/g) || []).length === 1 && !/[^\r]\n/.test(text), "one VCALENDAR with CRLF line ends");
  const long = text.split("\r\n").filter(l => Buffer.byteLength(l, "utf8") > 75);
  ok(!long.length, "every line is folded at 75 octets (" + long.length + " longer)");
  ok(/\r\n /.test(text), "long lines are folded with a leading space");
  ok(props(text, "X-WR-CALNAME")[0] === "Mileset" && props(text, "REFRESH-INTERVAL")[0] === "PT6H" && props(text, "X-PUBLISHED-TTL")[0] === "PT6H", "named Mileset, calendar apps asked to refresh every 6 hours");
  const descs = props(text, "DESCRIPTION");
  ok(descs.length && descs.every(d => !/(?<!\\)[,;]/.test(d.replace(/\\\\/g, ""))) && descs.some(d => /\\n/.test(d)) && descs.some(d => /\\,/.test(d)), "text is escaped (commas, semicolons, new lines)");
  const nEv = (text.match(/BEGIN:VEVENT/g) || []).length, uids = props(text, "UID");
  ok(nEv > 10 && uids.length === nEv && props(text, "DTSTAMP").length === nEv && props(text, "SUMMARY").length === nEv, nEv + " events, each with UID, DTSTAMP and SUMMARY");
  ok(new Set(uids).size === uids.length, "event ids are unique");
  const again = await (await fetch(API + "/api/cal/" + t1 + ".ics")).text();
  ok(JSON.stringify(props(again, "UID")) === JSON.stringify(uids), "the same event ids on a second fetch, so calendars update instead of duplicating");

  // matches A's plan: 7 days back to 8 weeks ahead, A's own run time, rest days left out
  const today = utcToday, planA = HP.applySafe(HP.buildPlan(PA, today), [], today, {});   // as the app shows it: eased after a week without runs
  const want = HP.calIcs(planA, {from: HP.addDays(today, -7), days: 63, time: "06:30", tz: "UTC", uid: "plan-"}).text;
  ok(JSON.stringify(props(want, "UID")) === JSON.stringify(uids), "the events are exactly the member's planned sessions (" + props(want, "UID").length + " expected)");
  ok(JSON.stringify(props(want, "SUMMARY")) === JSON.stringify(props(text, "SUMMARY")), "titles match the plan");
  const dates = uids.map(u => u.slice(5, 15));
  ok(dates[0] >= HP.addDays(today, -7) && dates[dates.length - 1] <= HP.addDays(today, 55), "from 7 days ago to 8 weeks ahead (" + dates[0] + " to " + dates[dates.length - 1] + ")");
  const restDay = [0, 1, 2, 3, 4, 5, 6].map(k => HP.addDays(today, k)).find(d => { const x = HP.dayOf(planA, d); return x && !x.sessions.length; });
  ok(restDay && !dates.includes(restDay), "a rest day has no event (" + restDay + ")");
  const firsts = props(text, "DTSTART").filter((_, i) => uids[i].endsWith("-0@milesetapp.com"));
  ok(firsts.length && firsts.every(s => /^\d{8}T063000Z$/.test(s)), "each day's first workout starts at their usual run time, 6:30 in UTC (" + firsts[0] + ")");
  ok(!/STRAVA|Secret Loop/i.test(unfold(text)), "no Strava workout name or field in the calendar");
  ok(!/Cal B|marathon/i.test(unfold(text)) || /marathon/i.test(HP.raceName(PA)), "nothing of the other member's");

  // B: their own plan, in their own time zone
  const tB = await (await fetch(API + "/api/cal/" + tb + ".ics")).text(), uB = props(tB, "UID");
  ok(JSON.stringify(uB) !== JSON.stringify(uids), "the other member's link serves a different plan");
  const sB = props(tB, "DTSTART").filter((_, i) => uB[i].endsWith("-0@milesetapp.com"));
  ok(sB.length && sB.every(s => /^\d{8}T0[12]0000Z$/.test(s)), "6 PM in Los Angeles is 01:00 or 02:00 UTC (" + sB[0] + ")");

  // unknown, malformed, reset, off
  const nf = await fetch(API + "/api/cal/" + "A".repeat(32) + ".ics"), nfb = await nf.text();
  ok(nf.status === 404 && nfb === "Not found", "an unknown link is a bare 404");
  ok((await fetch(API + "/api/cal/short.ics")).status === 404 && (await fetch(API + "/api/cal/" + t1 + ".txt")).status !== 200, "a malformed link is a 404");
  const a3 = await json(await call(A, "POST", "/api/cal/reset")), t3 = tokOf(a3.url);
  ok(t3 && t3 !== t1, "Reset link makes a new link");
  ok((await fetch(API + "/api/cal/" + t1 + ".ics")).status === 404, "the old link stops working after a reset (404)");
  ok((await fetch(API + "/api/cal/" + t3 + ".ics")).status === 200, "the new link works");
  ok((await call(A, "DELETE", "/api/cal/token")).ok, "Turn off");
  ok((await fetch(API + "/api/cal/" + t3 + ".ics")).status === 404 && (await json(await call(A, "GET", "/api/cal/token"))).on === false, "a turned-off link 404s and the member has no link");
  ok((await fetch(API + "/api/cal/" + tb + ".ics")).status === 200, "the other member's link is untouched");
  const ev = sql("SELECT kind, detail FROM events").map(e => e.kind + " " + (e.detail || "")).join("\n");
  ok(![t1, t3, tb].some(t => ev.includes(t)), "no token is ever written to the event log");
  ok(/cal_link/.test(ev), "turning it on, resetting and turning off are counted (cal_link)");

  // the app (mocked API): Subscribe, then the three buttons
  const {chromium} = await import("playwright");
  const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
  srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(APP);
  const LINK = "https://hybrid-api.hybridapp.workers.dev/api/cal/AbCdEfGhIjKlMnOpQrStUvWxYz012345.ics";
  const br = await chromium.launch(), ctx = await br.newContext({viewport: {width: 390, height: 844}});
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], {origin: "http://localhost:" + APP});
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  const p = await ctx.newPage(); p.on("pageerror", e => ok(false, "page error: " + e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  let on = false, calls = [];
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()), m = r.request().method(); if (u.pathname.startsWith("/api/cal")) calls.push(m + " " + u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: PA, activities: [], done: [], features: {},
      strava: {available: false, connected: false}, push: {key: null, devices: 0}, settings: {tz: "America/New_York", run_time: "06:30"}}});
    if (u.pathname === "/api/cal/token" && m === "GET") return r.fulfill({json: on ? {on: true, url: LINK} : {on: false}});
    if (u.pathname === "/api/cal/token" && m === "POST"){ on = true; return r.fulfill({json: {ok: true, on: true, url: LINK}}); }
    if (u.pathname === "/api/cal/token" && m === "DELETE"){ on = false; return r.fulfill({json: {ok: true, on: false}}); }
    return r.fulfill({json: {ok: true}}); });
  await p.goto("http://localhost:" + APP + "/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(600);
  await p.click("[data-act=profile]"); await p.click(".pfs [data-act=menu]"); await p.waitForTimeout(400); await p.click('[data-act=go][data-scr="set-notif"]'); await p.waitForSelector("[data-act=calon]", {timeout: 5000});
  const card = await p.textContent(".calsub");
  ok(/Your plan, always up to date in your calendar\./.test(card) && /Sync to calendar/.test(card), "Settings > Notifications: Sync to calendar, \"Your plan, always up to date in your calendar.\"");
  ok(!!(await p.$(".calsub [data-act=calics]")), "the one-time download is still there, as a quieter link");
  await p.click("[data-act=calon]"); await p.waitForSelector("[data-cal=apple]", {timeout: 5000});
  ok(!/subscri/i.test(await p.textContent(".calsub")), "no member-facing \"subscribe\" (it sounds paid; Matthew, Dec 6)");
  const apple = await p.getAttribute("[data-cal=apple]", "href"), google = await p.getAttribute("[data-cal=google]", "href");
  ok(apple === LINK.replace("https://", "webcal://"), "Apple Calendar opens the webcal:// link (" + apple + ")");
  ok(google === "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(LINK.replace("https://", "webcal://")), "Google Calendar opens calendar.google.com with the link as cid");
  await p.click("[data-act=calcopy]"); await p.waitForTimeout(300);
  ok(await p.evaluate(() => navigator.clipboard.readText()) === LINK, "Copy link puts the https link on the clipboard (Outlook and others)");
  const sizes = await p.$$eval(".calsub .btn, .calsub .linkbtn", els => els.map(e => e.getBoundingClientRect().height));
  ok(sizes.every(h => h >= 44), "every calendar button is at least 44 px tall (" + sizes.map(Math.round).join(", ") + ")");
  // Dec 15 (Matthew: "replace the OK/Cancel pop-ups with the red bottom sheet that Log out uses"): no browser pop-up, the red sheet
  let dialogs = 0; p.on("dialog", d => { dialogs++; d.dismiss(); });
  await p.click("[data-act=caloff]"); await p.waitForSelector(".back:not(.out) .asks [data-act=askgo]", {timeout: 3000});
  const sh = await p.evaluate(() => { const s = document.querySelector(".back:not(.out) .asks"), g = s.querySelector("[data-act=askgo]");
    return {h: s.querySelector("h2").textContent, go: g.textContent, red: getComputedStyle(g).color === getComputedStyle(document.querySelector(".asks .lgo-go")).color && g.classList.contains("lgo-go")}; });
  ok(/Turn off your calendar link\?/.test(sh.h) && sh.go === "Turn off" && sh.red, "Turn off opens the red bottom sheet, like Log out (" + sh.h + " / " + sh.go + ")");
  await p.click(".back:not(.out) .asks [data-act=close]"); await p.waitForTimeout(500);
  ok(!calls.includes("DELETE /api/cal/token") && !!(await p.$("[data-act=caloff]")), "Cancel closes it and nothing changes");
  await p.click("[data-act=calreset]"); await p.waitForSelector(".back:not(.out) .asks [data-act=askgo]", {timeout: 3000}); await p.click(".back:not(.out) .asks [data-act=askgo]"); await p.waitForTimeout(400);
  await p.click("[data-act=caloff]"); await p.waitForSelector(".back:not(.out) .asks [data-act=askgo]", {timeout: 3000}); await p.click(".back:not(.out) .asks [data-act=askgo]"); await p.waitForSelector("[data-act=calon]", {timeout: 5000});
  ok(dialogs === 0, "no browser OK/Cancel pop-up (" + dialogs + ")");
  ok(calls.includes("POST /api/cal/reset") && calls.includes("DELETE /api/cal/token"), "Reset link and Turn off call the API (" + calls.join(", ") + ")");
  await br.close();
} catch(e){ ok(false, "error: " + (e && e.stack || e)); }
stop();
console.log(failed ? failed + " FAILED" : "ALL PASS"); process.exit(failed ? 1 : 0);
