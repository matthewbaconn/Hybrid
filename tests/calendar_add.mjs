// Add my workouts to my calendar (Dec 1, 2026 feature audit). Mocks the API in the browser. Checks:
//   - Settings > Notifications has "Add workouts to my calendar"
//   - the calendar file holds the next 14 days of planned workouts, each at the usual run time with a 30-minute alert,
//     skips days already checked off, and is valid iCalendar (CRLF lines, one VCALENDAR)
//   - tapping the button hands the phone a .ics file named mileset-workouts.ics
//   - the first-plan reminder sheet offers it too
// Run: node tests/calendar_add.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8092;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const PROF = {name: "Casey", goal: "half", raceDate: add(today, 84), weekly: 20, longest: 8, prDist: "none", days: [0, 2, 4, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 1};
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){}
  try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} });
const p = await ctx.newPage();
p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
const doneKey = [0, 1, 2, 3, 4, 5, 6].map(k => add(today, k)).find(d => PROF.days.includes(dw(d))) + "-0";   // the next run day, already checked off
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
  return r.fulfill({json: u.pathname === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: PROF, activities: [], done: [doneKey], features: {},
    strava: {available: false, connected: false}, push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, settings: {tz: "America/New_York", run_time: "06:30"}} : {ok: true}}); });
const click = sel => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
try {
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(800);
  await click("[data-act=menu]"); await p.waitForTimeout(400); await click('[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(600);
  t(!!(await p.$("[data-act=calics]")), "Settings > Notifications has Add workouts to my calendar");
  const [dl] = await Promise.all([p.waitForEvent("download", {timeout: 5000}), click("[data-act=calics]")]);
  t(dl.suggestedFilename() === "mileset-workouts.ics", "tapping it hands the phone mileset-workouts.ics (" + dl.suggestedFilename() + ")");
  const text = fs.readFileSync(await dl.path(), "utf8");
  const ev = text.split("BEGIN:VEVENT").length - 1, starts = [...text.matchAll(/DTSTART:(\d{8})T(\d{6})/g)];
  const days = starts.map(m => m[1].slice(0, 4) + "-" + m[1].slice(4, 6) + "-" + m[1].slice(6, 8));
  t(ev >= 5 && ev <= 9 && starts.length === ev, "the file holds the next 2 weeks of workouts (" + ev + " events for 4 run days a week, today's done)");
  t(days.every(d => d >= today && d <= add(today, 13)), "every workout falls in the next 14 days (" + days[0] + " to " + days[days.length - 1] + ")");
  t(starts.every(m => m[2] === "063000"), "each starts at the usual run time, 6:30 AM (" + (starts[0] || [])[2] + ")");
  t((text.match(/TRIGGER:-PT30M/g) || []).length === ev, "each has a 30-minute alert");
  t(!text.includes("UID:" + doneKey + "@"), "a workout already checked off is left out");
  t(/^BEGIN:VCALENDAR\r\n/.test(text) && /END:VCALENDAR\r\n$/.test(text) && !/[^\r]\n/.test(text), "valid iCalendar lines (CRLF, one calendar)");
  // a brand-new member building a first plan sees it on the reminder sheet
  const ctx2 = await b.newContext({viewport: {width: 390, height: 844}});
  await ctx2.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} });
  const q = await ctx2.newPage(); q.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await q.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await q.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    return r.fulfill({json: u.pathname === "/api/me" ? {user: {id: "u2", name: "New Runner", email: "u2@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: null, activities: [], done: [], features: {},
      strava: {available: false, connected: false}, push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, settings: {tz: "America/New_York"}} : {ok: true}}); });
  await q.goto("http://localhost:" + PORT + "/"); await q.waitForSelector("#s-date", {timeout: 15000});
  await q.click('label.opt:has(input[value="10k"])'); await q.fill("#s-date", add(today, 70));
  await q.click('[data-act="next"]'); await q.waitForSelector("#s-weekly"); await q.click('[data-act="next"]'); await q.waitForSelector("#s-ft");
  await q.fill("#s-ft", "5"); await q.fill("#s-in", "9"); await q.fill("#s-age", "30"); await q.fill("#s-w", "160");
  await q.click('[data-act="next"]'); await q.waitForSelector("#s-week", {timeout: 5000}); await q.click('[data-act="next"]');
  await q.waitForSelector(".nask", {timeout: 8000});
  t(!!(await q.$(".nask [data-act=calics]")), "the first-plan reminder sheet offers it too");
  await ctx2.close();
} catch(e){ console.log("FAIL error: " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
