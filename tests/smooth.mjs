// Smoothness (Matthew, Dec 5: "do all of them ... i want the app as smooth as possible"). Mocks the API in the browser (no live data):
//  - any card pulls down to close, not only the after-workout one
//  - moving a workout shows Undo, and Undo puts the plan back here and on the server
//  - a workout being built is kept as a draft when its card closes, and comes back
//  - with no signal, marking a workout done waits on the phone, a pill says so, and it sends itself when the signal is back
//  - opening the app with no signal shows the last saved copy (with what's waiting), not the sign-in screen
// Run: node tests/smooth.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
// The test pins the page clock to a Wednesday (Dec 23, 2026, 12:00 New York) so it never depends on the day it runs. Before, it ran on the real date:
// after 7pm New York the cloud's UTC clock is already the next day, and on a Saturday the plan has a rest day, so there was no Done button to tap.
const NOW = Date.UTC(2026, 11, 23, 17, 0, 0);
const day = n => { const d = new Date(NOW + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mon = (() => { const d = new Date(NOW); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return day(Math.round((d - NOW) / 864e5)); })();
const profile = {name: "T", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, autoAdj: false};   // the self-adjusting week (Build 11) would add its own moves on missed days; this test is about offline saves
const puts = []; let offline = false, meDown = false, busy = false, who = "u1";
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true}), p = await ctx.newPage();
const errs = []; p.on("pageerror", e => errs.push(e.message));
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname === "/api/me"){ if (meDown) return r.abort("internetdisconnected"); return r.fulfill({json: {user: {id: who, name: who === "u1" ? "Tess" : "Sam", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: [], features: {}, strava: {available: true, connected: false}}}); }
  if (m === "PUT" || m === "POST"){ if (offline) return r.abort("internetdisconnected"); if (busy && u.pathname !== "/api/logout") return r.fulfill({status: 429, json: {error: "Slow down."}}); puts.push({path: u.pathname, body: JSON.parse(r.request().postData() || "{}")}); return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(off => { const R = Date; class D extends R { constructor(...a){ if (a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } } window.Date = D; }, NOW - Date.now());
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); } catch(e){} });
await p.goto("http://localhost:8099/index.html"); await p.waitForTimeout(2500);
const pull = sel => p.evaluate(async sel => {
  const sh = document.querySelector(sel); if (!sh) return "no sheet";
  const el = sh.firstElementChild || sh, r = el.getBoundingClientRect(), x = r.left + 30, y = r.top + 6;
  const fire = (type, yy) => { const tc = new Touch({identifier: 1, target: el, clientX: x, clientY: yy}); el.dispatchEvent(new TouchEvent(type, {bubbles: true, cancelable: true, touches: type === "touchend" ? [] : [tc], targetTouches: type === "touchend" ? [] : [tc], changedTouches: [tc]})); };
  fire("touchstart", y); for (let i = 1; i <= 12; i++){ fire("touchmove", y + i * 28); await new Promise(z => setTimeout(z, 16)); } fire("touchend", y + 340); return "ok";
}, sel);

// 1. the Move card pulls down to close
const mvBtn = await p.$('[data-act="mvopen"]');
if (mvBtn){ await mvBtn.click(); await p.waitForSelector(".sheet.mvs", {timeout: 3000}).catch(() => {}); await pull(".sheet.mvs"); await p.waitForTimeout(500); t(!(await p.$(".back .sheet.mvs")), "the Move card closes when pulled down"); }
else t(false, "Today has a Move button to open the Move card");

// 2. move with Undo
await p.click('[data-act="mvopen"]'); await p.waitForSelector(".sheet.mvs");
await p.click(".sheet.mvs [data-act=\"mvsel\"]:not([disabled])"); await p.waitForTimeout(200);
puts.length = 0; await p.click('.sheet.mvs [data-act="mvpick"]'); await p.waitForTimeout(400);
const undoBtn = await p.$(".toast .toast-undo");
t(!!undoBtn, "moving a workout shows an Undo button");
const moved = puts.filter(x => x.path === "/api/profile").pop();
t(moved && (moved.body.profile.swaps || []).length === 1, "the move is saved to the server");
if (undoBtn){ await undoBtn.click(); await p.waitForTimeout(400); }
const back = puts.filter(x => x.path === "/api/profile").pop();
t(back && back !== moved && !back.body.profile.swaps, "Undo puts the plan back on the server too");
t(/Put back/.test(await p.textContent(".toast").catch(() => "")), "Undo says it put it back");

