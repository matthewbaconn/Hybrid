// Food-to-workout card (Dec 19, 2026, retention objective): food logged today, today's session open, nothing checked off in the last
// 2 days -> the "Fuel, then train" card shows on Today. No food: no card. Checked off yesterday: no card. Not now hides it.
// Mocks the API in the browser (no live data). Run: node tests/food_to_workout.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const prof = {name: "Casey", goal: "fitness", weekly: 40, longest: 14, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: add(today, -((new Date(today + "T12:00:00").getDay() + 6) % 7)), built: add(today, -9), pv: 2};
const meal = d => ({id: "f" + d, date: d, meal: "Breakfast", name: "Oats", cal: 350, protein: 12, carbs: 60, fat: 6});
const ran = d => [{id: "a" + d, source: "manual", date: d, type: "run", name: "Easy run", mi: 3, minutes: 30}];
const b = await chromium.launch();
async function run(food, acts, dismiss){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  const p = await ctx.newPage(); p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -9) + "T10:00:00Z"}, profile: prof, activities: acts.concat(ran(add(today, -8))), done: [], food, features: {}, settings: {notif_ask: today}, strava: {available: false, connected: false}, push: {key: "", devices: 0}}});
    return r.fulfill({json: {}});
  });
  await p.goto("http://localhost:8098/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(2500);
  let has = !!(await p.$(".ftw")), gone = null;
  if (process.env.SHOT && has){ await (await p.$(".ftw")).scrollIntoViewIfNeeded(); await p.screenshot({path: process.env.SHOT}); }
  if (dismiss && has){ await p.click('.ftw [data-act="ftwno"]'); await p.waitForTimeout(500); gone = !(await p.$(".ftw")); }
  await ctx.close(); return dismiss ? [has, gone] : has;
}
try {
  t(await run([meal(today)], []), "food today, no recent workout: the card shows");
  t(await run([meal(add(today, -1))], []), "food yesterday, no recent workout: the card shows");
  t(!(await run([], [])), "no food logged: no card");
  t(!(await run([meal(today)], ran(add(today, -1)))), "workout yesterday: no card (already coming back)");
  const [h, g] = await run([meal(today)], [], true); t(h && g, "Not now hides the card");
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "food to workout: all checks pass"); process.exit(bad ? 1 : 0);
