// Link a watch card on Today (Dec 15, retention objective). Every member who joined 7+ days ago and had linked a watch, ring
// or app was still active; none of the ones who went quiet had linked anything. Mocks the API in the browser (no live data).
// Checks: a member who has trained, joined 3 days ago, nothing linked: the card shows and Link a watch opens Devices and apps;
// Not now hides it (also after a reload); joined today or 20 days ago: no card; Garmin or Oura linked: no card;
// never trained (the focused day-one Today): no card, the day-one view keeps its own Link your watch.
// Run: node tests/link_card.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
let me = null, saved = null;
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url());
  if (u.pathname === "/api/me") return r.fulfill({json: me});
  if (u.pathname === "/api/profile" && r.request().method() === "PUT"){ saved = JSON.parse(r.request().postData() || "{}"); return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const base = (profile, extra) => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile, activities: [], done: [], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false}, ...extra});
const open = async j => { me = j; await p.goto("http://localhost:8098/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(700); };
const prof = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [0, 2, 4, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 2};
const ran = [{id: "a1", source: "manual", date: add(today, -1), type: "run", name: "Easy run", mi: 3, minutes: 30}];
const mk = (joined, extra) => { const j = base(prof, {activities: ran, ...extra}); j.user.created = joined + "T10:00:00Z"; return j; };
const has = async () => !!(await p.$(".wask"));
try {
  await open(mk(add(today, -3)));
  t(await has(), "trained, joined 3 days ago, nothing linked: the Link a watch card shows");
  if (process.env.SHOT){ await p.$eval(".wask", e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(3000); await p.screenshot({path: process.env.SHOT}); }
  t(/Let your watch log it for you/.test(await p.$eval(".wask", e => e.innerText).catch(() => "")), "it says what linking does");
  await p.evaluate(() => document.querySelector(".wask [data-scr=set-watch]").click()); await p.waitForTimeout(700);
  t(/Devices and apps/.test(await p.innerText("body")), "Link a watch opens Devices and apps");
  await open(mk(add(today, -3)));
  await p.evaluate(() => document.querySelector(".wask [data-act=waskno]").click()); await p.waitForTimeout(400);
  t(!(await has()), "Not now hides the card");
  await open(mk(add(today, -3)));
  t(!(await has()), "and it stays hidden after a reload");
  await p.evaluate(() => localStorage.removeItem("hy-wask"));
  await open(mk(today));
  t(!(await has()), "joined today: no card (day one has its own ask)");
  await open(mk(add(today, -20)));
  t(!(await has()), "joined 20 days ago: no card");
  await open(mk(add(today, -3), {garmin: {available: true, connected: true}}));
  t(!(await has()), "Garmin linked: no card");
  await open(mk(add(today, -3), {devices: [{id: "oura", available: true, connected: true}]}));
  t(!(await has()), "Oura linked: no card");
  const fresh = base(prof); fresh.user.created = add(today, -3) + "T10:00:00Z"; await open(fresh);
  t(!(await has()), "never trained: no card on the focused day-one Today");
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "link card: all checks pass"); process.exit(bad ? 1 : 0);
