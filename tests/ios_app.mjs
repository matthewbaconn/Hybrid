// iOS Capacitor integration check (mocks window.Capacitor + Camera/Browser/App + local API).
// Verifies: auth/reset/Garmin/Strava, native meal photo flow (camera permission, AI consent, editable estimate,
// save to diary, failure state, manual logging), Meta Pixel + CAPI disabled on iOS, and PWA prompts removed on iOS.
//   node tests/ios_app.mjs
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json"));
const { chromium } = require("playwright");

let fails = 0;
const ok = (c, m, d) => {
  if (c) console.log("ok   " + m);
  else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); }
};

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
  ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json"
};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
});
const PORT = 8359;
await new Promise(r => srv.listen(PORT, r));

const day = n => {
  const d = new Date(Date.now() + n * 864e5);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const profile = {
  name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8,
  prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6
};

const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
const errs = [];

async function makePage({ ios = true, token = "ios-tok" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(String(e)));

  const state = {
    garmin: false, strava: false, analyzeCalls: 0, analyzeFailNext: false, analyzePaywallNext: false,
    signupBodies: [], appleAuthCalls: 0, forgotCalls: 0, resetCalls: 0, foodSaved: [], nid: 0,
    foodItems: [], hkSyncs: 0, verifyCalls: 0, deleteCalls: 0,
    entitlement: { tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, founding_no: null, referral_code: null, referral_free_until: null, paywall: true },
    food_photos: { used: 0, limit: 3, remaining: 3, unlimited: false, day: day(0) }
  };

  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    const raw = r.request().postData();
    const body = raw ? JSON.parse(raw) : {};
    if (u.pathname === "/api/me") {
      return r.fulfill({ json: {
        user: { id: "u1", name: "Casey", email: "casey@example.com", terms_at: "2026-11-01T00:00:00Z" },
        profile, activities: [], health: [], food: state.foodItems,
        ai: { on: true, asked: true, needs: false, available: true }, coach: true,
        garmin: { available: true, connected: state.garmin, last_push: state.garmin ? new Date().toISOString() : null },
        strava: { available: true, connected: state.strava, name: state.strava ? "Casey" : "" },
        push: { key: "fake-vapid-key", devices: 0 },
        entitlement: state.entitlement,
        food_photos: state.food_photos
      } });
    }
    if (u.pathname === "/api/auth/apple") {
      state.appleAuthCalls++;
      return r.fulfill({ json: { token: "apple-tok", user: { id: "u1", name: "Casey", email: "casey@example.com", terms_at: "2026-11-01T00:00:00Z" } } });
    }
    if (u.pathname === "/api/healthkit/sync") {
      state.hkSyncs++;
      return r.fulfill({ json: { ok: true, synced_at: new Date().toISOString(), samples: { sent: 2, new: 2 }, workouts: { sent: 1, new: 1, already_here: 0 } } });
    }
    if (u.pathname === "/api/billing/apple/verify") {
      state.verifyCalls++;
      state.entitlement = { tier: "paid", active: true, paid: true, source: "apple", expires_at: new Date(Date.now() + 365 * 864e5).toISOString(), trial: true, paywall: true };
      state.food_photos = { used: 3, limit: 3, remaining: null, unlimited: true, day: day(0) };
      return r.fulfill({ json: { entitlement: state.entitlement } });
    }
    if (u.pathname === "/api/account" && m === "DELETE") {
      state.deleteCalls++;
      return r.fulfill({ json: { ok: true } });
    }
    if (u.pathname === "/api/signup") {
      state.signupBodies.push(body);
      return r.fulfill({ json: { token: "new-tok", user: { id: "u2", name: body.name || "New", email: body.email, terms_at: "2026-12-09T00:00:00Z" } } });
    }
    if (u.pathname === "/api/login") return r.fulfill({ json: { token: "login-tok", user: { id: "u1", name: "Casey", email: body.email } } });
    if (u.pathname === "/api/password/forgot") { state.forgotCalls++; return r.fulfill({ json: { ok: true } }); }
    if (u.pathname === "/api/password/reset") { state.resetCalls++; return r.fulfill({ json: { token: "reset-tok", user: { id: "u1", name: "Casey", email: "casey@example.com" } } }); }
    if (u.pathname === "/api/garmin/start") return r.fulfill({ json: { url: "https://connect.garmin.com/oauthConfirm?state=g1" } });
    if (u.pathname === "/api/strava/start") return r.fulfill({ json: { url: "https://www.strava.com/oauth/mobile/authorize?state=s1" } });
    if (u.pathname === "/api/food/analyze") {
      state.analyzeCalls++;
      if (state.analyzeFailNext) {
        state.analyzeFailNext = false;
        return r.fulfill({ status: 502, json: { error: "Couldn't read that right now. Try again in a minute." } });
      }
      if (state.analyzePaywallNext) {
        state.analyzePaywallNext = false;
        return r.fulfill({ status: 402, json: { error: "You've used all 3 free meal photo estimates today.", code: "PAYWALL", feature: "food_photo" } });
      }
      return r.fulfill({ json: { items: [{ name: "Grilled chicken", cal: 280, protein: 42, carbs: 0, fat: 8 }], note: "Estimated from photo." } });
    }
    if (u.pathname === "/api/food" && m === "POST") {
      const saved = body.items.map(x => ({ ...x, id: "f" + (++state.nid), meal: body.meal, date: body.date }));
      state.foodItems.push(...saved);
      state.foodSaved.push(...saved);
      return r.fulfill({ json: { items: saved } });
    }
    return r.fulfill({ json: { ok: true } });
  });

  if (ios) {
    await p.addInitScript(() => {
      window.__cap = { camMode: "ok", openedUrls: [], listeners: {}, hkAuthCount: 0, notifPermCount: 0, scheduledNotifs: [], hapticsCount: 0 };
      const mkImg = () => {
        const c = document.createElement("canvas");
        c.width = c.height = 120;
        const x = c.getContext("2d");
        x.fillStyle = "#e6dfd1"; x.fillRect(0, 0, 120, 120);
        x.fillStyle = "#b86d35"; x.fillRect(30, 30, 60, 60);
        return c.toDataURL("image/jpeg", 0.8);
      };
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Camera: {
            async getPhoto() {
              if (window.__cap.camMode === "deny-cam") throw new Error("User denied access to camera");
              if (window.__cap.camMode === "deny-photo") throw new Error("User denied access to photos");
              if (window.__cap.camMode === "cancel") throw new Error("User cancelled photos app");
              return { dataUrl: mkImg(), format: "jpeg" };
            }
          },
          Browser: {
            async open(opts) { window.__cap.openedUrls.push(opts.url); },
            async close() {},
            addListener(ev, fn) { (window.__cap.listeners[ev] ||= []).push(fn); return { remove: async () => {} }; }
          },
          App: {
            addListener(ev, fn) { (window.__cap.listeners[ev] ||= []).push(fn); return { remove: async () => {} }; }
          },
          MilesetHealthKit: {
            async isAvailable() { return { available: true }; },
            async requestAuthorization() { window.__cap.hkAuthCount++; return { granted: true }; },
            async requestNutritionWrite() { return { granted: true }; },
            async enableBackgroundDelivery() { return { enabled: true }; },
            async syncData() { return { tz: "America/New_York", workouts: [{ uuid: "w1", start: new Date().toISOString(), duration: "40 min", type: "Running", distance: "5.0 mi" }], sleep: [], hrv: [], rhr: [], days: [] }; },
            async saveWorkout() { return { saved: true }; },
            async saveMeal() { return { saved: true }; },
            async disconnect() { return { disconnected: true }; },
            addListener(ev, fn) { (window.__cap.listeners[ev] ||= []).push(fn); return { remove: async () => {} }; }
          },
          MilesetStoreKit: {
            async getProducts() {
              return { products: [
                { id: "mileset_monthly", displayName: "Mileset Monthly", displayPrice: "$12.99", price: 12.99, introTrialDays: 7, introEligible: true },
                { id: "mileset_yearly", displayName: "Mileset Yearly", displayPrice: "$79.99", price: 79.99, introTrialDays: 7, introEligible: true }
              ] };
            },
            async purchase(opts) { return { purchased: true, productId: opts.productId, signedTransaction: "stub.jws.sig" }; },
            async restorePurchases() { return { transactions: [{ signedTransaction: "stub.jws.sig", productId: "mileset_yearly" }] }; },
            async manageSubscriptions() { return { opened: true }; },
            addListener(ev, fn) { (window.__cap.listeners[ev] ||= []).push(fn); return { remove: async () => {} }; }
          },
          MilesetAppleAuth: {
            async authorize() { return { identityToken: "apple.id.jwt", user: "001.apple", email: "casey@example.com", fullName: "Casey" }; }
          },
          LocalNotifications: {
            async checkPermissions() { return { display: window.__cap.notifPermCount > 0 ? "granted" : "prompt" }; },
            async requestPermissions() { window.__cap.notifPermCount++; return { display: "granted" }; },
            async schedule(opts) { window.__cap.scheduledNotifs = (opts && opts.notifications) || []; },
            async cancel() { window.__cap.scheduledNotifs = []; }
          },
          Haptics: {
            async notification() { window.__cap.hapticsCount++; },
            async impact() { window.__cap.hapticsCount++; }
          }
        }
      };
    });
  }

  await p.addInitScript(tok => {
    if (tok) localStorage.setItem("hp-token", tok);
    else localStorage.removeItem("hp-token");
    localStorage.setItem("hy-nonew", "1");
    localStorage.setItem("hy-ftour", "1");
    localStorage.setItem("ms-px-test", "1");
  }, token);

  await p.goto(`http://localhost:${PORT}/index.html#today`);
  if (token) await p.waitForSelector("#tabbar:not([hidden])", { timeout: 15000 });
  else await p.waitForSelector(".welcome h1", { timeout: 15000 });
  await p.waitForTimeout(400);
  return { p, ctx, state };
}

