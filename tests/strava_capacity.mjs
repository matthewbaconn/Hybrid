// Strava at capacity (Dec 21, 2026: Strava turned down more athlete spots, so the app stays at its current cap).
// A made-up member on a fake iPhone (no live data, no real Strava). Checks that a new member never gets a Connect that goes
// nowhere: every Strava spot says "at capacity for now" and points to Garmin and Apple Health; the onboarding gear step's
// Strava button joins the waitlist and repaints as "On waitlist" (it used to stay stuck on "Opening"); members already
// connected keep Strava exactly as before; and with spots free, Connect still starts Strava's sign-in.
// Run: node tests/strava_capacity.mjs   (serves this folder itself; SHOTS=<dir> saves dark and light phone screenshots)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = 8197;
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]);
  if (p === "/strava-stand-in"){ r.writeHead(200, {"content-type": "text/html"}); return r.end("<!doctype html><html><body>Strava OAuth stand-in</body></html>"); }
  if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-2), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();

// o: {full, connected, wait, theme}
async function open(o){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, userAgent: IPHONE}), p = await ctx.newPage(), errs = [], calls = [];
  p.on("pageerror", e => errs.push(e.message));
  const st = {wait: o.wait || null};
  const strava = o.connected ? {available: true, connected: true, name: "Casey R", last_sync: new Date(Date.now() - 3600e3).toISOString()} : {available: true, connected: false};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()), m = r.request().method(); calls.push(m + " " + u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z", created: new Date().toISOString()}, profile, activities: [], done: [], health: [], features: {}, ai: {on: true, asked: true, needs: false, available: true}, health_link: {on: false},
      strava, ...(st.wait && !o.connected ? {strava_wait: st.wait} : {}), ...(o.full && !o.connected && !st.wait ? {strava_full: true} : {}), garmin: {available: true, connected: false}, devices: []}});
    if (u.pathname === "/api/strava/start"){
      if (o.full){ st.wait = {position: 3, open: false}; return r.fulfill({json: {waitlist: st.wait}}); }
      return r.fulfill({json: {url: "http://localhost:" + PORT + "/strava-stand-in"}});
    }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, o.theme || "dark");
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(1800);
  if (await p.$("#onb")){ await p.click('#onb [data-act="onbx"]'); await p.waitForTimeout(400); }   // the first-run flow may open on its own; each check opens what it needs
  return {p, ctx, errs, calls, st};
}
const txt = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); return e ? e.innerText.replace(/\s+/g, " ").trim() : ""; }, sel);
const goScr = (p, s) => p.evaluate(s => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = s; document.querySelector(".view").appendChild(x); x.click(); }, s).then(() => p.waitForTimeout(400));
const stravaRow = p => p.evaluate(() => { const r = [...document.querySelectorAll(".view .arow")].find(e => /^Strava/.test(e.innerText.trim())); return r ? r.innerText.replace(/\s+/g, " ").trim() : ""; });
// Dec 21 (look A): the row is short, the full wording is in the sheet it opens
const stravaSheet = async p => { await p.click('.view [data-act="dvopen"][data-id="strava"]'); await p.waitForSelector(".dvs"); const s = await txt(p, ".dvs"); await p.click(".dvx"); await p.waitForTimeout(500); return s; };
// Settings > Setup guide opens the first-run flow; skip the meal screen to reach "Connect your gear"
const openGear = async p => { await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "onbopen"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForTimeout(500); await p.click('#onb [data-act="onbmealskip"]'); await p.waitForTimeout(600); };
const gearRow = p => p.evaluate(() => { const r = [...document.querySelectorAll("#onb .onb-row")].find(e => /Strava/.test(e.innerText)); return r ? r.innerText.replace(/\s+/g, " ").trim() : ""; });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, name + ".png")}); };

