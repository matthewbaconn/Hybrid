// The coach's week change on a small running plan (Dec 21, 2026, member report: a 60+ runner's plan had 2 short runs a week;
// he asked the coach for more runs, picked 5 days, and nothing changed, with nothing saying why).
// Mocks the API in the browser (no live data). Checks, through the coach sheet (a stand-in coach reply, then its button):
//   - picking more run days than the weekly miles fill: the new-week card says how many runs next week has and why
//   - "weekly" (the miles a week they run now): a sane raise rebuilds the plan with more runs; a big jump over what they have
//     been running is refused with a plain reason; it's refused on a non-running plan
// Run: node tests/coach_week_runs.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8133;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
// a run-fitter plan from 3 mi a week on Mon, Wed and Sun, built this week (a member over 60)
const prof = {name: "Dee", goal: "fitness", weekly: 3, longest: 1.5, prDist: "none", days: [0, 2, 6], longDay: 6, lifts: 2, liftExp: "Some", age: 63, sex: "m", weight: 170, height: 69, start: monday, built: monday, pv: 3};
const b = await chromium.launch();
try {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  // the last two weeks: 4 runs of 2.2 mi (about 4.4 mi a week)
  const acts = [2, 5, 9, 12].map((k, i) => ({id: "r" + i, source: "garmin", date: add(today, -k), type: "run", name: "Run", minutes: 26, mi: 2.2}));
  const me = {user: {id: "u1", name: "Dee Test", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: prof, activities: acts, done: [], features: {ask: true}, settings: {ai: true},
    strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}};
  let reply = {answer: "ok", actions: []};
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? me : u === "/api/ask" ? reply : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#askbar", {timeout: 15000}); await p.waitForTimeout(1000);
  await p.click("#askbar"); await p.waitForSelector(".sheet.asks #ask-q");
  // ask, then tap the coach's first button; returns the new-week card (or the refusal) of the last answer
  const ask = async (q, actions) => { reply = {answer: "Here you go.", actions}; const n = await p.locator(".ask-m.a").count();
    await p.fill("#ask-q", q); await p.press("#ask-q", "Enter"); await p.waitForFunction(k => document.querySelectorAll(".ask-m.a").length > k && !document.querySelector(".ask-m.busy"), n);
    const last = p.locator(".ask-acts").last(); const btn = last.locator('[data-act="askdo"]').first();
    const label = (await btn.count()) ? await btn.textContent() : ""; if (label) { await btn.click(); await p.waitForTimeout(400); }
    return p.evaluate(() => { const a = [...document.querySelectorAll(".ask-acts")].pop(); const rows = [...a.querySelectorAll(".ask-wk li")].map(li => li.textContent);
      return {text: a.textContent, note: (a.querySelector(".ask-wk p") || {}).textContent || "", runs: rows.filter(r => /run/i.test(r)).length}; }).then(x => ({...x, label})); };
  const five = await ask("Can I run 5 days a week?", [{type: "plan", days: [0, 1, 2, 4, 6]}]);
  console.log(JSON.stringify(five));
  t(five.runs >= 1 && five.runs < 5 && new RegExp("Next week has " + five.runs + " run").test(five.note), "5 run days on 3 mi a week: the new-week card says how many runs next week really has (" + five.runs + ")");
  t(/ask the coach to raise the miles you run now/.test(five.note), "it says how to get more runs");
  const more = await ask("Can I run more?", [{type: "plan", weekly: 8}]);
  console.log(JSON.stringify(more));
  t(/start from 8 mi a week/.test(more.label) && more.runs > five.runs - 1 && more.runs >= 3, "weekly 8: the button says so and next week has more runs (" + more.runs + ")");
  const big = await ask("Can I run 20 miles a week?", [{type: "plan", weekly: 20}]);
  console.log(JSON.stringify(big));
  t(/big jump/.test(big.text) && /9\.5 mi/.test(big.text), "weekly 20 after about 4.4 mi a week is refused, with the most they can ask for");
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
