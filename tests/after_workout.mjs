// After-workout sheet (Matthew, Nov 18 10:43am: "after each activity ... a pop up for the bottom of the page next time it's opened
// like Strava where they can edit the name"). Mocks the API in the browser (no live data): a run synced today slides up once,
// can be renamed and shared (incl. every mile as bars); it never shows again, and older or hand-logged workouts never pop up.
// Run: node tests/after_workout.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const enc = pts => { let out = "", pl = 0, pg = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [a, b] of pts){ const la = Math.round(a * 1e5), lg = Math.round(b * 1e5); out += e(la - pl) + e(lg - pg); pl = la; pg = lg; } return out; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 14); return day(Math.round((d - Date.now()) / 864e5)); })();
const route = Array.from({length: 60}, (_, i) => [27.63 + Math.sin(i / 9) * .01, -80.39 + i * .0006]);
const laps = [8.3, 8.2, 8.13, 8.2, 7.77, 7.62, 7.67, 7.32].map(m => [1609.34, m * 60, 150 + Math.round(m)]);
const run = {id: "a-today", source: "strava", date: day(0), start_local: day(0) + "T07:05:00", type: "run", name: "Morning Run", mi: 8.08, minutes: 63.8, avg_hr: 165, max_hr: 182, poly: enc(route), laps: JSON.stringify(laps)};
const old = {id: "a-old", source: "strava", date: day(-5), start_local: day(-5) + "T07:00:00", type: "run", name: "Old Run", mi: 5, minutes: 42};
const hand = {id: "a-hand", source: "manual", date: day(0), type: "lift", name: "Lift", minutes: 45};
const profile = {name: "T", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
let renamed = null, details = null, shoe = null;
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
await p.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
await p.route(/tile\.openstreetmap/, r => r.fulfill({body: PNG, contentType: "image/png"}));   // stand-in street tiles
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [run, old, hand], features: {rename: true}, strava: {available: true, connected: false}}});
  if (m === "PUT" && /\/api\/activity\/.+\/details/.test(u.pathname)){ details = JSON.parse(r.request().postData()); return r.fulfill({json: {ok: true, activity: {type: details.type || "run", descr: details.descr, tag: details.tag, note: details.note, gear_id: details.gear_id, rpe: details.rpe}, gear: [{id: "g1", name: "Pegasus 41", mi: 128.1, start_mi: 120, retired: false}]}}); }
  if (m === "POST" && u.pathname === "/api/gear"){ shoe = JSON.parse(r.request().postData()); return r.fulfill({json: {ok: true, id: "g1", gear: [{id: "g1", name: shoe.name, mi: +shoe.start_mi, start_mi: +shoe.start_mi, retired: false}]}}); }
  if (m === "PUT" && /\/api\/activity\/.+\/name/.test(u.pathname)){ renamed = JSON.parse(r.request().postData()).name; return r.fulfill({json: {name: renamed, src_name: "Morning Run"}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){}
  window.__shared = null; navigator.canShare = () => true; navigator.share = async d => { const f = d.files[0]; const bm = await createImageBitmap(f); const oc = new OffscreenCanvas(bm.width, bm.height), g = oc.getContext("2d"); g.drawImage(bm, 0, 0); window.__shared = {name: f.name, w: bm.width, h: bm.height, corner: g.getImageData(4, 4, 1, 1).data[3]}; }; });