// 1. Signed-out iOS checks: no Meta Pixel, no Get app prompt, signup omits px
{
  const { p, ctx, state } = await makePage({ ios: true, token: null });
  ok(!(await p.locator('[data-act="getapp"]').count()), "iOS signed-out: no Get app button");
  ok(await p.evaluate(() => typeof window.fbq === "undefined"), "iOS signed-out: Meta Pixel fbq is not loaded");
  await p.click('[data-act="authlogin"]');
  await p.waitForSelector('#authform [data-act="authsignup"]');
  await p.click('#authform [data-act="authsignup"]');
  await p.waitForSelector("#authform #a-agree");
  ok(!(await p.locator("#gbtn").count()), "iOS signup: web Google Sign-In popup skipped");
  ok(await p.isVisible('[data-act="appleauth"]'), "iOS signup: Continue with Apple shown");
  await p.fill("#a-email", "ios-test@example.com");
  await p.fill("#a-pass", "SuperSecret1!");
  await p.fill("#a-name", "Casey");
  await p.check("#a-agree");
  await p.click('#authform [type="submit"]');
  await p.waitForTimeout(500);
  ok(state.signupBodies.length === 1 && !("px" in state.signupBodies[0]), "iOS signup: server-side Meta CAPI px payload omitted");
  await ctx.close();
}

