// App Review Readiness Checks (Build 4 Section 6):
// - Verifies Info.plist, PrivacyInfo.xcprivacy, TARGETED_DEVICE_FAMILY = 1
// - Verifies zero Stripe / web pricing / beta / placeholder leaks in iOS WebView on iPhone SE (375x667) & iPhone 16 Pro Max (440x956)
// - Verifies StoreKit 2 paywall compliance (price, duration, 7-day trial, auto-renew terms, EULA, Privacy, Restore)
// - Captures subscription review screenshots to ios/store/subscription-review/mileset-monthly.png & mileset-yearly.png
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = path.join(root, "ios", "store", "subscription-review");
fs.mkdirSync(outDir, { recursive: true });

// 1. Static Xcode / plist / privacy checks
const plist = fs.readFileSync(path.join(root, "ios", "App", "App", "Info.plist"), "utf8");
assert.ok(/<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/.test(plist), "ITSAppUsesNonExemptEncryption=NO present");
for (const k of ["NSHealthShareUsageDescription", "NSHealthUpdateUsageDescription", "NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSPhotoLibraryAddUsageDescription"]){
  assert.ok(plist.includes(`<key>${k}</key>`), `${k} present in Info.plist`);
}
for (const k of ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription"]) assert.ok(/profile photo/.test(plist.split(`<key>${k}</key>`)[1].split("</string>")[0]), `${k} names every use, profile photos too`);
const pbx = fs.readFileSync(path.join(root, "ios", "App", "App.xcodeproj", "project.pbxproj"), "utf8");
assert.ok(/TARGETED_DEVICE_FAMILY\s*=\s*"?1"?\s*;/.test(pbx), "iPhone-only TARGETED_DEVICE_FAMILY = 1");
const priv = fs.readFileSync(path.join(root, "ios", "App", "App", "PrivacyInfo.xcprivacy"), "utf8");
assert.ok(/<key>NSPrivacyTracking<\/key>\s*<false\/>/.test(priv), "NSPrivacyTracking=false in PrivacyInfo.xcprivacy");
for (const t of ["Health", "Fitness", "EmailAddress", "Name", "Contacts", "OtherUserContent", "PhotosorVideos", "ProductInteraction", "PurchaseHistory"]){
  assert.ok(priv.includes(`<string>NSPrivacyCollectedDataType${t}</string>`), `PrivacyInfo declares ${t}`);
}
assert.ok(fs.existsSync(path.join(root, "docs", "review-notes.md")) && !/password\s*[:=]\s*["'][^<]{6,}/i.test(fs.readFileSync(path.join(root, "docs", "review-notes.md"), "utf8")), "review-notes uses placeholder only");
assert.ok(fs.existsSync(path.join(root, "docs", "app-privacy-answers.md")));

// 2. Local static server + Playwright iOS runtime checks + Subscription review screenshots
const MIME = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css", svg: "image/svg+xml", png: "image/png", ico: "image/x-icon" };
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

const browser = await chromium.launch();
try {
  for (const [label, vp, capture] of [
    ["iPhone SE", { width: 375, height: 667, deviceScaleFactor: 2 }, false],
    ["iPhone 16 Pro Max", { width: 440, height: 956, deviceScaleFactor: 3 }, true],
  ]){
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, isMobile: true, hasTouch: true });
    await ctx.route(/^https:\/\/hybrid-api\.hybridapp\.workers\.dev\//, async route => {
      const p = new URL(route.request().url()).pathname;
      const j = (obj) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(obj) });
      if (p === "/api/me") return j({
        user: { id: "rev001", email: "reviewer@milesetapp.com", name: "Alex", terms_at: "2027-01-02T00:00:00Z", created: "2027-01-02T00:00:00Z" },
        profile: { name: "Alex", start: today, raceDate: "2027-04-20", goal: "half", days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "m", wt: 170, goalWt: 170, age: 30, ht: 70, act: "mod", runDays: [1, 3, 5, 6], liftDays: [2, 4] },
        done: [], food: [{ id: "f1", date: today, meal: "Breakfast", name: "Eggs & Oats", cal: 520, protein: 34, carbs: 54, fat: 16 }],
        checkins: [{ date: today, sleep_h: 8, energy: 4 }], weights: [], activities: [], gear: [],
        strava: { available: true, connected: false }, garmin: { available: true, connected: false }, devices: [], reviews: {}, notes: [],
        settings: { ai: true, units_pref: "mi", tz: "America/New_York" }, ai: { on: true, asked: true, needs: false, available: true },
        push: { key: null, devices: 0 }, coach: true, owner: false, features: { ask: true, rename: true, liftdays: true, rough: true, refreward: false, source: false, ready2: true },
        founding: null,
        entitlement: { tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, founding_no: null, referral_code: null, referral_free_until: null, paywall: true },
        food_photos: { used: 0, limit: 1, remaining: 1, unlimited: false, limited: true, day: today },
        limits: { limited: true, paywall_enabled: true, auto_adjust: false, dynamic_fuel: true, fuel_extras: false, watch_workouts: false, meal_prep: false, race_search: false, max_devices: 1, primary_device: null, paused_devices: [], history_days: 30, coach_week: { used: 0, limit: 3, remaining: 3, unlimited: false } },
        healthkit: { last_sync: null, paused: false }, health: [], sleep: { pref: null, sources: [] }, lifts: [], mealplan: null, crews: [], health_link: { on: false },
      });
      return j({ ok: true });
    });

    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", e => errs.push(String(e)));
    await page.addInitScript(() => {
      localStorage.setItem("hp-token", "r".repeat(64));
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          MilesetAppleAuth: { authorize: async () => ({ cancelled: true }) },
          MilesetHealthKit: { isAvailable: async () => ({ available: true }) },
          MilesetStoreKit: {
            getProducts: async () => ({ products: [
              { id: "mileset_monthly", displayPrice: "$12.99", price: 12.99, introTrialDays: 7, introEligible: true },
              { id: "mileset_yearly", displayPrice: "$79.99", price: 79.99, introTrialDays: 7, introEligible: true },
            ] })
          }
        }
      };
    });

    await page.goto(BASE);
    await page.waitForSelector('[data-act="profile"]', { timeout: 8000 });
    const homeTxt = await page.innerText("body");
    assert.ok(!/\b(lorem ipsum|TBD|beta)\b/i.test(homeTxt), `${label}: no placeholder/beta wording on Home`);
    assert.ok(!/stripe|subscribe on our website/i.test(homeTxt), `${label}: no Stripe wording on Home`);
    const overHome = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(overHome, false, `${label}: zero horizontal overflow on Home`);

    // Check Account settings -> zero Stripe / web pricing links, open StoreKit paywall
    await page.click('[data-act="profile"]'); await page.click('.pfs [data-act="menu"]');
    await page.waitForSelector('[data-scr="set-acct"]', { timeout: 5000 });
    await page.click('[data-scr="set-acct"]');
    await page.waitForSelector('[data-act="openpaywall"]', { timeout: 5000 });
    const acctTxt = await page.innerText("body");
    assert.ok(!/stripe|stripecheckout/i.test(acctTxt), `${label}: Account Settings shows zero Stripe links in iOS`);
    assert.ok(/Delete account/i.test(acctTxt), `${label}: Delete account accessible in Settings (5.1.1)`);

    // Open StoreKit Paywall & validate 3.1.2 + capture Monthly & Yearly subscription review screenshots
    await page.click('[data-act="openpaywall"]');
    await page.waitForSelector(".sheet.paywall", { timeout: 5000 });
    await page.waitForTimeout(350);
    const pwTxt = await page.innerText(".sheet.paywall");
    assert.ok(/\$79\.99/.test(pwTxt) && /\$12\.99/.test(pwTxt) && /7-day free trial/i.test(pwTxt), `${label}: prices & 7-day trial shown`);
    assert.ok(/automatically renews unless canceled/i.test(pwTxt), `${label}: auto-renew wording present (3.1.2)`);
    assert.ok(/Restore purchases/i.test(pwTxt) && /Terms of Use/i.test(pwTxt) && /Privacy Policy/i.test(pwTxt), `${label}: Restore/EULA/Privacy present`);
    assert.ok(!/stripe|subscribe on our website/i.test(await page.innerHTML(".sheet.paywall")), `${label}: zero Stripe inside paywall`);
    const overPw = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(overPw, false, `${label}: zero horizontal overflow on Paywall`);

    if (capture){
      // Yearly selected by default
      await page.click('[data-act="skpick"][data-id="mileset_yearly"]');
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(outDir, "mileset-yearly.png") });
      // Switch to Monthly
      await page.click('[data-act="skpick"][data-id="mileset_monthly"]');
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(outDir, "mileset-monthly.png") });
    }
    assert.equal(errs.length, 0, `${label}: zero JS page errors`);
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

console.log("app_review_checks: all checks pass & subscription review screenshots generated");