// 3. a workout being built is kept as a draft
const VIEW = ".pane:not(.off) .view, #app > .view";
const GO = x => p.evaluate(({x, VIEW}) => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(VIEW).appendChild(b); b.click(); }, {x, VIEW});
const TAB = x => p.evaluate(x => [...document.querySelectorAll("#tabbar button")].find(b => (b.getAttribute("aria-label") || b.textContent).trim().toLowerCase().startsWith(x)).click(), x);
const rows = () => p.$$eval('[data-act="mywedit"], [data-act="mywopen"], .mywc', x => x.length);
await GO("myw"); await p.waitForTimeout(400);
await p.click('[data-act="mywnew"]'); await p.waitForSelector(".sheet.myws");
await p.fill("#myw-name", "Shoulder day"); await p.fill("#myw-n-0", "Overhead press");
await pull(".sheet.myws"); await p.waitForTimeout(500);
t(!(await p.$(".back .sheet.myws")), "the workout builder pulls down to close");
await p.click('[data-act="mywnew"]'); await p.waitForSelector(".sheet.myws");
t(await p.inputValue("#myw-name") === "Shoulder day" && await p.inputValue("#myw-n-0") === "Overhead press", "opening it again picks up the draft");
await p.click('[data-act="mywsave"]'); await p.waitForTimeout(400);
t(await p.evaluate(() => !localStorage.getItem("hy-mywdraft")), "saving the workout clears the draft");
const n0 = await rows();
const ed = await p.$('[data-act="mywedit"]');
if (!ed){ const o = await p.$('[data-act="mywopen"], .mywc'); if (o){ await o.click(); await p.waitForTimeout(300); } }
const ed2 = await p.$('[data-act="mywedit"]');
if (ed2){ await ed2.click(); await p.waitForSelector(".sheet.myws"); await p.click('[data-act="mywdel"]'); await p.waitForTimeout(400);
  t(!!(await p.$(".toast .toast-undo")) && /deleted/.test(await p.textContent(".toast")), "Delete is one tap, with Undo");
  await p.click(".toast .toast-undo"); await p.waitForTimeout(400); await GO("myw"); await p.waitForTimeout(300);
  t(/Shoulder day/.test(await p.textContent(VIEW)), "Undo brings the workout back"); }
else t(false, "the saved workout has an Edit button");

// 4. no signal: done waits, a pill shows, it sends itself later
await TAB("today"); await p.waitForTimeout(500);
offline = true; puts.length = 0;
const key = await p.evaluate(() => { const b = document.querySelector('[data-act="done"]'); if (!b) return null; b.click(); return b.dataset.key; });
await p.waitForTimeout(700);
const outbox = () => p.evaluate(() => JSON.parse(localStorage.getItem("hy-outbox") || "[]"));
t(!!key && (await outbox()).some(x => x.d.key === key), "marking done with no signal waits on the phone");
t(await p.evaluate(k => { const b = document.querySelector('[data-act="done"][data-key="' + k + '"]'); return !b || b.classList.contains("done") || /Done/.test(b.textContent); }, key), "it still shows as done");
t(/Waiting for signal · 1 change/.test(await p.textContent("#obpill").catch(() => "")), "a pill says 1 change is waiting");
offline = false; await p.evaluate(() => dispatchEvent(new Event("online"))); await p.waitForTimeout(900);
t(puts.some(x => x.path === "/api/done" && x.body.key === key && x.body.done === true), "it sends itself when the signal is back");
t(!(await p.$("#obpill")) && !(await outbox()).length, "the pill goes away and nothing is left waiting");