// 2. Signed-in iOS checks: PWA prompts gone, OAuth in Browser, Password Reset, Native Meal Photo Flow
{
  const { p, ctx, state } = await makePage({ ios: true, token: "ios-tok" });
  ok(!(await p.locator('[data-act="getapp"]').count()), "iOS signed-in: no Get app button");
  ok(!(await p.locator(".sheet.nask, .sheet.inst").count()), "iOS signed-in: no PWA install or home-screen notification prompt");

  // Settings > Notifications (one switch, sent by the server)
  ok((await p.evaluate(() => window.__cap.hkAuthCount)) === 0, "HealthKit permission NOT requested on launch");
  ok((await p.evaluate(() => window.__cap.notifPermCount)) === 0, "Notifications permission NOT requested on launch");
  await p.click('[data-act="profile"]'); await p.click('.pfs [data-act="menu"]');
  await p.waitForSelector('[data-scr="set-notif"]');
  await p.click('[data-scr="set-notif"]');
  await p.waitForSelector(".nset");
  const nText = await p.innerText(".nset");
  ok(!/Daily workout reminder|Meal log reminder|Add Mileset to your home screen|tap Get app/i.test(nText) && !(await p.locator('.nset input[type="time"]').count()), "iOS Settings > Notifications: no reminders of the phone's own, no times, no Home Screen prompt (Dec 22, the server sends everything: tests/one_switch_notif.mjs)", nText);
  ok((await p.evaluate(() => window.__cap.notifPermCount)) === 0 && (await p.evaluate(() => (window.__cap.scheduledNotifs || []).length)) === 0, "nothing is scheduled on the phone");
  await p.click('[data-act="back"]');

  // Garmin + Strava OAuth via Browser plugin + Apple HealthKit Connect/Sync
  await p.click('[data-scr="set-watch"]');
  await p.waitForSelector('[data-act="hkconnect"]');
  await p.click('[data-act="hkconnect"]');
  await p.waitForTimeout(400);
  ok((await p.evaluate(() => window.__cap.hkAuthCount)) === 1 && state.hkSyncs >= 1 && /Apple Health\s*Connected/.test(await p.innerText(".apps")), "iOS Apple Health Connect requests permission on tap & syncs HealthKit data");
  // Dec 21 (look A): a card opens the brand's sheet, where Sync now and Disconnect live
  const sheet = async id => { await p.click('[data-act="dvopen"][data-id="' + id + '"]'); await p.waitForSelector(".dvs"); const t = await p.innerText(".dvs"); return t; }, shut = async () => { await p.click(".dvx"); await p.waitForTimeout(500); };
  ok(/Sync now/.test(await sheet("apple-health")) && /Disconnect Apple Health/.test(await p.innerText(".dvs")), "iOS Apple Health's sheet has Sync now and Disconnect"); await shut();
  ok(/you choose whether the AI coach may read them/.test(await sheet("garmin")), "Garmin's sheet says AI use is the member's choice before connecting");
  state.garmin = true;
  await p.click('.dvs [data-act="gmconnect"]');
  await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__cap.openedUrls)).some(u => /garmin\.com/.test(u)), "iOS Garmin connect opens in Capacitor Browser");
  await p.evaluate(() => (window.__cap.listeners.browserFinished || []).forEach(fn => fn()));
  await p.waitForTimeout(500);
  ok(/Linked/.test(await p.innerText(".dvs")) && /Garmin Connect\s*Connected/.test(await p.innerText(".apps")), "iOS Garmin status refreshes to Linked after Browser closes");

  await shut();
  state.strava = true;
  await p.click('[data-act="stvask"]');   // Dec 21: the row's Connect opens the sheet with Strava's own button
  await p.waitForSelector('.sheet.stvask .stbtn img');
  await p.click('.sheet.stvask [data-act="stconnect"]');
  await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__cap.openedUrls)).some(u => /strava\.com/.test(u)), "iOS Strava connect opens in Capacitor Browser");
  await p.evaluate(() => (window.__cap.listeners.browserFinished || []).forEach(fn => fn()));
  await p.waitForTimeout(500);
  ok(/Strava\s*Connected/.test(await p.innerText(".apps")) && /Disconnect Strava/.test(await sheet("strava")), "iOS Strava status refreshes to Connected after Browser closes, Disconnect in its sheet"); await shut();

  // Password reset (forgot + #reset= deep link)
  await p.click('[data-act="back"]');
  await p.click('[data-act="logout"]');
  await p.click('.sheet.lgout [data-act="logoutgo"]');   // Dec 15: Log out asks first
  await p.waitForSelector(".welcome h1");
  await p.click('[data-act="authlogin"]');
  await p.click('[data-act="authforgot"]');
  await p.fill("#a-email", "casey@example.com");
  await p.click('#authform [type="submit"]');
  await p.waitForTimeout(400);
  ok(state.forgotCalls === 1 && /emailed it a link/i.test(await p.innerText("#authform")), "iOS forgot password sends reset email");

  const code = "a".repeat(64);
  await p.evaluate(c => (window.__cap.listeners.appUrlOpen || []).forEach(fn => fn({ url: "mileset://app/#reset=" + c })), code);
  await p.waitForSelector("#a-pass2");
  await p.fill("#a-pass", "NewPassword123!");
  await p.fill("#a-pass2", "NewPassword123!");
  await p.click('#authform [type="submit"]');
  await p.waitForSelector("#tabbar:not([hidden])");
  ok(state.resetCalls === 1, "iOS password reset deep link logs user back in");

  // Native Meal Photo Flow on Food tab
  await p.click('#tabbar [data-tab="food"]');
  await p.waitForSelector('[data-act="faddopen"]');
  await p.click('[data-act="faddopen"]');
  await p.waitForSelector('.sheet.fadd [data-act="nativephoto"]');
  ok(await p.isVisible('.sheet.fadd [data-act="fsv"][data-v="manual"]'), "Food sheet keeps manual logging option");

  // Camera permission denied -> specific message
  await p.evaluate(() => { window.__cap.camMode = "deny-cam"; });
  await p.click('.sheet.fadd [data-act="nativephoto"]');
  await p.waitForSelector('.sheet.fadd .fa-fail');
  const permTxt = await p.innerText('.sheet.fadd .fa-fail');
  ok(/Camera access needed/i.test(permTxt) && /Settings.*Mileset.*Camera/i.test(permTxt) && await p.isVisible('.sheet.fadd [data-src="photos"]'), "Specific camera permission message + library/manual recovery shown", permTxt);

  // Manual logging still works
  await p.click('.sheet.fadd [data-act="fsv"][data-v="manual"]');
  await p.fill("#m-name", "Oatmeal");
  await p.fill("#m-cal", "250");
  await p.click('.sheet.fadd [data-act="fsave"]');
  await p.waitForTimeout(500);
  ok(!(await p.locator(".sheet.fadd").count()) && /Oatmeal/.test(await p.innerText("#app")), "Manual logging saves Oatmeal to Food diary");

  // Native photo taken -> asks AI permission BEFORE sending to AI
  await p.click('[data-act="faddopen"]');
  await p.waitForSelector('.sheet.fadd [data-act="nativephoto"]');
  await p.evaluate(() => { window.__cap.camMode = "ok"; });
  await p.click('.sheet.fadd [data-act="nativephoto"]');
  await p.waitForSelector('.sheet.fadd .fa-consent');
  ok(state.analyzeCalls === 0 && /Send meal photo to AI\?/i.test(await p.innerText(".sheet.fadd .fa-consent")), "Asks permission before sending meal photo to AI (0 analyze calls so far)");

  // Grant AI permission -> test failure state first -> retry -> editable estimate -> save to diary
  state.analyzeFailNext = true;
  await p.click('.sheet.fadd [data-act="faiconsent"]');
  await p.waitForSelector('.sheet.fadd .fa-fail');
  ok(state.analyzeCalls === 1 && /Couldn't estimate meal/i.test(await p.innerText(".sheet.fadd .fa-fail")) && await p.isVisible('.sheet.fadd [data-act="fretry"]'), "Clear failure state shown when AI estimate fails");

  await p.click('.sheet.fadd [data-act="fretry"]');
  await p.waitForSelector('.sheet.fadd [data-act="festsave"]');
  ok(state.analyzeCalls === 2 && (await p.inputValue("#est-name-0")) === "Grilled chicken" && state.foodSaved.length === 1, "Estimate shown for review before saving to diary");

  // Edit estimate and verify live total + save
  await p.fill("#est-name-0", "Grilled chicken breast");
  await p.fill("#est-cal-0", "310");
  const totTxt = await p.innerText(".sheet.fadd .fa-tot");
  ok(/310 cal/.test(totTxt), "Editable estimate updates total live", totTxt);
  // Dec 26: the Servings buttons work from what the member typed, not the AI's first numbers
  const cals = async s => { await p.click('.sheet.fadd [data-act="festsrv"][data-s="' + s + '"]'); return p.inputValue("#est-cal-0"); };
  const steps = [await cals(2), await cals(0.5), await cals(1)];
  ok(steps.join() === "620,155,310" && (await p.inputValue("#est-name-0")) === "Grilled chicken breast", "Servings buttons keep the typed calories and name (2x, half, back to 1x)", steps);
  await p.click('.sheet.fadd [data-act="festsave"]');
  await p.waitForTimeout(500);
  const diaryTxt = await p.innerText("#app");
  ok(!(await p.locator(".sheet.fadd").count()) && /Grilled chicken breast/.test(diaryTxt) && state.foodSaved.some(x => x.name === "Grilled chicken breast" && x.cal === 310), "Edited estimate saves to diary and shows in Food tab");

  // StoreKit 2 Paywall & Purchase + 402 photo limit trigger
  state.analyzePaywallNext = true;
  await p.click('[data-act="faddopen"]');
  await p.waitForSelector('.sheet.fadd [data-act="nativephoto"]');
  await p.click('.sheet.fadd [data-act="nativephoto"]');
  await p.waitForSelector('.sheet.paywall');
  const pwText = await p.innerText('.sheet.paywall');
  ok(/Mileset/i.test(pwText) && /7-day free trial/i.test(pwText) && !/Stripe/i.test(pwText), "402 photo limit opens StoreKit paywall without Stripe links");
  await p.click('.sheet.paywall [data-act="skbuy"]');
  await p.waitForSelector('.sheet.paywall', {state: "detached", timeout: 8000}).catch(() => {});   // a slow test machine needs more than a fixed 400 ms
  ok(state.verifyCalls === 1 && !(await p.locator('.sheet.paywall').count()), "StoreKit purchase verifies receipt with backend and dismisses paywall");

  // Delete account confirmation sheet
  await p.click('[data-act="profile"]'); await p.click('.pfs [data-act="menu"]');
  await p.waitForSelector('[data-scr="set-acct"]');
  await p.click('[data-scr="set-acct"]');
  await p.waitForSelector('[data-scr="set-account"]');
  await p.click('[data-scr="set-account"]');
  await p.waitForSelector('[data-act="delacct"]');
  await p.click('[data-act="delacct"]');
  await p.waitForSelector('.sheet.del-sheet [data-act="delacctgo"]');
  ok(/Manage Apple subscription/i.test(await p.innerText('.sheet.del-sheet')), "Delete account confirmation warns about active Apple subscription");
  await p.click('.sheet.del-sheet [data-act="delacctgo"]');
  await p.waitForSelector('.welcome h1');
  ok(state.deleteCalls === 1, "Account deletion calls DELETE /api/account and signs out");

  await ctx.close();
}

// 3. Control check: Web mode still shows Get app button
{
  const { p, ctx } = await makePage({ ios: false, token: null });
  ok(await p.isVisible('[data-act="getapp"]'), "Web mode (non-Capacitor) still shows Get app button");
  await ctx.close();
}

ok(!errs.length, "no uncaught page errors", errs);
await browser.close();
srv.close();
console.log(fails ? fails + " iOS app check(s) failed" : "iOS app checks: all pass");
process.exit(fails ? 1 : 0);
