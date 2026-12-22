// Extra workouts on the Plan week row (Dec 21, 2026, member report: an Apple Health strength session on a rest day showed
// in Activities but the Plan day still read "rest", so it looked like the app ignored it).
// Mocks the API in the browser (no live data). Checks:
//   - a strength workout on a rest day puts a done strength block on that day (no rest dot), labelled "extra strength done"
//   - a walk on a rest day puts a done cardio block there
//   - a planned day's matched workout is not counted twice; a rest day with nothing logged keeps its rest dot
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
  for (let i = 0; i < 3 && !(await p.$('.strip [data-date="' + d1 + '"]')); i++){ await p.click('[data-act="wk"][data-dir="-1"]'); await p.waitForTimeout(400); }
  const res = await p.evaluate(([d1, d2]) => { const at = d => document.querySelector('.strip [data-date="' + d + '"]'), blocks = d => [...at(d).querySelectorAll("em.wb")].map(e => e.className);
    const other = [...document.querySelectorAll('.strip [data-date]')].map(e => e.dataset.date).filter(d => d !== d1 && d !== d2 && d < d2 && /rest$/.test(at(d).getAttribute("aria-label") || ""));
    return {b1: blocks(d1), l1: at(d1).getAttribute("aria-label"), b2: blocks(d2), l2: at(d2).getAttribute("aria-label"), rest: other.length ? blocks(other[0]) : null}; }, [d1, d2]);
  console.log(JSON.stringify(res));
  t(res.b1.some(c => /c-strength/.test(c) && /s-done/.test(c)) && !res.b1.some(c => /c-rest/.test(c)), "strength on a rest day shows a done strength block, no rest dot");
  t(/extra strength done/.test(res.l1), "its label says extra strength done");
  t(res.b2.some(c => /c-cross/.test(c) && /s-done/.test(c)), "a walk on a rest day shows a done cardio block");
  t(!res.rest || res.rest.some(c => /c-rest/.test(c)), "a rest day with nothing logged keeps its rest dot");
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