await p.goto("http://localhost:8098/index.html");
const sheet = await p.waitForSelector(".back.apl .apls", {timeout: 10000}).catch(() => null);
t(!!sheet, "a run synced today slides up the next time the app opens");
t(await p.inputValue("#apl-q").catch(() => "") === "Morning Run", "it opens on that run, ready to rename");
t(await p.$$eval(".back", x => x.length) === 1, "only one sheet: older and hand-logged workouts don't stack up");
const box = await p.$eval(".apls", e => { const r = e.getBoundingClientRect(); return {bottom: r.bottom, h: innerHeight}; });
t(box.h - box.bottom < 40, "it sits at the bottom of the screen");
await p.waitForSelector(".apls .apl-map .leaflet-tile-loaded", {timeout: 10000}).catch(() => null);
t(await p.$$eval(".apls .apl-map .leaflet-tile-loaded", x => x.length) > 0 && await p.$$eval(".apls .apl-map .leaflet-overlay-pane path", x => x.length) >= 2, "the route sits on a street map, like the workout cards (Matthew, Nov 27)");
await p.evaluate(() => { window.__aplMap = document.querySelector(".apls .apl-map"); });
await p.fill("#apl-q", "Tempo by the river");
await p.click(".apl-more summary"); // the extra fields sit under Add details (Dec 5 redesign)
await p.fill("#apl-d", "Felt smooth, negative split the last 3.");
await p.click('[data-act="apltag"][data-k="workout"]');
await p.click('[data-act="aplrpe"][data-n="7"]');
t(await p.inputValue("#apl-q") === "Tempo by the river" && /smooth/.test(await p.inputValue("#apl-d")), "tapping a tag or effort keeps what was typed");
t(/7\/10 · Hard/.test(await p.textContent(".apl-feel")), "how it felt shows 7/10 · Hard");
t(await p.evaluate(() => document.querySelector(".apls .apl-map") === window.__aplMap), "tapping a tag or effort keeps the same map (no flash, no re-download)");
await p.fill("#apl-n", "Left calf tight at mile 5.");
await p.click('[data-act="aplshoe"]'); await p.fill("#apl-sn", "Pegasus 41"); await p.fill("#apl-sm", "120"); await p.click('[data-act="aplshoeadd"]');
await p.waitForFunction(() => document.querySelector("#apl-g") && document.querySelector("#apl-g").value === "g1", null, {timeout: 5000}).catch(() => {});
t(shoe && shoe.name === "Pegasus 41" && +shoe.start_mi === 120 && await p.inputValue("#apl-g") === "g1", "new shoes are added with the miles already on them, and picked");
t(await p.inputValue("#apl-d") !== "" && await p.inputValue("#apl-n") !== "", "adding shoes keeps the description and notes");
await p.selectOption("#apl-t", "run");
await p.click('[data-act="aplsave"]');
await p.waitForFunction(() => !document.querySelector(".back.apl"), null, {timeout: 5000}).catch(() => {});
t(renamed === "Tempo by the river" && !(await p.$(".back.apl")), "Save renames it and closes the sheet");
t(details && details.descr === "Felt smooth, negative split the last 3." && details.tag === "workout" && details.rpe === 7 && details.note === "Left calf tight at mile 5." && details.gear_id === "g1" && !("type" in details),
  "Save sends only what changed: description, tag, effort, private note, shoes " + JSON.stringify(details));
