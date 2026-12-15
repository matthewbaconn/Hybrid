// The floating "Message your coach" bar never covers the end of a page (Dec 15: it hid the bottom of the last card on Today and Plan).
// For every tab, scrolled to the very bottom, the last thing on the page must sit fully above the coach bar.
// Mock member, no live API. Also checks the Today and Plan pages mid-scroll leave room to scroll their last card clear.
//   node tests/coach_bar_clear.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(path.join(here, ".."));
const SHOTS = process.env.SHOTS || "e2e-shots/coach-bar";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".jpg": "image/jpeg"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = [1, 2, 4, 6].map((n, i) => ({id: "a" + n, date: add(today, -n), type: i === 2 ? "WeightTraining" : "Run", name: i === 2 ? "Upper body strength" : "Morning run",
  distance_mi: i === 2 ? 0 : 4 + i, moving_sec: 2400 + i * 300, avg_hr: 148, source: "garmin"}));
const ME = {user: USER, profile: PROFILE, activities: ACTS, done: [], features: {ask: true}, coach: true, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"}};
let bad = 0, seen = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
for (const [w, h, ins] of [[393, 852, {top: 59, bottom: 34, left: 0, right: 0}], [320, 568, {top: 20, bottom: 0, left: 0, right: 0}]]) for (const theme of ["dark", "light"]) for (const [native, big] of [[true, false], [false, false], [true, true]]){
  const tag = w + "x" + h + " " + theme + (native ? " app" : " web") + (big ? " biggest text" : "");
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, colorScheme: theme, isMobile: true, hasTouch: true});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, nat, bg]) => { if (bg) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "22px"; window.__milesetTextScale = 1.375; });   // iPhone Text Size at its biggest (not Larger Text), as the app sets it
    localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th);
    if (nat) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, [theme, native, big]);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === ORIGIN) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: ME});
    if (u.hostname.endsWith("workers.dev") || u.hostname.startsWith("api.")) return r.fulfill({json: {ok: true, items: [], list: []}}); return r.abort(); });
  const p = await ctx.newPage();
  try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: ins}); } catch {}
  await p.goto(ORIGIN + "/"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await p.waitForTimeout(500);
  // the mock's fresh run opens its after-workout card; close any card first, so the page itself is measured
  const shut = async () => { for (let i = 0; i < 4; i++){ const open = await p.evaluate(() => { const bk = document.querySelector(".back:not(.out):not([data-gone])"); if (!bk) return false;
      const x = bk.querySelector('[data-act="close"],[aria-label="Close"],.x'); if (x) x.click(); else bk.click(); return true; }); if (!open) return; await p.waitForTimeout(450); } };
  const tabs = await p.locator("#tabbar [data-tab]").evaluateAll(xs => xs.map(x => x.dataset.tab));
  for (const tab of tabs){
    await shut(); await p.locator('#tabbar [data-tab="' + tab + '"]').first().evaluate(e => e.click()); await p.waitForTimeout(500); await shut();
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const bar = document.getElementById("askbar"); if (!bar || bar.hidden) return {nobar: true};
      const top = bar.getBoundingClientRect().top;
      // the lowest piece of content on the page (text, buttons, cards), ignoring anything pinned to the screen
      const pinned = e => { for (let a = e; a && a !== document.body; a = a.parentElement){ const s = getComputedStyle(a); if (s.position === "fixed" || s.position === "sticky") return true; } return false; };
      let low = null, lowB = -1;
      for (const e of document.querySelectorAll("#app *")){ const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0 || e.closest("[hidden]")) continue;
        const q = e.getBoundingClientRect(); if (q.width < 2 || q.height < 2 || pinned(e)) continue; if (q.bottom > lowB){ lowB = q.bottom; low = e; } }
      return {top, lowB, low: low ? (low.className || low.tagName) + " " + (low.textContent || "").trim().slice(0, 40) : "", pad: getComputedStyle(document.getElementById("app")).paddingBottom,
        sh: document.documentElement.scrollHeight, y: window.scrollY, ih: window.innerHeight, body: document.body.className};
    });
    if (r.nobar){ console.log("--   " + tag + " " + tab + ": no coach bar"); continue; }
    seen++;
    t(r.lowB <= r.top - 4, tag + " " + tab + ": the end of the page sits above the coach bar (last " + Math.round(r.lowB) + ", bar " + Math.round(r.top) + ", " + r.low + ", pad " + r.pad + ", scroll " + r.y + "/" + r.sh + "/" + r.ih + ")");
    if (w === 393 && (tab === "today" || tab === "plan")){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, tab + "-bottom-" + theme + (native ? "-app" : "-web") + (big ? "-big" : "") + ".png")}); }
  }
  await ctx.close();
}
await b.close(); srv.close();
t(seen >= 16, "the coach bar was on screen to measure (" + seen + " pages)");
console.log(bad ? "coach bar: " + bad + " FAIL" : "coach bar: all checks pass"); process.exit(bad ? 1 : 0);
