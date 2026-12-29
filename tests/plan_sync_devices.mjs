// A change made on another phone shows here without closing the app (Dec 14, 2026). Matthew moved a strength workout to
// today on one iPhone; his other iPhone, left open in the background, still showed the old run, because the plan and
// check-offs were only read from the account when the app started. Mocks the API with a made-up member; no member data.
// Checks: coming back to the app reads the account again and shows the moved day and another phone's check-off; a read that
// started before this phone's own change never undoes it; a change waiting for signal on this phone is never overwritten.
//   node tests/plan_sync_devices.mjs
import {chromium} from "playwright";
import {jumpClock} from "./clock_jump.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8151);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
// The whole test runs at noon: it moves its pretend clock on by about 6 minutes, so a run started just before midnight used to
// end on the next day and look for a workout that was no longer today's (Dec 28, 11:56 PM UTC).
const NOON = new Date().setHours(12, 0, 0, 0);
const day = n => { const d = new Date(NOON + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
let base = null;   // set once the page has HP (plan.js), which gives today's weekday
const server = {profile: null, done: []}; let putCalls = 0, meCalls = 0, meDelay = 0, meSnapshot = null, doneDelay = 0;
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = [];
p.on("pageerror", e => errs.push(e.message));
await p.clock.install({time: NOON});
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname === "/api/me"){ meCalls++; const snap = meSnapshot || {profile: server.profile, done: server.done.slice()}; if (meDelay) await new Promise(f => setTimeout(f, meDelay));
    return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: snap.profile, done: snap.done, activities: [], health: [], features: {}, ai: {on: true, asked: true, needs: false, available: true}, health_link: {on: false}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}}}); }
  if (m === "PUT" && u.pathname === "/api/profile"){ putCalls++; server.profile = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); }
  if (m === "PUT" && u.pathname === "/api/done"){ if (doneDelay) await new Promise(f => setTimeout(f, doneDelay)); const d = JSON.parse(r.request().postData()); server.done = server.done.filter(k => k !== d.key); if (d.done) server.done.push(d.key); return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); });
const T0 = day(0);
server.profile = base = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 0, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
await p.goto("http://localhost:8151/index.html"); await p.waitForTimeout(2200);
const today = await p.evaluate(() => HP.dow(HP.isoLocal ? HP.isoLocal(new Date()) : ""));
// three run days (tomorrow, and 2 and 3 days on), so tomorrow surely has a run and today is a rest day. None falls on
// yesterday or the day before: Build 11's self-adjusting week (#759) moves a run missed there onto today.
const d1 = (today + 1) % 7, d3 = (today + 2) % 7, d5 = (today + 3) % 7;
// a plan starts on a Monday, as every plan the app builds does (moves only work inside Monday-to-Sunday weeks)
// the last two days count as already looked at by the self-adjusting week (profile.autoMv), so a missed run there doesn't
// move onto today on its own: this test is about another phone's changes, not automatic moves (tests/plan_autoshift_app.mjs)
base = {...base, start: day(-today - 14), weekly: 15, days: [d1, d3, d5].sort((x, y) => x - y), longDay: d5, autoMv: [[day(-2), day(-2)], [day(-1), day(-1)]]};
server.profile = base;
await p.reload(); await p.waitForTimeout(2200);
// today's workout on the Today screen: "done" (its card shows Done), "open" (its Done button), or "none" (a rest day)
const btn = () => p.evaluate(d => document.querySelector(".t6hero.t6dn, .hub-hero.hdn") ? "done" : document.querySelector('[data-act="done"][data-key^="' + d + '-"], [data-act="ldone"][data-key^="' + d + '-"]') ? "open" : "none", T0);
const comeBack = async () => { await jumpClock(p, 61000); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(2600); };
t(await btn() === "none", "the app opens with today as a rest day, from the account");
console.log("  days " + JSON.stringify(base.days) + ", today " + today + ", screen: " + await p.evaluate(() => ((document.querySelector(".view") || document.body).innerText || "").replace(/\s+/g, " ").slice(0, 300)));

// another phone moves tomorrow's run to today; this phone comes back from the background
server.profile = {...base, swaps: [[T0, day(1)]]};
let calls0 = meCalls; await comeBack();
t(meCalls > calls0, "coming back to the app reads the account again");
t(await btn() === "open", "the run moved to today on another phone shows here");
if (bad) console.log("  puts " + putCalls + ", screen: " + await p.evaluate(() => JSON.stringify({active: (document.activeElement || {}).tagName, sheets: [...document.querySelectorAll(".back:not(.out)")].map(x => (x.id || x.className) + ": " + (x.innerText || "").replace(/\s+/g, " ").slice(0, 160)), outbox: localStorage.getItem("hy-outbox"), tab: (document.querySelector(".view") || {}).className, text: ((document.querySelector(".view") || document.body).innerText || "").replace(/\s+/g, " ").slice(0, 400), done: [...document.querySelectorAll('[data-act="done"]')].map(x => x.dataset.key)})));

// another phone checks it off
server.done = [T0 + "-0"]; await comeBack();
t(await btn() === "done", "a workout checked off on another phone shows checked off here");

// coming back again within a minute doesn't read the account again
calls0 = meCalls; await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(2200);
t(meCalls === calls0, "a quick switch back within a minute doesn't read the account again");

// another phone un-checks it
server.done = []; await comeBack();
t(await btn() === "open", "a workout un-checked on another phone shows open here");

// this phone checks it off while a slow read (which started before the tap, with the old copy) is on its way
meDelay = 1500; doneDelay = 300;
await jumpClock(p, 61000); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
await p.waitForTimeout(1700);   // the read has started (1.5s after coming back) and is waiting
await p.click('[data-act="done"][data-key^="' + T0 + '-"]');
await p.waitForTimeout(2500); meDelay = 0; doneDelay = 0;
t(await btn() === "done", "a read that started before this phone's own tap doesn't undo it");
t(server.done.includes(T0 + "-0"), "this phone's tap reached the account");

// a change waiting for signal on this phone is never replaced by the account's copy
await p.evaluate(([prof, d]) => localStorage.setItem("hy-outbox", JSON.stringify([{k: "PUT /api/profile ", m: "PUT", p: "/api/profile", d: {profile: prof}, u: "u1"}])), [server.profile, T0]);
await p.route(/hybrid-api\.hybridapp\.workers\.dev\/api\/profile/, r => r.abort());
server.profile = base; await comeBack();
t(await btn() !== "none", "a change still waiting for signal on this phone isn't replaced");

t(!errs.length, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