// the workout's screen shows it and has an Edit button
await p.evaluate(() => { const b = [...document.querySelectorAll("nav button, .tabbar button, [data-tab]")].find(x => /activit/i.test(x.textContent + (x.dataset.tab || ""))); b && b.click(); });
await p.waitForTimeout(800); if (process.env.DBG){ await p.screenshot({path: '/tmp/dbg.png'}); console.log(await p.evaluate(() => [...document.querySelectorAll('nav button, .tabbar button, [data-tab]')].map(x => x.textContent.trim() + '/' + (x.dataset.tab||'')).join(' ; '))); } await p.waitForSelector('[data-act="actopen"][data-id="a-today"]', {timeout: 5000});   // Dec 21 cards: the list keeps to name and numbers, the description is on the workout's screen
t(/Tempo by the river/.test(await p.textContent("#app")), "the activity list shows the new name");
await p.click('[data-act="actopen"][data-id="a-today"]'); await p.waitForSelector('[data-act="aedit"]');
const det = await p.evaluate(() => document.querySelector(".adescr").textContent + " | " + [...document.querySelectorAll(".adet-chips span")].map(x => x.textContent).join(",") + " | " + document.querySelector(".apnote").textContent);
t(/negative split/.test(det) && /Workout/.test(det) && /Pegasus 41/.test(det) && /Felt 7\/10/.test(det) && /calf/.test(det), "the workout's screen shows description, tag, shoes, effort and the private note");
await p.click('[data-act="aedit"]'); await p.waitForSelector(".back.apl .apls");
t(/Edit workout/.test(await p.textContent(".apls .apl-k")) && await p.inputValue("#apl-d") !== "", "Edit opens the same sheet with what was saved");
await p.click('.apls [data-act="close"]');
const wide = await p.evaluate(() => document.scrollingElement.scrollWidth); t(wide <= 390, "nothing scrolls sideways at 390px (" + wide + ")");
await p.reload(); await p.waitForTimeout(2500);
t(!(await p.$(".back.apl")), "it shows once: reopening the app doesn't bring it back");
// share from the sheet, incl. mile splits (this run has laps)
await p.evaluate(() => localStorage.removeItem("hy-actpop")); await p.reload();
await p.waitForSelector(".back.apl .apls", {timeout: 10000});
await p.click('[data-act="aplshare"]'); await p.waitForSelector('.shs .shs-p span[data-k="bars"]');
t(true, "Share opens the share screen, with every mile as bars for a run that has laps");
await p.click('.shs .shs-p:has(span[data-k="bars"])'); await p.waitForFunction(() => /mile|km/i.test(document.querySelector(".shs-cap b").textContent), null, {timeout: 5000});
await p.click('.shs [data-sh="share"]'); await p.waitForFunction(() => window.__shared, null, {timeout: 10000});
const s = await p.evaluate(() => window.__shared);
t(s.corner === 0 && /-bars\.png$/.test(s.name), `the miles picture is a see-through PNG (${s.w}x${s.h})`);
// Dec 5 (Matthew: "pull the thing down and go on the app and it will automatically save")
const reopen = async () => { await p.evaluate(() => localStorage.removeItem("hy-actpop")); await p.reload(); await p.waitForSelector(".back.apl .apls", {timeout: 10000}); await p.waitForTimeout(400); };
await p.click('[data-act="close"]').catch(() => {}); await reopen(); details = null;
await p.click('[data-act="aplrpe"][data-n="5"]'); await p.click('.apls [data-act="close"]');
await p.waitForFunction(() => !document.querySelector(".back.apl"), null, {timeout: 3000}).catch(() => {});
await p.waitForTimeout(500);
t(!(await p.$(".back.apl")) && details && details.rpe === 5, "closing with X saves the effort picked (" + JSON.stringify(details) + ")");
await reopen(); details = null;
await p.click('[data-act="aplrpe"][data-n="3"]');
const pulled = await p.evaluate(async () => {
  for (const e of [document.querySelector(".sheet.apls"), ...document.querySelectorAll(".sheet.apls *")]) if (e.scrollTop) e.scrollTop = 0;   // from the top, as a finger on the handle; further down the same pull scrolls
  const sh = document.querySelector(".sheet.apls"), el = sh.querySelector(".apl-k") || sh, r = el.getBoundingClientRect(), x = r.left + 20;
  const fire = (type, y) => { const tc = new Touch({identifier: 1, target: el, clientX: x, clientY: y}); el.dispatchEvent(new TouchEvent(type, {bubbles: true, cancelable: true, touches: type === "touchend" ? [] : [tc], targetTouches: type === "touchend" ? [] : [tc], changedTouches: [tc]})); };
  const y = r.top + 5; fire("touchstart", y);
  let mid = false; for (let i = 1; i <= 12; i++){ fire("touchmove", y + i * 25); await new Promise(z => setTimeout(z, 16)); if (i === 6) mid = /translate3d\(0(?:px)?, ?(\d+)/.test(sh.style.transform) && +RegExp.$1 > 0; }
  fire("touchend", y + 300); return mid;
});
await p.waitForFunction(() => !document.querySelector(".back.apl"), null, {timeout: 3000}).catch(() => {});
await p.waitForTimeout(500);
t(pulled, "the card follows your finger as you pull it down");
t(!(await p.$(".back.apl")) && details && details.rpe === 3, "pulling it down closes it and saves (" + JSON.stringify(details) + ")");
await reopen(); details = null; renamed = null;
await p.click('.apls [data-act="close"]'); await p.waitForTimeout(500);
t(details === null && renamed === null, "closing without changes sends nothing");
if (process.env.SHOT){ await p.click('[data-act="close"]').catch(() => {}); await p.evaluate(() => localStorage.removeItem("hy-actpop")); await p.reload(); await p.waitForSelector(".back.apl .apls"); await p.waitForTimeout(2000); await p.screenshot({path: process.env.SHOT}); await p.click('[data-act="aplshare"]'); await p.waitForFunction(() => [...document.querySelectorAll(".shs-i")].every(e => /data:image/.test(e.style.backgroundImage)), null, {timeout: 15000}); await p.screenshot({path: process.env.SHOT.replace(".png", "-share.png"), fullPage: true}); }
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
