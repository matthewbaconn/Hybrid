// Re-ask for reminders sooner for members who never trained (Dec 16, Build lead: 14 of 18 members with a plan and no workout
// after 48h logged nothing; only 3 of 19 stuck members had reminders on). Mocks the API in the browser (no live data).
// Checks: said Not now 3 days ago + never trained: the "Want a nudge to train?" card shows on Today; said Not now 1 day ago: no card;
// trained + Not now 3 days ago: no card (still 7 days); trained + 8 days: card.
// Run: node tests/nudge_early.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const prof = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [0, 2, 4, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -5), pv: 2};
const ran = [{id: "a1", source: "manual", date: add(today, -1), type: "run", name: "Easy run", mi: 3, minutes: 30}];
const b = await chromium.launch();
async function card(asked, trained){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} });
  const p = await ctx.newPage(); p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -5) + "T10:00:00Z"}, profile: prof, activities: trained ? ran : [], done: [], features: {},
      settings: {notif_ask: asked}, strava: {available: false, connected: false}, push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}}});
    return r.fulfill({json: {}});
  });
  await p.goto("http://localhost:8099/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(2500);
  const has = !!(await p.$(".nudge")); await ctx.close(); return has;
}
try {
  t(await card(add(today, -3), false), "never trained, Not now 3 days ago: the nudge card shows");
  t(!(await card(add(today, -1), false)), "never trained, Not now yesterday: no card yet");
  t(!(await card(add(today, -3), true)), "trained, Not now 3 days ago: no card (still 7 days)");
  t(await card(add(today, -8), true), "trained, Not now 8 days ago: the nudge card shows");
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "nudge early: all checks pass"); process.exit(bad ? 1 : 0);
