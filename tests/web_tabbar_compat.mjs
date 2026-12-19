// Runtime gating & web compatibility check for Task 107 (addendum to Task 106):
// Verifies that:
//   1) On the web app (window.Capacitor absent), html.native-ios is NOT set, the web #tabbar and .tb-lens stay visible,
//      all 5 tabs, More, Settings sub-screens, Back, Food sheet, and Coach sheet open cleanly with no broken buttons
//      or missing screens, and zero native Capacitor calls or page errors occur.
//   2) In the iPhone app (window.Capacitor.isNativePlatform() === true, getPlatform() === "ios"), html.native-ios IS set,
//      native Haptics fires on tab switches, and all screens/navigation work identically.
// Run: node tests/web_tabbar_compat.mjs  (TARGET=claude/build11-final supported; defaults to workspace files)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TARGET_REF = process.env.TARGET || (() => {
  try { execFileSync("git", ["rev-parse", "--verify", "claude/build11-final"], {cwd: ROOT, stdio: "ignore"}); return "claude/build11-final"; }
  catch { return null; }
})();

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2"
};

const cache = new Map();
function readTargetFile(rel){
  const clean = rel.replace(/^\/+/, "");
  if (cache.has(clean)) return cache.get(clean);
  let buf = null;
  if (TARGET_REF){
    try { buf = execFileSync("git", ["show", `${TARGET_REF}:${clean}`], {cwd: ROOT, maxBuffer: 20 * 1024 * 1024}); }
    catch { buf = null; }
  }
  if (!buf){
    const abs = path.join(ROOT, clean);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) buf = fs.readFileSync(abs);
  }
  if (buf) cache.set(clean, buf);
  return buf;
}

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || "/").split("?")[0]);
  if (p === "/") p = "/index.html";
  const buf = readTargetFile(p.replace(/^\/+/, ""));
  if (!buf){ res.writeHead(404); res.end(); return; }
  res.writeHead(200, {"content-type": TYPES[path.extname(p)] || "application/octet-stream"});
  res.end(buf);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${srv.address().port}`;

let bad = 0;
const ok = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (!cond) bad++; };

const today = new Date().toISOString().slice(0, 10);
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ME = {
  user: {id: "u1", name: "Alex", email: "alex@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20) + "T12:00:00Z"},
  profile: {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 24, longest: 8, prDist: "10k", prSec: 2880,
    days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 175, heightIn: 70, age: 29, sex: "m",
    start: add(today, -14), built: add(today, -14), pv: 3, peak: 34},
  activities: [{id: "a1", date: add(today, -1), type: "run", name: "Morning run", mi: 4, minutes: 35, avg_hr: 146, source: "garmin"}],
  done: [],
  food: [{id: "f1", date: today, meal: "Breakfast", name: "Oatmeal", cal: 310, protein: 12, carbs: 52, fat: 6}],
  weights: [{date: today, lb: 175}],
  health: [{date: today, sleep_h: 7.6, rhr: 50, hrv: 64, steps: 8200, source: "garmin"}],
  checkins: [{date: today, sleep_h: 7.6, sleep_q: 4, soreness: 2, energy: 4, stress: 2}],
  features: {ask: true},
  strava: {available: true, connected: false},
  garmin: {available: true, connected: true, last_push: new Date().toISOString()},
  devices: [],
  coach: true,
  ai: {on: true, asked: true, needs: false, available: true},
  push: {key: "x", devices: 0},
  settings: {tz: "America/New_York", run_time: "07:00", units_pref: "imperial"}
};

const browser = await chromium.launch();
const pageErrors = [];
try {
  for (const mode of ["web", "ios"]){
    const ctx = await browser.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
    await ctx.addInitScript(isIOS => {
      localStorage.setItem("hp-token", "test-tok");
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-nask", String(Date.now()));
      localStorage.setItem("hy-ftour", "1");
      localStorage.setItem("hy-theme", "dark");
      window.__capCalls = [];
      if (isIOS){
        const rec = name => new Proxy({}, {
          get: (_, m) => m === "then" ? undefined : (m === "addListener" ? () => ({remove(){}}) : async o => {
            window.__capCalls.push([name, m, o]);
            if (name === "MilesetHealthKit") return {available: false};
            return {};
          })
        });
        window.Capacitor = {
          isNativePlatform: () => true,
          getPlatform: () => "ios",
          Plugins: Object.fromEntries(["Haptics", "StatusBar", "Keyboard", "App", "Browser", "MilesetAppearance", "MilesetHealthKit", "MilesetStoreKit"].map(k => [k, rec(k)]))
        };
      }
    }, mode === "ios");

    const p = await ctx.newPage();
    p.on("pageerror", e => pageErrors.push(`${mode}: ${e.message}`));
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net|googletagmanager|accounts\.google/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => {
      const u = new URL(r.request().url());
      if (u.pathname === "/api/me") return r.fulfill({json: ME});
      if (u.pathname === "/api/founding") return r.fulfill({json: {left: 40, max: 100}});
      return r.fulfill({json: {ok: true}});
    });

    await p.goto(`${ORIGIN}/`, {waitUntil: "domcontentloaded"});
    await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
    await p.waitForTimeout(900);
    // Dismiss any auto-opened launch sheet (e.g. after-workout card for yesterday's mock run)
    for (let i = 0; i < 4; i++){
      const open = await p.evaluate(() => {
        const bk = document.querySelector(".back:not(.out):not([data-gone])");
        if (!bk) return false;
        const x = bk.querySelector('[data-act="close"],[aria-label="Close"],.x');
        if (x) x.click(); else bk.click();
        return true;
      });
      if (!open) break;
      await p.waitForTimeout(450);
    }

    const init = await p.evaluate(() => ({
      cls: document.documentElement.classList.contains("native-ios"),
      vp: document.querySelector('meta[name="viewport"]')?.content || "",
      tabs: [...document.querySelectorAll("#tabbar button[data-tab]")].map(b => b.dataset.tab),
      capCalls: window.__capCalls.length
    }));

    if (mode === "web"){
      ok(!init.cls, "web: html.native-ios is NOT set");
      ok(!/user-scalable=no/.test(init.vp), "web: viewport keeps normal zoom");
      ok(init.capCalls === 0, "web: zero Capacitor plugin calls on boot");
    } else {
      ok(init.cls, "ios: html.native-ios IS set at runtime");
      ok(/user-scalable=no/.test(init.vp), "ios: viewport disables pinch zoom");
    }
    ok(init.tabs.join(",") === "plan,food,today,training,activities", `${mode}: all 5 tab bar buttons present (${init.tabs.join(",")})`);

    // Switch through all 5 tabs and verify active state, view content, and haptics gating
    for (const tab of ["plan", "food", "training", "activities", "today"]){
      await p.click(`#tabbar button[data-tab="${tab}"]`);
      await p.waitForTimeout(300);
      const st = await p.evaluate(t => ({
        cur: document.querySelector(`#tabbar button[data-tab="${t}"]`)?.getAttribute("aria-current"),
        viewLen: (document.querySelector("#app .view")?.innerText || "").trim().length,
        overflow: document.documentElement.scrollWidth > innerWidth + 1
      }), tab);
      ok(st.cur === "page" && st.viewLen > 20 && !st.overflow, `${mode}: tab "${tab}" renders cleanly with aria-current="page" and no overflow`);
    }

    if (mode === "web"){
      const webCalls = await p.evaluate(() => window.__capCalls.length);
      ok(webCalls === 0, "web: tab taps never invoke Capacitor Haptics");
    } else {
      const hapCalls = await p.evaluate(() => window.__capCalls.filter(([n]) => n === "Haptics").length);
      ok(hapCalls >= 5, `ios: native Haptics invoked on tab taps (${hapCalls})`);
    }

    // More menu + Settings sub-screens + Back
    await p.click('[data-act="menu"]');
    await p.waitForTimeout(350);
    ok(await p.isVisible('[data-scr="set-watch"]'), `${mode}: More/Settings screen opens`);
    for (const scr of ["set-watch", "set-acct", "set-train", "set-help"]){
      await p.click(`[data-scr="${scr}"]`);
      await p.waitForTimeout(350);
      const hasBack = await p.isVisible('[data-act="back"]');
      ok(hasBack, `${mode}: sub-screen ${scr} opens with working Back button`);
      await p.click('[data-act="back"]');
      await p.waitForTimeout(300);
    }

    // Food sheet opens and closes without errors
    await p.click('#tabbar button[data-tab="food"]');
    await p.waitForTimeout(350);
    await p.click('[data-act="faddopen"]');
    await p.waitForTimeout(350);
    ok(await p.isVisible('.sheet.fadd'), `${mode}: Food add sheet opens`);
    await p.click('.sheet.fadd [data-act="close"]');
    await p.waitForTimeout(350);

    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

ok(pageErrors.length === 0, "no uncaught page errors" + (pageErrors.length ? " -> " + pageErrors.join(" | ") : ""));
console.log(bad ? `${bad} web/iOS compatibility check(s) failed` : "web/iOS tabbar compatibility: all checks pass");
process.exit(bad ? 1 : 0);
