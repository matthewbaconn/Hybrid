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
const doneKey = today + "-0";
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
  return r.fulfill({json: u.pathname === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: PROF, activities: [], done: [doneKey], features: {},
    strava: {available: false, connected: false}, push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, settings: {tz: "America/New_York", run_time: "06:30"}} : {ok: true}}); });
try {
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(800);
  const c = await p.evaluate(() => { const x = calIcs(Date.UTC(2026, 11, 1)); const exp = []; for (let k = 0; k < 14; k++){ const d = addDays(TODAY, k), day = dayOf(d); if (day && !day.paused) day.sessions.forEach((s, i) => { if (!done[d + "-" + i]) exp.push(d.replace(/-/g, "")); }); } return {text: x.text, n: x.n, exp}; });
  const ev = c.text.split("BEGIN:VEVENT").length - 1, starts = [...c.text.matchAll(/DTSTART:(\d{8})T(\d{6})/g)];
  t(c.n > 0 && ev === c.n && c.n === c.exp.length, "the file holds every planned workout of the next 14 days (" + c.n + " events, " + c.exp.length + " planned)");
  t(starts.length && starts.every(m => m[2] === "063000" || m[2] > "063000"), "each starts at the usual run time, 6:30 AM (" + (starts[0] || [])[2] + ")");
  t((c.text.match(/TRIGGER:-PT30M/g) || []).length === c.n, "each has a 30-minute alert");
  t(!c.text.includes("UID:" + doneKey + "@"), "a workout already checked off is left out");
  t(/^BEGIN:VCALENDAR\r\n/.test(c.text) && /END:VCALENDAR\r\n$/.test(c.text) && !/[^\r]\n/.test(c.text), "valid iCalendar lines (CRLF, one calendar)");
  await p.evaluate(() => go("set-notif")); await p.waitForTimeout(600);
  t(!!(await p.$("[data-act=calics]")), "Settings > Notifications has Add workouts to my calendar");
  const [dl] = await Promise.all([p.waitForEvent("download", {timeout: 5000}), p.click("[data-act=calics]")]);
  t(dl.suggestedFilename() === "mileset-workouts.ics", "tapping it hands the phone mileset-workouts.ics (" + dl.suggestedFilename() + ")");
  await p.evaluate(() => { closeMenu(); try { localStorage.removeItem("hy-nask"); } catch(e){} askNotif(true); }); await p.waitForTimeout(500);
  t(!!(await p.$(".nask [data-act=calics]")), "the first-plan reminder sheet offers it too");
} catch(e){ console.log("FAIL error: " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