// 1. Strava full, new member: every place says "at capacity for now" and points to Garmin and Apple Health
for (const theme of ["dark", "light"]){
  const {p, ctx, errs, calls} = await open({full: true, theme});
  await goScr(p, "set-watch");
  const row = await stravaRow(p);
  t(/At capacity for now/.test(row), theme + ": Devices row says at capacity", row);
  t(/Strava is at capacity for now/.test(await stravaSheet(p)) && /Garmin and Apple Health connect right away/.test(await stravaSheet(p)), theme + ": its sheet says at capacity and points to Garmin and Apple Health", row);
  t(!/full right now|10 athletes/.test(await p.evaluate(() => document.body.innerText)), theme + ": no old 'full right now' wording");
  t(!!(await p.$('.view [data-act="stconnect"][aria-label="Join the Strava waitlist"]')), theme + ": the Strava button joins the waitlist, not a sign-in");
  await shot(p, "devices-" + theme);
  await openGear(p);
  const g = await gearRow(p);
  t(/At capacity for now/.test(g) && /Garmin and Apple Health/.test(g) && /Waitlist/.test(g), theme + ": onboarding gear row says at capacity, button reads Waitlist", g);
  await shot(p, "onboarding-gear-" + theme);
  await p.click('#onb .onb-con[data-dev="strava"]'); await p.waitForTimeout(1200);
  const g2 = await gearRow(p);
  t(/On waitlist/.test(g2) && !/Opening/.test(g2) && !(await p.$('#onb .onb-con[data-dev="strava"]')), theme + ": tapping it joins the waitlist and the row repaints (no stuck Opening)", g2);
  t(calls.includes("POST /api/strava/start") && p.url().includes("index.html"), theme + ": asked the server once and stayed in the app (no trip to Strava)");
  t(!!(await p.$('#onb .onb-con[data-dev="garmin"]')), theme + ": Garmin still offers Connect beside it");
  await shot(p, "onboarding-gear-waitlist-" + theme);
  t(!errs.length, theme + ": no page errors", errs.join("; ")); await ctx.close();
}

// 2. Activities with nothing yet: the card says at capacity, and the note points to Garmin and Apple Health
{ const {p, ctx, errs} = await open({full: true});
  await p.click('[data-tab="activities"]'); await p.waitForTimeout(500);
  const card = await txt(p, ".stv-wait");
  t(/^Strava is at capacity for now\./.test(card) && /Join waitlist/.test(card), "Activities card: at capacity with Join waitlist", card);
  { const v = await p.evaluate(() => document.body.innerText); t(/Garmin, Apple Health/.test(v), "Activities points to Garmin and Apple Health", v.slice(0, 500)); }
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

// 3. Already on the waitlist: no Connect anywhere, place in line shown
{ const {p, ctx, errs} = await open({full: true, wait: {position: 2, open: false}});
  await goScr(p, "set-watch");
  const row = await stravaRow(p);
  { const sh = await stravaSheet(p); t(/On the Strava waitlist · #2/.test(sh) && /at capacity for now/.test(sh), "Waitlisted: the sheet has the whole line", sh); }
  t(/Waitlist, #2 in line/.test(row) && !(await p.$('.view [data-act="stconnect"]')), "Waitlisted: place in line, no Connect", row);
  await openGear(p);
  const g = await gearRow(p);
  t(/On waitlist/.test(g) && !(await p.$('#onb .onb-con[data-dev="strava"]')), "Waitlisted: onboarding row shows On waitlist, no button", g);
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

// 4. Members already connected keep Strava as it was
{ const {p, ctx, errs} = await open({full: true, connected: true});
  await goScr(p, "set-watch");
  t(/Strava Connected/.test((await p.evaluate(() => document.querySelector(".apps").innerText)).replace(/\s+/g, " ")), "Connected member: Strava has a Connected card");
  const view = await stravaSheet(p) + await p.evaluate(() => document.body.innerText);
  t(/Linked/.test(view) && /Casey R/.test(view) && !/at capacity/i.test(view) && !(await p.$('.view [aria-label="Join the Strava waitlist"]')), "Connected member: Strava linked, no capacity line", view.slice(0, 900));
  await openGear(p);
  t(/Connected/.test(await gearRow(p)), "Connected member: onboarding row shows Connected");
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

// 5. Spots free (Strava ever raises the cap): Connect still starts the normal Strava sign-in
{ const {p, ctx, errs, calls} = await open({full: false});
  await p.click('[data-tab="activities"]'); await p.waitForTimeout(500);
  const card = await txt(p, ".stv-wait");
  t(/Connect Strava and your workouts come in on their own/.test(card) && !/capacity|full/i.test(card), "Spots free: Activities offers a plain Connect", card);
  await openGear(p);
  const g = await gearRow(p);
  t(/Connect/.test(g) && !/capacity|Waitlist/i.test(g), "Spots free: onboarding row offers Connect", g);
  await p.click('#onb .onb-con[data-act="stvask"]'); await p.waitForTimeout(500);   // the sheet with Strava's own button
  await p.click('.stvask [data-act="onbcon"][data-dev="strava"]'); await p.waitForTimeout(1500);
  t(calls.includes("POST /api/strava/start") && /strava-stand-in/.test(p.url()), "Spots free: Connect goes to Strava's sign-in", p.url());
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL STRAVA CAPACITY TESTS PASSED");
process.exit(bad ? 1 : 0);
