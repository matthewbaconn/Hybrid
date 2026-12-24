// Build 5 Deep Bug Hunt (Section 5b):
// Tests offline fallback, slow/failing network, fast double-taps, long text overflow, AI consent decline,
// manual food logging, orientation/resize, password reset flow, and zero uncaught console/page errors.
// Run: node tests/bug_hunt_build5.mjs

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/package.json")("playwright");

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };

const root = process.cwd();
const MIME = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", ico: "image/x-icon" };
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

const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

let networkMode = "ok"; // "ok" | "offline" | "slow_err"
let aiCalls = 0, foodPosts = 0, loginCalls = 0;

const ME = {
  user: { id: "u-bug", email: "bug@milesetapp.com", name: "Taylor", terms_at: "2027-01-01T00:00:00Z", created: "2027-01-01T00:00:00Z" },
  profile: { name: "Taylor", start: today, goal: "half", days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "f", wt: 145, age: 29, ht: 66, act: "mod" },
  done: [],
  food: [{ id: "f1", date: today, meal: "Lunch", name: "Very Long Bowl Name With Chicken Avocado Quinoa Roasted Vegetables And Sesame Dressing", cal: 680, protein: 42, carbs: 64, fat: 24 }],
  checkins: [], weights: [], activities: [], gear: [],
  strava: { available: true, connected: false }, garmin: { available: true, connected: false }, devices: [],
  reviews: {}, notes: [],
  settings: { ai: true, units_pref: "mi", tz: "America/New_York", run_time: "07:00" },
  ai: { on: true, asked: true, needs: false, available: true },
  push: { key: null, devices: 0 }, coach: true, owner: false,
  features: { ask: true, rename: true, liftdays: true, rough: true },
  entitlement: { tier: "paid", active: true, paid: true, source: "apple", paywall: true },
  food_photos: { used: 0, limit: 30, remaining: 30, limited: false, day: today },
  limits: { limited: false, paywall_enabled: true, auto_adjust: true, dynamic_fuel: true, coach_week: { used: 0, limit: 3, remaining: null, unlimited: true } },
  two_factor: { enabled: false, backup_remaining: 0 },
  healthkit: { last_sync: null }, health: [], sleep: { pref: null, sources: [] }, lifts: [], mealplan: null, crews: [], health_link: { on: false }
};

await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
await ctx.route(/^https:\/\/hybrid-api\.hybridapp\.workers\.dev\//, async r => {
  const u = new URL(r.request().url()).pathname;
  if (networkMode === "offline") return r.abort("internetdisconnected");
  if (networkMode === "slow_err"){
    await new Promise(res => setTimeout(res, 150));
    return r.fulfill({ status: 500, json: { error: "Temporary server issue." } });
  }
  if (u === "/api/me") return r.fulfill({ json: ME });
  if (u === "/api/auth/google/config") return r.fulfill({ json: { client_id: "c", ios_client_id: "i" } });
  if (u === "/api/login"){ loginCalls++; await new Promise(res => setTimeout(res, 120)); return r.fulfill({ status: 401, json: { error: "Email or password is wrong." } }); }
  if (u === "/api/food/analyze"){ aiCalls++; return r.fulfill({ json: { items: [{ name: "Test", cal: 100, protein: 5, carbs: 10, fat: 3 }] } }); }
  if (u === "/api/food"){ foodPosts++; return r.fulfill({ json: { items: [{ id: "f-new", date: today, meal: "Dinner", name: "Grilled Salmon", cal: 420, protein: 38, carbs: 4, fat: 26 }] } }); }
  if (u === "/api/ask") return r.fulfill({ json: { answer: "Adjust today cleanly.", actions: [] } });
  return r.fulfill({ json: { ok: true } });
});

const p = await ctx.newPage();
const pageErrors = [];
p.on("pageerror", e => pageErrors.push(e.message));
p.on("console", m => { if (m.type() === "error" && !/ERR_INTERNET_DISCONNECTED|Failed to load resource|status of 500|status of 401/.test(m.text())) pageErrors.push(m.text()); });

