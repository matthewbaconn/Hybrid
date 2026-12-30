// Extra workouts on the Plan week row (Dec 21, 2026, member report: an Apple Health strength session on a rest day showed
// in Activities but the Plan day still read "rest", so it looked like the app ignored it).
// Mocks the API in the browser (no live data). Checks:
//   - a strength workout or a walk on a rest day is said on that day's card ("Done: strength · 1h 7 min") and in its sheet
//   - a rest day with nothing logged still reads as rest
// Run: node tests/plan_extra_workouts.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8131;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
// an everyday plan with cardio only on Sundays, so Monday to Saturday are rest days
const prof = {name: "Colin", goal: "everyday", days: [6], cardioDays: [6], lifts: 0, liftDays: [], liftExp: "Some", weight: 180, start: add(monday, -14), built: add(monday, -14), pv: 2};
const b = await chromium.launch();
try {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  // last week's Tuesday (strength) and Wednesday (walk); Monday stays an empty rest day
  const base = add(monday, -7), d1 = add(base, 1), d2 = add(base, 2);
  const acts = [{id: "a1", source: "apple", date: d1, type: "lift", name: "Traditional Strength Training", sport: "TraditionalStrengthTraining", minutes: 67, mi: 0},
    {id: "a2", source: "apple", date: d2, type: "other", name: "Walking", sport: "Walking", minutes: 46, mi: 2.4}];
  const me = {user: {id: "u1", name: "Colin Test", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: prof, activities: acts, done: [], features: {},
    strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}};
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? me : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(1200);
  // open Plan and step back to the week that holds d1, then read the 7-day row
  await p.click('#tabbar [data-tab="plan"]'); await p.waitForTimeout(600);
  for (let i = 0; i < 3 && !(await p.$('#d-' + d1)); i++){ await p.click('[data-act="wk"][data-dir="-1"]'); await p.waitForTimeout(400); }
  // Build 11: the day cards say it (the week row has no blocks any more)
  await p.waitForSelector("#d-" + d1, {timeout: 5000}); const card = d => p.$eval("#d-" + d, e => ({t: e.innerText.replace(/\s+/g, " "), l: e.getAttribute("aria-label")}));
  const c1 = await card(d1), c2 = await card(d2), c0 = await card(base); console.log(JSON.stringify([c1, c2, c0]));
  t(/Done: strength · 1h 7 min/.test(c1.t) && !/Walk, stretch/.test(c1.t), "strength on a rest day: the day says Done: strength, with the time");
  t(/done: strength/i.test(c1.l), "a screen reader hears it too");
  t(/Done: walk · 46 min/.test(c2.t), "a walk on a rest day: the day says Done: walk");
  t(/Walk, stretch, sleep/.test(c0.t), "a rest day with nothing logged still reads as rest");
  await p.click("#d-" + d1); await p.waitForSelector(".sheet.pds"); t(/Done: strength/.test(await p.$eval(".sheet.pds", e => e.innerText)), "the day's sheet says it too");
  // Dec 28: strength on a day that plans a walk reads as strength; a second workout beside the planned one is named
  await ctx.close();
  { const D = add(base, 6), c2 = await b.newContext({viewport: {width: 390, height: 844}}), q = await c2.newPage(); q.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
    await c2.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); } catch(e){} });
    const lift = (id, date) => ({id, source: "apple", date, type: "lift", name: "Traditional Strength Training", sport: "TraditionalStrengthTraining", minutes: 71, mi: 0});
    const D0 = add(base, 0), me2 = {...me, profile: {name: "", goal: "everyday", days: [0, 3, 6], longDay: 6, lifts: 3, liftExp: "Some", cardio: "walk", fitLevel: "some", start: add(monday, -14), built: add(monday, -14), pv: 3},
      done: [D + "-0", D0 + "-0"], activities: [lift("s1", D), lift("s2", D0), {id: "s3", source: "apple", date: D0, type: "other", name: "Walking", sport: "Walking", minutes: 40, mi: 2}, {id: "s4", source: "apple", date: D0, type: "other", name: "Workout", sport: "Workout", minutes: 6, mi: 0}]};
    await q.route(/^https?:\/\/(?!localhost)/, r => /hybrid-api|milesetapp/.test(r.request().url()) ? r.fulfill({json: new URL(r.request().url()).pathname === "/api/me" ? me2 : {ok: true}}) : r.abort());
    await q.goto("http://localhost:" + PORT + "/"); await q.waitForSelector("#tabbar", {timeout: 15000}); await q.waitForTimeout(1200);
    await q.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));   // the save sheet for the newest workout
    await q.click('#tabbar [data-tab="plan"]'); await q.waitForTimeout(600);
    for (let i = 0; i < 3 && !(await q.$("#d-" + D)); i++){ await q.click('[data-act="wk"][data-dir="-1"]'); await q.waitForTimeout(600); }
    const card = d => q.$eval("#d-" + d, e => ({t: e.innerText.replace(/\s+/g, " "), l: e.getAttribute("aria-label")})), w = await card(D), l = await card(D0); console.log(JSON.stringify([w, l]));
    t(/Strength · 1h 11 min Instead of (brisk|long) walk/.test(w.t) && /: Strength, done, instead of/i.test(w.l), "strength on a walk day: the card says strength, instead of the walk");
    t(/Also done: walk · 40 min/.test(l.t) && !/workout/i.test(l.t), "a walk beside the planned strength is named, a 6 min workout isn't");
    if (process.env.SHOTS) await (await q.$("#d-" + D)).scrollIntoViewIfNeeded().then(() => q.screenshot({path: process.env.SHOTS + "/walk-day.png"}));
    await q.click("#d-" + D); await q.waitForSelector(".sheet.pds"); const sh = await q.$eval(".sheet.pds", e => e.innerText); t(/Done: strength · 71 min/.test(sh) && !/On target/.test(sh), "its sheet says Done: strength, and never On target");
    if (process.env.SHOTS){ await q.waitForTimeout(500); await q.screenshot({path: process.env.SHOTS + "/walk-sheet.png"}); } await c2.close(); }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
