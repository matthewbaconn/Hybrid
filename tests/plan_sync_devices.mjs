// A change made on another phone shows here without closing the app (Dec 14, 2026). Matthew moved a strength workout to
// today on one iPhone; his other iPhone, left open in the background, still showed the old run, because the plan and
// check-offs were only read from the account when the app started. Mocks the API with a made-up member; no member data.
// Checks: coming back to the app reads the account again and shows the moved day and another phone's check-off; a read that
// started before this phone's own change never undoes it; a change waiting for signal on this phone is never overwritten.
//   node tests/plan_sync_devices.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8151);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const base = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const server = {profile: base, done: []}; let meCalls = 0, meDelay = 0, meSnapshot = null;
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = [];
p.on("pageerror", e => errs.push(e.message));
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname === "/api/me"){ meCalls++; const snap = meSnapshot || {profile: server.profile, done: server.done.slice()}; if (meDelay) await new Promise(f => setTimeout(f, meDelay));
    return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: snap.profile, done: snap.done, activities: [], health: [], features: {}, ai: {on: true, asked: true, needs: false, available: true}, health_link: {on: false}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}}}); }
  if (m === "PUT" && u.pathname === "/api/profile"){ await new Promise(f => setTimeout(f, 300)); server.profile = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); });
await p.goto("http://localhost:8151/index.html"); await p.waitForTimeout(2000);
const state = () => p.evaluate(k => ({swaps: JSON.stringify(plan.profile.swaps || null), done: !!done[k], meAt: lastMeAt}), day(0) + "-0");
t((await state()).swaps === "null", "the app opens with the plan from the account");

// another phone moves today and tomorrow and checks today off; this phone comes back from the background
server.profile = {...base, swaps: [[day(0), day(1)]]}; server.done = [day(0) + "-0"];
const calls0 = meCalls;
await p.evaluate(() => { lastMeAt = 0; document.dispatchEvent(new Event("visibilitychange")); });
await p.waitForTimeout(2600);
let s = await state();
t(meCalls > calls0, "coming back to the app reads the account again");
t(s.swaps === JSON.stringify([[day(0), day(1)]]), "the day moved on another phone shows here (" + s.swaps + ")");
t(s.done, "a workout checked off on another phone shows checked off here");

// coming back again within a minute doesn't read the account again
const calls1 = meCalls;
await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(2200);
t(meCalls === calls1, "a quick switch back within a minute doesn't read the account again");

// a slow read that started before this phone's own change never undoes it
meDelay = 1200; meSnapshot = {profile: server.profile, done: server.done.slice()};
await p.evaluate(() => { refreshMe(); const prof = {...plan.profile}; delete prof.swaps; plan = buildPlan(prof); api("PUT", "/api/profile", {profile: prof}).catch(() => {}); });
await p.waitForTimeout(2500); meDelay = 0; meSnapshot = null;
s = await state();
t(s.swaps === "null", "a read that started before this phone's own change doesn't undo it");
t(!server.profile.swaps, "this phone's change reached the account");

// a change waiting for signal on this phone is never replaced by the account's copy
await p.evaluate(d => { const prof = {...plan.profile, swaps: [[d, d]]}; plan = buildPlan(prof); localStorage.setItem("hy-outbox", JSON.stringify([{k: "PUT /api/profile ", m: "PUT", p: "/api/profile", d: {profile: prof}, u: "u1"}])); }, day(2));
await p.route(/hybrid-api\.hybridapp\.workers\.dev\/api\/profile/, r => r.abort());
await p.evaluate(() => refreshMe()); await p.waitForTimeout(1500);
s = await state();
t(s.swaps === JSON.stringify([[day(2), day(2)]]), "a change still waiting for signal on this phone isn't replaced");

t(!errs.length, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