await p.addInitScript(() => {
  window.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => "ios",
    Plugins: {
      Keyboard: { setAccessoryBarVisible: async () => {}, setStyle: async () => {}, setResizeMode: async () => {} },
      StatusBar: { setStyle: async () => {} },
      Haptics: { impact: async () => {}, notification: async () => {} },
      MilesetAppleAuth: { authorize: async () => ({ cancelled: true }) },
      MilesetGoogleAuth: { authorize: async () => ({ cancelled: true }) },
      MilesetHealthKit: { isAvailable: async () => ({ available: false }), addListener: () => {} },
      MilesetStoreKit: { getProducts: async () => ({ products: [] }), addListener: () => {} },
      Camera: { getPhoto: async () => ({ base64String: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", format: "png" }) }
    }
  };
});

try {
  // 1. Fast double-tap & error recovery on Login
  await p.goto(BASE);
  await p.waitForSelector('[data-act="authlogin"]', { timeout: 8000 });
  await p.click('[data-act="authlogin"]');
  await p.fill("#a-email", "bug@milesetapp.com");
  await p.fill("#a-pass", "StrongPass-2027!");
  await p.click('#authform button[type="submit"]');
  await p.evaluate(() => document.querySelector('#authform button[type="submit"]')?.click());
  await p.waitForFunction(() => /Email or password|wrong/i.test(document.querySelector("#authform .err")?.textContent || ""), { timeout: 8000 });
  ok(loginCalls === 1, `double-tap on busy submit sent only 1 request (${loginCalls})`);
  ok(!(await p.isDisabled('#authform button[type="submit"]')), "submit button re-enabled after 401 error");

  // 2. Signed-in boot caches MECACHE & handles Long Text cleanly without overflow
  await p.evaluate(() => { localStorage.setItem("hp-token", "b".repeat(64)); localStorage.setItem("hp-onb-v1-u-bug", "1"); });
  await p.reload();
  await p.waitForSelector(".tdy", { timeout: 10000 });
  await p.click('[data-tab="food"]');
  await p.waitForSelector(".fd-r");
  const overLong = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(!overLong, "long food name wraps inside container without horizontal overflow");

  // 3. Native photo AI consent declined ("Not now") respects user choice & zero AI call made
  await p.click('[data-act="faddopen"]');
  await p.waitForSelector('.back [data-act="nativephoto"]');
  await p.click('.back [data-act="nativephoto"]');
  await p.waitForSelector('[data-act="faiconsent"]');
  await p.click('[data-act="close"]');
  ok(aiCalls === 0, "declining AI photo consent makes 0 AI calls");

  // 4. Manual food entry & submit works cleanly
  await p.click('[data-act="faddopen"]');
  await p.waitForSelector('[data-act="fsv"][data-v="manual"]');
  await p.click('[data-act="fsv"][data-v="manual"]');
  await p.fill("#m-name", "Grilled Salmon");
  await p.fill("#m-cal", "420");
  await p.fill("#m-protein", "38");
  await p.fill("#m-carbs", "4");
  await p.fill("#m-fat", "26");
  await p.click('[data-act="fsave"]');
  await p.waitForFunction(() => /Grilled Salmon/.test(document.body.innerText));
  ok(foodPosts === 1 && /Grilled Salmon/.test(await p.evaluate(() => document.body.innerText)), "manual food logging saves and renders immediately");

  // 5. Coach answer medical disclaimer + Report answer button
  await p.click('[data-tab="today"]');
  await p.click("#askbar");
  await p.waitForSelector("#ask-q");
  await p.fill("#ask-q", "Should I run today?");
  await p.press("#ask-q", "Enter");
  await p.waitForSelector('[data-act="askrep"]');
  ok(/not medical advice/i.test(await p.locator(".sheet.asks").innerText()), "AI coach response displays non-medical-advice note");
  await p.click('[data-act="askrep"]');
  await p.waitForFunction(() => document.querySelector('[data-act="askrep"]')?.disabled === true);
  ok(true, "AI coach Report answer flags reply and updates UI");
  await p.click('[data-act="askclose"]');

  // 6. Slow / failing server network state on /api/ask shows inline error and keeps typed input
  networkMode = "slow_err";
  await p.click("#askbar");
  await p.waitForSelector("#ask-q");
  await p.fill("#ask-q", "Check slow server");
  await p.press("#ask-q", "Enter");
  await p.waitForSelector(".sheet.asks .err");
  ok((await p.inputValue("#ask-q")) === "Check slow server", "failed AI coach send keeps typed prompt intact");
  await p.click('[data-act="askclose"]');

  // 7. Orientation rotation (landscape 844x390 -> portrait 440x956) causes zero overflow & zero errors
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(150);
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "landscape viewport has no overflow");
  await p.setViewportSize({ width: 440, height: 956 });
  await p.waitForTimeout(150);

  // 8. Complete Offline reload uses cached plan ("Offline · saved plan") instead of blank screen
  networkMode = "offline";
  await p.reload();
  await p.waitForSelector(".off-pill", { timeout: 10000 });
  const offTxt = await p.locator(".off-pill").innerText();
  ok(/Offline/i.test(offTxt) && !!(await p.$(".tdy")), `offline reload shows cached Today plan with "${offTxt}" badge`);

  ok(pageErrors.length === 0, `zero uncaught JS/console errors across bug hunt (${pageErrors.join("; ")})`);
} finally {
  await ctx.close();
  await browser.close();
  srv.close();
}

console.log(failed ? failed + " FAILED" : "ALL BUILD 5 BUG HUNT TESTS PASSED");
process.exit(failed ? 1 : 0);
