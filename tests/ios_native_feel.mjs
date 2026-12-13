// iPhone app native-feel checks (Dec 11, build 5.1 polish): the app must behave like a native app, not a web page.
// Runs index.html with a mocked Capacitor iOS bridge at iPhone SE (375x667) and Pro Max (440x956), in Dark and Light, and checks
// every main screen for: no sideways overflow, no pinch zoom, no text selection or long-press callout outside typing fields,
// status bar and keyboard matching the Appearance, the native Appearance plugin told about it, and no "coming soon" items.
// Run: node tests/ios_native_feel.mjs   (screenshots go to /tmp/native-feel when SHOTS=1)

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/package.json")("playwright");

const root = process.cwd();
// The iOS viewport is part of the prepared document, before the first WebKit layout.
execFileSync(process.execPath, ["tools/ios-prepare.mjs"], {cwd: root});
const shots = process.env.SHOTS ? "/tmp/native-feel" : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let failed = 0;
function ok(cond, msg){ console.log((cond ? "ok   " : "::error::") + msg); if (!cond) failed++; }

const MIME = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", ico: "image/x-icon", woff2: "font/woff2" };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname).replace(/^\//, "") || "index.html";
  const full = path.join(root, p);
  if (full.includes("..") || !fs.existsSync(full) || fs.statSync(full).isDirectory()){ res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[full.split(".").pop()] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + srv.address().port + "/";
const today = new Date().toISOString().slice(0, 10);

function makeMe(){
  return {
    user: { id: "u7", email: "casey@milesetapp.com", name: "Casey", terms_at: "2027-01-02T00:00:00Z", created: "2027-01-02T00:00:00Z" },
    profile: { name: "Casey", start: today, raceDate: "2027-04-20", goal: "marathon", days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "m", wt: 170, goalWt: 170, age: 30, ht: 70, act: "mod", runDays: [1, 3, 5, 6], liftDays: [2, 4] },
    done: [], food: [{ id: "f1", date: today, meal: "Breakfast", name: "Eggs & Oatmeal", cal: 540, protein: 34, carbs: 58, fat: 16 }],
    checkins: [{ date: today, sleep_h: 7.5, sleep_q: 4, energy: 4, soreness: 2, stress: 2 }], weights: [{ date: today, lb: 170 }],
    activities: [], gear: [], strava: { available: true, connected: false }, strava_full: true, strava_wait: null,
    garmin: { available: false, connected: false },
    devices: [{ id: "oura", available: true, connected: false }, { id: "whoop", available: true, connected: false }, { id: "polar", available: false }, { id: "suunto", available: false }, { id: "wahoo", available: false }],
    reviews: {}, notes: [], settings: { ai: true, units_pref: "imperial", tz: "America/New_York", run_time: "07:00" },
    ai: { on: true, asked: true, needs: false, available: true }, push: { key: null, devices: 0 }, coach: true, owner: false,
    features: { ask: true, rename: true, liftdays: true, rough: true, refreward: false, source: false, ready2: true }, founding: null,
    entitlement: { tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, paywall: true },
    food_photos: { used: 0, limit: 1, remaining: 1, unlimited: false, limited: true, day: today },
    limits: { limited: true, paywall_enabled: true, auto_adjust: false, dynamic_fuel: false, watch_workouts: false, meal_prep: false, race_search: false, coach_week: { used: 0, limit: 3, remaining: 3, unlimited: false } },
    two_factor: { enabled: false, backup_remaining: 0 }, healthkit: { last_sync: null }, health: [], sleep: { pref: null, sources: [] }, lifts: [], mealplan: null, crews: [], health_link: { on: false }
  };
}

async function look(p, label){
  await p.waitForTimeout(450);
  const r = await p.evaluate(() => {
    const vis = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight; };
    const sel = el => getComputedStyle(el).webkitUserSelect || getComputedStyle(el).userSelect;
    const text = [...document.querySelectorAll("p, span, h1, h2, h3, b, small, li, div")].filter(el => vis(el) && el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && !el.closest("input, textarea, [contenteditable], .tfa-codes, .ask-m.a"));
    const selectable = text.filter(el => sel(el) !== "none").map(el => el.tagName + "." + el.className + ": " + el.textContent.trim().slice(0, 30));
    const fields = [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea")].filter(vis).filter(el => sel(el) === "none").map(el => el.name || el.id || el.type);
    const small = [...document.querySelectorAll("button, [role=button], a[href], [data-act]")].filter(vis).filter(el => !el.disabled && getComputedStyle(el).pointerEvents !== "none").map(el => ({ el, b: el.getBoundingClientRect() }))
      .filter(({ b }) => b.height < 30 && b.width < 30).map(({ el, b }) => (el.getAttribute("aria-label") || el.textContent.trim() || el.dataset.act || el.className).slice(0, 30) + " " + Math.round(b.width) + "x" + Math.round(b.height));
    const over = document.documentElement.scrollWidth > innerWidth + 1;
    const soon = /coming soon/i.test(document.body.innerText);
    return { selectable, fields, small, over, sw: document.documentElement.scrollWidth, soon };
  });
  ok(!r.over, `${label}: no sideways overflow (${r.sw}/${p.viewportSize().width})`);
  ok(r.selectable.length === 0, `${label}: page text isn't selectable like a web page` + (r.selectable.length ? " -> " + r.selectable.slice(0, 4).join(" | ") : ""));
  ok(r.fields.length === 0, `${label}: typing fields still take text selection` + (r.fields.length ? " -> " + r.fields.join(", ") : ""));
  ok(!r.soon, `${label}: no "coming soon" items in the app`);
  if (r.small.length) console.log(`note ${label}: small tap targets (under 30x30): ${r.small.slice(0, 6).join(" | ")}`);
  if (shots) await p.screenshot({ path: path.join(shots, label.replace(/[^a-z0-9]+/gi, "-") + ".png") });
}

const SIZES = [{ name: "se", vp: { width: 375, height: 667 } }, { name: "promax", vp: { width: 440, height: 956 } }];
const browser = await chromium.launch();
const pageErrors = [];
try {
  for (const theme of ["dark", "light"]){
    for (const sz of SIZES){
      const ctx = await browser.newContext({ viewport: sz.vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
      await ctx.route(/^https:\/\/hybrid-api\.hybridapp\.workers\.dev\//, async r => {
        const u = new URL(r.request().url()).pathname;
        if (u === "/api/me") return r.fulfill({ json: makeMe() });
        if (u === "/api/auth/google/config") return r.fulfill({ json: { client_id: "mock-web.apps.googleusercontent.com", ios_client_id: "mock-ios.apps.googleusercontent.com" } });
        if (u === "/api/founding") return r.fulfill({ json: { left: 42, max: 100 } });
        return r.fulfill({ json: { ok: true } });
      });
      const p = await ctx.newPage();
      p.on("pageerror", e => pageErrors.push(`${theme} ${sz.name}: ${e.message}`));
      await p.addInitScript(th => {
        if (th === "light") localStorage.setItem("hy-theme", "light");
        window.__calls = [];
        const rec = name => new Proxy({}, { get: (_, m) => m === "then" ? undefined : (m === "addListener" ? () => ({ remove(){} }) : async o => { window.__calls.push([name, m, o]); return name === "MilesetStoreKit" ? { products: window.__skProducts || [] } : name === "MilesetHealthKit" ? { available: true } : { cancelled: true }; }) });
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios",
          Plugins: Object.fromEntries(["Keyboard", "StatusBar", "Haptics", "App", "Browser", "MilesetAppearance", "MilesetAppleAuth", "MilesetGoogleAuth", "MilesetStoreKit", "MilesetHealthKit"].map(n => [n, rec(n)])) };
      }, theme);
      const tag = `${theme} ${sz.name}`;

      await p.goto(BASE + "www/index.html");
      await p.waitForSelector('[data-act="authlogin"]', { timeout: 10000 });
      const base = await p.evaluate(() => ({
        cls: document.documentElement.classList.contains("native-ios"),
        vp: document.querySelector('meta[name="viewport"]').content,
        calls: window.__calls
      }));
      ok(base.cls, `${tag}: page marked as the iPhone app`);
      ok(/user-scalable=no/.test(base.vp) && /maximum-scale=1/.test(base.vp) && /viewport-fit=cover/.test(base.vp), `${tag}: pinch and double-tap zoom are off (${base.vp})`);
      const want = theme === "light" ? "LIGHT" : "DARK";
      ok(base.calls.some(([n, m, o]) => n === "StatusBar" && m === "setStyle" && o.style === want) && !base.calls.some(([n, m, o]) => n === "StatusBar" && m === "setStyle" && o.style !== want),
        `${tag}: status bar text matches the Appearance (${want})`);
      ok(base.calls.some(([n, m, o]) => n === "Keyboard" && m === "setStyle" && o.style === want), `${tag}: keyboard matches the Appearance (${want})`);
      ok(base.calls.some(([n, m, o]) => n === "MilesetAppearance" && m === "set" && o.style === theme), `${tag}: native pickers and alerts told the Appearance (${theme})`);
      await look(p, `${tag} welcome`);
      await p.click('[data-act="authlogin"]'); await p.waitForTimeout(300);
      await look(p, `${tag} sign in`);

      await p.evaluate(() => { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hp-onb-v1-u7", "1"); });
      await p.reload();
      await p.waitForSelector(".tdy", { timeout: 12000 });
      await p.waitForTimeout(1700);
      await look(p, `${tag} today`);
      for (const t of ["plan", "food", "training", "activities"]){
        const b = await p.$(`.tabbar [data-tab="${t}"]`) || await p.$(`[data-tab="${t}"]`);
        if (!b){ console.log(`note ${tag}: no ${t} tab`); continue; }
        await b.click(); await p.waitForTimeout(500);
        await look(p, `${tag} ${t}`);
      }
      // Settings and its main pages, reached the way a member does (the menu button, then each row)
      await p.click('[data-act="menu"]'); await p.waitForTimeout(500);
      await look(p, `${tag} settings`);
      for (const path of [["set-watch"], ["set-acct"], ["set-acct", "set-account"], ["set-train"], ["set-help"]]){
        for (const s of path){ await p.click(`[data-scr="${s}"]`); await p.waitForTimeout(450); }
        await look(p, `${tag} ${path.join(" > ")}`);
        for (let i = 0; i < path.length; i++){ await p.click('[data-act="back"]'); await p.waitForTimeout(400); }
      }
      // links: the privacy policy opens in an in-app Safari sheet, the app itself stays put
      await p.click('[data-scr="set-help"]'); await p.waitForTimeout(400);
      await p.evaluate(() => { window.__calls = []; });
      const before = p.url();
      await p.click('a.srow[href="privacy.html"]'); await p.waitForTimeout(300);
      const lc = await p.evaluate(() => window.__calls.filter(([n]) => n === "Browser"));
      ok(p.url() === before && lc.length === 1 && lc[0][2].url === "https://milesetapp.com/privacy", `${tag}: Privacy policy opens in an in-app browser sheet (${lc[0] && lc[0][2].url})`);
      const ul = await p.evaluate(() => getComputedStyle(document.querySelector('a.srow[href="privacy.html"]')).textDecorationLine);
      ok(ul === "none", `${tag}: the Privacy policy row isn't underlined like a web link (${ul})`);
      await p.click('[data-act="back"]'); await p.waitForTimeout(400);
      // paywall: a member who already used the free trial isn't offered it again (Apple 3.1.2)
      if (sz.name === "se"){
        await p.evaluate(() => { window.__skProducts = [
          { id: "mileset_yearly", displayPrice: "$79.99", price: 79.99, introTrialDays: 7, introEligible: false },
          { id: "mileset_monthly", displayPrice: "$12.99", price: 12.99, introTrialDays: 7, introEligible: false }]; });
        await p.click('[data-act="openpaywall"]'); await p.waitForSelector(".sheet.paywall [data-act=skbuy]"); await p.waitForTimeout(400);
        const pw = await p.innerText(".sheet.paywall");
        ok(!/free trial/i.test(pw) && /Subscribe/.test(pw) && /Restore purchases/.test(pw), `${tag}: paywall offers no free trial to someone who already had one, keeps Restore`);
        await p.click('.sheet.paywall [data-act="close"]'); await p.waitForTimeout(300);
      }
      // theme switch inside the app: status bar and native parts follow it
      if (sz.name === "se"){
        const other = theme === "light" ? "dark" : "light", want2 = other === "light" ? "LIGHT" : "DARK";
        await p.evaluate(() => { window.__calls = []; });
        await p.click(`[data-act="theme"][data-v="${other}"]`); await p.waitForTimeout(300);
        const c = await p.evaluate(() => window.__calls);
        ok(c.some(([n, m, o]) => n === "StatusBar" && o && o.style === want2) && c.some(([n, m, o]) => n === "MilesetAppearance" && o && o.style === other),
          `${tag}: switching to ${other} in Settings updates the status bar and native parts`);
      }
      await ctx.close();
    }
  }
  // Web (not the app): none of this applies, page zoom stays as it was
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net|hybrid-api/, r => r.abort());
    const p = await ctx.newPage(); await p.goto(BASE); await p.waitForTimeout(800);
    const w = await p.evaluate(() => ({ cls: document.documentElement.classList.contains("native-ios"), vp: document.querySelector('meta[name="viewport"]').content }));
    ok(!w.cls && !/user-scalable/.test(w.vp), "web: the website keeps normal zoom and text selection");
    await ctx.close();
  }
} finally {
  await browser.close(); srv.close();
}
ok(pageErrors.length === 0, "no page errors" + (pageErrors.length ? " -> " + pageErrors.slice(0, 3).join(" | ") : ""));
if (failed){ console.log(`native feel: ${failed} failed`); process.exit(1); }
console.log("native feel: all checks pass");