// 5. opening with no signal (a move made offline waits, and is still there after reopening)
offline = true; await p.click('[data-act="mvopen"]'); await p.waitForSelector(".sheet.mvs");
await p.click(".sheet.mvs [data-act=\"mvsel\"]:not([disabled])"); await p.waitForTimeout(200); await p.click('.sheet.mvs [data-act="mvpick"]'); await p.waitForTimeout(600);
const waiting = (await outbox()).map(x => x.p);
t(waiting.length === 1 && waiting[0] === "/api/profile", "a move made with no signal waits on the phone");
meDown = true; await p.reload(); await p.waitForTimeout(2500);
t(!(await p.$(".welcome")) && !!(await p.$("#tabbar button")), "opening with no signal shows your plan, not the sign-in screen");
t(/No signal/.test(await p.textContent(".toast").catch(() => "")), "it says it's showing what's on the phone");
t(/Waiting for signal · 1 change/.test(await p.textContent("#obpill").catch(() => "")), "the waiting pill is back after reopening");
meDown = false; offline = false; puts.length = 0; await p.evaluate(() => dispatchEvent(new Event("online"))); await p.waitForTimeout(1500);
const sent = puts.find(x => x.path === "/api/profile");
t(sent && (sent.body.profile.swaps || []).length === 1, "back online it sends the move");

// 6. too many requests (429) keeps the change and tries later
await TAB("today"); await p.waitForTimeout(400);
offline = true; const key2 = await p.evaluate(() => { const b = document.querySelector('[data-act="done"]'); if (!b) return null; b.click(); return b.dataset.key; }); await p.waitForTimeout(500);
offline = false; busy = true; await p.evaluate(() => dispatchEvent(new Event("online"))); await p.waitForTimeout(900);
t(!!key2 && (await outbox()).some(x => x.d.key === key2), "a 429 (too many requests) keeps the change waiting instead of dropping it");
t((await outbox()).every(x => x.u === "u1"), "each waiting change belongs to the member who made it");

// 7. signing out keeps your own waiting changes (hidden), clears the saved copy and the workout draft
busy = false; offline = true;
await GO("myw"); await p.waitForTimeout(300); await p.click('[data-act="mywnew"]'); await p.waitForSelector(".sheet.myws"); await p.fill("#myw-name", "Private draft"); await pull(".sheet.myws"); await p.waitForTimeout(500);
await GO("settings"); await p.waitForTimeout(400);
const lo = await p.$('[data-act="logout"]'); if (lo){ await lo.click(); await p.click('.sheet.lgout [data-act="logoutgo"]'); await p.waitForTimeout(800); }   // Dec 15: Log out asks first
t(!!lo && await p.evaluate(() => !localStorage.getItem("hy-me")), "logging out clears the saved copy");
t((await outbox()).length === 1 && !(await p.$("#obpill")), "logging out with no signal keeps your waiting change, out of sight");
t(await p.evaluate(() => !localStorage.getItem("hy-mywdraft")), "logging out clears the workout draft");

// 8. the same member signs back in: their waiting change goes
offline = false; puts.length = 0;
await p.evaluate(() => localStorage.setItem("hp-token", "test")); await p.reload(); await p.waitForTimeout(2500);
t(puts.some(x => x.path === "/api/done" && x.body.key === key2), "signing back in sends the change that was waiting");
t(!(await outbox()).length, "and nothing is left waiting");

// 9. someone else signs in on the same phone: a waiting change is cleared, never sent with their account
await TAB("today"); await p.waitForTimeout(400);
offline = true; await p.click('[data-act="mvopen"]'); await p.waitForSelector(".sheet.mvs");
await p.click(".sheet.mvs [data-act=\"mvsel\"]:not([disabled])"); await p.waitForTimeout(200); await p.click('.sheet.mvs [data-act="mvpick"]'); await p.waitForTimeout(600);
await GO("settings"); await p.waitForTimeout(400); await p.click('[data-act="logout"]'); await p.click('.sheet.lgout [data-act="logoutgo"]'); await p.waitForTimeout(800);
const ob9 = await outbox();
t(ob9.length === 1, "a second change is waiting after sign-out");
offline = false; who = "u2"; puts.length = 0;
await p.evaluate(() => localStorage.setItem("hp-token", "test2")); await p.reload(); await p.waitForTimeout(2500);
t(!puts.some(x => x.path === "/api/profile"), "another member signing in never sends the first member's change");
t(!(await outbox()).length && !(await p.$("#obpill")), "and it's cleared from the phone");
t(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
