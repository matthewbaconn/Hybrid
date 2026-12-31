// The same account on two phones (Dec 22): food, weight and check-ins logged on one show on the other when it's opened again, not
// only after a restart. Mocks the API in the browser (no live data). Checks:
//   - coming back after a minute shows the other phone's food, and food deleted there goes away here
//   - a food this phone just deleted (still inside its 5-second Undo) never comes back from that read
//   cd api && node ../tests/two_phones.mjs   (serves this folder itself)
import {chromium} from "playwright";
import {jumpClock} from "./clock_jump.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8149;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !x ? "" : " :: " + x)); if (!ok) bad++; };
const today = new Date().toLocaleDateString("en-CA"), item = (id, name) => ({id, date: today, meal: "Lunch", name, cal: 400, protein: 20, carbs: 40, fat: 10});
const DB = {food: [item("f1", "Rice bowl"), item("f2", "Apple pie")], weights: [], checkins: []}; const dels = [], asks = [];
const me = () => ({user: {id: "u1", name: "Avery Tester", email: "avery@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-11-01T10:00:00Z"},
  profile: {name: "Avery", goal: "fitness", level: "intermediate", days: 4, longDay: 6, weight: 170, height: 70, age: 30, sex: "m", start: "2026-12-07", mpw: 15},
  activities: [], done: [], features: {}, settings: {onb: {done: "2026-11-02"}}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {devices: 0}, ...JSON.parse(JSON.stringify(DB))});
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"}), p = await ctx.newPage();
p.on("pageerror", e => t(false, "page error: " + e.message));
// three jumps of over a minute: near midnight the app rightly opens the new day, with no food in it, and the test blamed the app (Dec 30)
{ const d = new Date(); if (d.getHours() === 23 && d.getMinutes() >= 50) d.setHours(12); await p.clock.install({time: d}); }
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|accounts\.google/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()).pathname, m = r.request().method();
  if (u === "/api/me") asks.push([Math.round(performance.now()), DB.food.map(f => f.id).join()]);
  if (u === "/api/me") return r.fulfill({json: me()});
  if (m === "DELETE" && /^\/api\/food\//.test(u)){ dels.push(u.split("/").pop()); DB.food = DB.food.filter(x => x.id !== u.split("/").pop()); return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
await p.goto("http://localhost:" + PORT + "/?test=1"); await p.waitForSelector("#tabbar", {state: "visible", timeout: 10000});
await p.click('#tabbar [data-tab="food"]'); await p.waitForTimeout(400);
const text = () => p.innerText("#app"), back = async () => { await jumpClock(p, 70e3); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.clock.runFor(1700); await p.waitForTimeout(700); };
t(/Rice bowl/.test(await text()) && /Apple pie/.test(await text()), "this phone shows its food");
DB.food = [DB.food[0], item("f3", "Bean chili")]; await back();
// a busy test machine can take longer than back() waits, so wait for the catch-up itself; the check after it still decides
const settle = f => p.waitForFunction(f, null, {timeout: 10000}).catch(() => {});
await settle(() => { const x = document.querySelector("#app").innerText; return /Bean chili/.test(x) && !/Apple pie/.test(x); });
// seen failing now and then in CI only (Dec 22 and 23): a failure prints every account read and what it answered, so the next one
// says whether the app never asked again or asked and didn't draw it
const inside = () => p.evaluate(() => [document.visibilityState, document.activeElement && document.activeElement.tagName]).catch(e => String(e));
let x = await text(); t(/Bean chili/.test(x) && !/Apple pie/.test(x), "opened again a minute later: food added and removed on the other phone is caught up", x.slice(0, 300) + "\n" + JSON.stringify([asks, await inside()]));
DB.food.push(item("f4", "Oat bar")); await jumpClock(p, 70e3);
await p.locator('[data-act="fdel"][data-id="f1"]').first().click(); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.clock.runFor(1700); await p.waitForTimeout(500);
const rows = () => p.locator('[data-act="fdel"]').evaluateAll(e => e.map(y => y.dataset.id));
t(!(await rows()).includes("f1") && !dels.length, "a food deleted here a second ago stays gone while Undo is up", JSON.stringify(await rows()));
await p.clock.runFor(4500); await p.waitForTimeout(300); await back();
await settle(() => { const i = [...document.querySelectorAll('[data-act="fdel"]')].map(e => e.dataset.id); return i.includes("f4") && !i.includes("f1"); });
const ids = await rows(); t(dels.includes("f1") && ids.includes("f4") && !ids.includes("f1"), "once the delete is sent, the next read catches up again", JSON.stringify([dels, ids]));
// the app is left while Undo is still up: the delete is sent on the way out, as a request that outlives the page
await p.evaluate(() => { const f = window.fetch; window.__left = []; window.fetch = (u, o) => { if (o && o.method === "DELETE") window.__left.push([String(u).split("/").pop(), !!o.keepalive, /^Bearer a+$/.test((o.headers || {}).Authorization || "")].join()); return f(u, o); }; });
await p.locator('[data-act="fdel"][data-id="f4"]').first().click(); await p.evaluate(() => window.dispatchEvent(new Event("pagehide"))); await p.waitForTimeout(300);
const left = await p.evaluate(() => window.__left); t(left.length === 1 && left[0] === "f4,true,true" && dels.filter(x => x === "f4").length === 1, "leaving the app during Undo still sends the delete, once", JSON.stringify([left, dels]));
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "Two phones OK"); process.exit(bad ? 1 : 0);
