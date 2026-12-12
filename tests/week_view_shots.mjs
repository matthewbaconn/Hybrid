// Phone screenshots of the Plan tab's 7-day row, light and dark, at iPhone widths (Dec 10, 2026: week view colors + time off).
// Mocks the API in the browser (test member only, no live data). Used for the PR's before/after pictures.
//   OUT=<dir> node tests/week_view_shots.mjs            (serves this folder itself)
// Scenes: a normal week (done, missed, skipped, planned) and a week with time off (paused days, then the ramp back).
// SHEETS=1 adds the press-and-hold day menu and the Time off sheet; LEGEND=1 the colour key open; SCENES=week limits scenes.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = process.env.OUT || "/tmp/week-shots"; fs.mkdirSync(OUT, {recursive: true});
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8109;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
// a hybrid week: runs on 5 days and 2 lifts, the long run on Saturday
const prof = {name: "Casey", goal: "half", raceDate: add(monday, 7 * 14 + 6), weekly: 25, longest: 9, prDist: "none", days: [0, 1, 2, 3, 5], longDay: 5, lifts: 2, liftExp: "Some", weight: 170, start: add(monday, -21), built: add(monday, -21), pv: 2};
const me = (profile, done) => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile, activities: [], done, features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}});
const b = await chromium.launch();
async function shoot(name, j, {theme, width, after, screen}){
  const ctx = await b.newContext({viewport: {width, height: 760}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}), p = await ctx.newPage();
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", th); } catch(e){} }, theme);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? j : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {});
  await p.click('#tabbar [data-tab="plan"]'); await p.waitForSelector(".weekhead-card"); await p.waitForTimeout(500);
  if (after) await after(p);
  await p.waitForTimeout(350);
  if (screen){ await p.screenshot({path: path.join(OUT, name + ".png")}); await ctx.close(); return; }
  const el = await p.$(".weekhead-card"), box = await el.boundingBox();
  await p.screenshot({path: path.join(OUT, name + ".png"), clip: {x: 0, y: Math.max(0, box.y - 12), width, height: Math.min(760, box.height + 24)}});
  if (process.env.FULL) await p.screenshot({path: path.join(OUT, name + "-full.png")});
  await ctx.close();
}
// this week: Monday and Tuesday done, Wednesday missed (when today is later in the week), Thursday skipped
const doneKeys = [add(monday, 0) + "-0", add(monday, 0) + "-1", add(monday, 1) + "-0"].filter(k => k.slice(0, 10) < today);
const normal = {...prof, skips: add(monday, 3) < today ? [add(monday, 3) + "-0"] : []};
const away = {...prof, pauses: [{from: add(today, -3), to: add(today, -1), why: "sick"}]};
const scenes = [["week", me(normal, doneKeys)], ["timeoff", me(away, doneKeys.filter(k => k.slice(0, 10) < add(today, -3)))]];
const only = process.env.SCENES ? process.env.SCENES.split(",") : null;
const legend = async p => { const k = await p.$('[data-act="wkkey"]'); if (k){ await k.click(); await p.waitForTimeout(300); } };
const hold = async p => { await p.dispatchEvent('.strip .sd[data-date="' + add(today, 1) + '"]', "contextmenu"); await p.waitForTimeout(350); };
const sheet = async p => { await hold(p); await p.click('.dhs [data-act="pauseopen"]'); await p.waitForTimeout(250);
  await p.click('.pzs [data-k="why"][data-v="injured"]'); await p.click('.pzs [data-k="until"][data-v="14"]'); await p.waitForTimeout(300); };
try {
  if (process.env.SHEETS) for (const theme of ["dark", "light"]){
    await shoot("dayhold-" + theme, me(normal, doneKeys), {theme, width: 390, after: hold, screen: true});
    await shoot("sheet-" + theme, me(normal, doneKeys), {theme, width: 390, after: sheet, screen: true});
  }
  for (const [s, j] of scenes) for (const theme of ["dark", "light"]) for (const width of [390, 320]){
    if (only && !only.includes(s)) continue;
    await shoot(s + "-" + theme + "-" + width, j, {theme, width});
    if (process.env.LEGEND && width === 390) await shoot(s + "-" + theme + "-" + width + "-key", j, {theme, width, after: legend});
  }
} finally { await b.close(); srv.close(); }
console.log("shots in " + OUT);
