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
    garmin: false, strava: false, analyzeCalls: 0, analyzeFailNext: false,
    signupBodies: [], forgotCalls: 0, resetCalls: 0, foodSaved: [], nid: 0,
    foodItems: []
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
        push: { key: "fake-vapid-key", devices: 0 }
      } });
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
      window.__cap = { camMode: "ok", openedUrls: [], listeners: {} };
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
  await p.fill("#a-email", "ios-test@example.com");
  await p.fill("#a-pass", "supersecret1");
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

  // Settings > Notifications
  await p.click('[data-act="menu"]');
  await p.waitForSelector('[data-scr="set-notif"]');
  await p.click('[data-scr="set-notif"]');
  await p.waitForSelector(".nset");
  const nText = await p.innerText(".nset");
  ok(/aren't enabled in this iOS app build/i.test(nText) && !/Add Mileset to your home screen|tap Get app/i.test(nText), "iOS Settings > Notifications shows native message without Home Screen prompt", nText);
  await p.click('[data-act="back"]');

  // Garmin + Strava OAuth via Browser plugin
  await p.click('[data-scr="set-watch"]');
  await p.waitForSelector('[data-act="gmconnect"]');
  state.garmin = true;
  await p.click('[data-act="gmconnect"]');
  await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__cap.openedUrls)).some(u => /garmin\.com/.test(u)), "iOS Garmin connect opens in Capacitor Browser");
  await p.evaluate(() => (window.__cap.listeners.browserFinished || []).forEach(fn => fn()));
  await p.waitForTimeout(500);
  ok(/Linked/i.test(await p.innerText("#app")), "iOS Garmin status refreshes to Linked after Browser closes");

  state.strava = true;
  await p.click('[data-act="stconnect"]');
  await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__cap.openedUrls)).some(u => /strava\.com/.test(u)), "iOS Strava connect opens in Capacitor Browser");
  await p.evaluate(() => (window.__cap.listeners.browserFinished || []).forEach(fn => fn()));
  await p.waitForTimeout(500);
  ok(/Disconnect Strava/i.test(await p.innerText("#app")), "iOS Strava status refreshes to Linked after Browser closes");

  // Password reset (forgot + #reset= deep link)
  await p.click('[data-act="back"]');
  await p.click('[data-act="logout"]');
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
  await p.fill("#a-pass", "newpassword123");
  await p.fill("#a-pass2", "newpassword123");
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
  await p.click('.sheet.fadd [data-act="festsave"]');
  await p.waitForTimeout(500);
  const diaryTxt = await p.innerText("#app");
  ok(!(await p.locator(".sheet.fadd").count()) && /Grilled chicken breast/.test(diaryTxt) && state.foodSaved.some(x => x.name === "Grilled chicken breast" && x.cal === 310), "Edited estimate saves to diary and shows in Food tab");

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
