// A new member's first week (Dec 15, Matthew: "hide days before their sign-up date (no 'Mark as done' on them)"). Week 1
// starts on its Monday, so a member who joined on a Thursday saw Monday to Wednesday as workouts to mark done. Runs index.html
// with the clock set to Thursday Dec 17, 2026 and a mocked account that joined that morning. Checks on the Plan tab:
//   - Monday to Wednesday show "Before you joined" and no workouts or Mark as done
//   - Thursday onward keep their workouts and Mark as done
//   - the week's distance counts only the days from Thursday
//   - a day checked off before joining (a member who used the app signed out first) keeps its workout
//   - a member who joined months ago sees this week unchanged
// Run: node tests/join_week.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8098;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const PROF = {name: "Casey", goal: "half", raceDate: "2027-03-14", weekly: 20, longest: 8, prDist: "none", days: [0, 1, 2, 3, 4, 5], longDay: 5, lifts: 0, liftExp: "Some", weight: 170, start: "2026-12-14", built: "2026-12-17", pv: 1};
const b = await chromium.launch();
async function plan(created, done){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, timezoneId: "America/New_York"});
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hp-onb-v1-u1", "1"); } catch(e){} });
  const p = await ctx.newPage(); p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.clock.install({time: new Date("2026-12-17T15:00:00Z")});
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created}, profile: PROF, activities: [], done: done || [], features: {},
      strava: {available: false, connected: false}, push: {devices: 0}, settings: {tz: "America/New_York", onb: {done: "2026-12-17"}}} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('[data-tab="plan"]').click()); await p.waitForSelector("#d-2026-12-14", {timeout: 5000});
  // Plan v6 (Dec 22): each day is a card; its workouts and Mark as done are in the day's sheet (tap the card)
  const r = await p.evaluate(() => ({days: Object.fromEntries([...document.querySelectorAll("article.day")].map(a => { a.click(); const sh = document.querySelector(".back:not(.out) .sheet.pds");
      const o = [a.id.slice(2), {done: !!(sh && sh.querySelector('[data-act="done"]')), sess: sh ? sh.querySelectorAll(".sess").length : 0, text: a.textContent + " " + (sh ? sh.textContent : "")}];
      document.querySelectorAll(".back").forEach(x => x.remove()); return o; })),
    dist: ((document.querySelector(".pv6-num") || {}).textContent || "").replace(/^.*of ([\d.]+).*$/s, "$1")}));
  await ctx.close(); return r;
}
try {
  // joined Thursday morning in New York (14:00 UTC); the server stores UTC "YYYY-MM-DD HH:MM:SS"
  const a = await plan("2026-12-17 14:00:00");
  for (const d of ["2026-12-14", "2026-12-15", "2026-12-16"]) t(a.days[d] && !a.days[d].done && !a.days[d].sess && /Before you joined/.test(a.days[d].text), d + " (before joining) shows \"Before you joined\" and nothing to mark done");
  for (const d of ["2026-12-17", "2026-12-18"]) t(a.days[d] && a.days[d].done && a.days[d].sess > 0, d + " keeps its workout and Mark as done");
  const old = await plan("2026-09-01 14:00:00");
  t(["2026-12-14", "2026-12-15", "2026-12-16"].every(d => old.days[d].sess > 0 && old.days[d].done), "a member who joined in September sees Monday to Wednesday unchanged");
  t(parseFloat(a.dist) < parseFloat(old.dist), "the week's distance counts only the days from joining (" + a.dist + " vs " + old.dist + ")");
  // joined 1:00 UTC Friday = 8pm Thursday in New York: Thursday is their sign-up day, not a day before it
  const late = await plan("2026-12-18 01:00:00");
  t(late.days["2026-12-17"].sess > 0 && /Before you joined/.test(late.days["2026-12-16"].text), "the sign-up day is the member's own local day (8pm Thursday in New York, stored as Friday UTC)");
  const kept = await plan("2026-12-17 14:00:00", ["2026-12-15-0"]);
  t(kept.days["2026-12-15"].sess > 0 && !/Before you joined/.test(kept.days["2026-12-15"].text), "a day already checked off keeps its workout");
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
