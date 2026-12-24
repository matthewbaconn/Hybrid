// Weekly hours / miles chart (Dec 7 redesign): mocks the API in the browser (test data only, no network). Checks, in dark and
// light: a 52-week everyday plan shows a focus chart of 12 weeks around this week ("Now" under it, its value in a pill)
// plus an overview of all 52 with the shown weeks bracketed; a 14-week half plan shows every week and no overview; no two
// labels in the chart overlap; no page errors. SHOTS=<dir> saves the card.
//   node tests/weekly_chart.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8096), SHOTS = process.env.SHOTS || "";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return d.toISOString().slice(0, 10); })();   // last week's Monday: this week is week 2
const P = {
  hours: {goal: "everyday", days: [0, 1, 2, 3, 4, 5], longDay: 6, hours: 6, age: 21, sex: "m", heightIn: 70, weight: 180, start: mon, built: mon, bodyGoal: "gain", fitLevel: "some", cardio: "run", liftDays: 3},
  miles: {goal: "half", raceDate: day(84), days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, weekly: 20, longest: 8, age: 30, sex: "m", heightIn: 70, weight: 176, start: mon}};
const acts = [{id: "a1", date: day(-8), type: "run", mi: 4.1, minutes: 38, source: "garmin", name: "Easy run"}];
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();
for (const kind of ["hours", "miles"]) for (const theme of ["dark", "light"]){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, r => { const u = new URL(r.request().url()); if (!u.pathname.startsWith("/api/")) return r.fallback();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Chart Test", email: "c@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: P[kind], settings: {tz: "America/New_York"}, activities: acts, features: {}, strava: {available: false, connected: false}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", th); }, theme);
  const L = kind + " " + theme + ": ";
  try {
    await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(600);
    await p.evaluate(() => { const g = document.createElement("button"); g.dataset.act = "go"; g.dataset.scr = "t-miles"; document.querySelector(".view").appendChild(g); g.click(); });   // the screen's own button is on Progress
    await p.waitForSelector(".wmiles .wm-c"); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const c = document.querySelector(".wmiles"), svg = c.querySelector(".wm-c");
      const box = e => e.getBoundingClientRect(), texts = [...svg.querySelectorAll("text")].filter(e => e.textContent.trim()).map(e => [e.textContent, box(e)]);
      const hit = []; for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++){ const [a, A] = texts[i], [bb, B] = texts[j];
        if (A.left < B.right - .5 && B.left < A.right - .5 && A.top < B.bottom - .5 && B.top < A.bottom - .5) hit.push(a + " / " + bb); }
      return {bars: svg.querySelectorAll('rect[fill-opacity]:not([height="3"])').length, now: [...svg.querySelectorAll("text.cur")].map(e => e.textContent), pill: (svg.querySelector("text.pv") || {}).textContent || "",
        ov: c.querySelector(".wm-ov") ? c.querySelectorAll(".wm-ov rect[fill-opacity]").length : 0, ovText: (c.querySelector(".wm-ov") || {}).textContent || "", hit,
        head: (c.querySelector(".wm-now") || {}).textContent || "", wide: c.scrollWidth > c.clientWidth + 1, theme: document.documentElement.getAttribute("data-theme")}; });
    t(r.theme === theme, L + "theme is " + theme);
    if (kind === "hours"){
      t(r.bars === 12 && r.ov === 52 && /Weeks 1–12 shown above/.test(r.ovText), L + "12 weeks in focus, all 52 in the overview (" + r.bars + ", " + r.ov + ")");
      t(/week 2 of 52/.test(r.head) && /h this week/.test(r.head), L + "header: this week's hours and week 2 of 52");
    } else {
      t(r.bars >= 12 && r.bars <= 16 && r.ov === 0, L + "every week shown, no overview (" + r.bars + " weeks)");
      t(/mi this week/.test(r.head), L + "header in miles");
    }
    t(r.now.join() === "Now" && /^\d/.test(r.pill), L + "'Now' under this week and its value in a pill (" + r.pill + ")");
    t(!r.hit.length, L + "no labels overlap" + (r.hit.length ? ": " + r.hit.slice(0, 3).join(", ") : ""));
    t(!r.wide, L + "no sideways scroll");
    if (SHOTS) await (await p.$(".wmiles")).screenshot({path: SHOTS + "/" + kind + "-" + theme + ".png"});
  } catch(e){ t(false, L + "crashed: " + (e && e.message || e)); }
  t(!errs.length, L + "no page errors" + (errs.length ? ": " + errs[0] : ""));
  await ctx.close();
}
await b.close(); srv.close();
console.log(bad ? bad + " weekly chart check(s) failed" : "weekly chart: all checks pass");
process.exit(bad ? 1 : 0);
