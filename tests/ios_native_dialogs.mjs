// Task 108 verification: native iOS alerts, action sheets, wheel date/time pickers, and pull-to-refresh
// on main lists (Today, Plan, Food, Progress) — iPhone app only, with web app compatibility unchanged.
// Run: node tests/ios_native_dialogs.mjs
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json"));
const { chromium } = require("playwright");

let fails = 0;
const ok = (cond, msg, extra) => {
  console.log((cond ? "ok   " : "FAIL ") + msg + (!cond && extra !== undefined ? " -> " + JSON.stringify(extra) : ""));
  if (!cond) fails++;
};

// 1. Static checks on Swift plugin, registration, and Xcode project
const swiftSrc = fs.readFileSync(path.join(ROOT, "ios/App/App/MilesetNativeUIPlugin.swift"), "utf8");
const vcSrc = fs.readFileSync(path.join(ROOT, "ios/App/App/MilesetViewController.swift"), "utf8");
const pbxSrc = fs.readFileSync(path.join(ROOT, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
ok(/class MilesetNativeUIPlugin: CAPPlugin, CAPBridgedPlugin/.test(swiftSrc) && /jsName = "MilesetNativeUI"/.test(swiftSrc), "Swift plugin MilesetNativeUIPlugin defines jsName MilesetNativeUI");
ok(/UIAlertController\(title: title, message: message, preferredStyle: style\)/.test(swiftSrc), "Swift plugin uses UIAlertController for alerts and action sheets");
ok(/UIDatePicker\(\)/.test(swiftSrc) && /preferredDatePickerStyle = \.wheels/.test(swiftSrc), "Swift plugin uses native UIDatePicker wheel style for date and time");
ok(/UIRefreshControl\(\)/.test(swiftSrc) && /UIImpactFeedbackGenerator\(style: \.light\)/.test(swiftSrc), "Swift plugin uses UIRefreshControl with light UIImpactFeedbackGenerator");
ok(/registerPluginInstance\(MilesetNativeUIPlugin\(\)\)/.test(vcSrc), "MilesetViewController registers MilesetNativeUIPlugin");
ok(/MilesetNativeUIPlugin\.swift in Sources/.test(pbxSrc), "Xcode project includes MilesetNativeUIPlugin.swift in Sources");

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const full = path.join(ROOT, p);
  if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()){ res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + srv.address().port + "/";
const today = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function makeMe(){
  return {
    user: { id: "u108", email: "alex@milesetapp.com", name: "Alex", terms_at: "2026-11-01T00:00:00Z", created: "2026-11-01T00:00:00Z" },
    profile: { name: "Alex", start: addDays(today, -7), raceDate: addDays(today, 70), goal: "half", days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "m", wt: 175, goalWt: 170, age: 29, ht: 70, act: "mod", runDays: [1, 3, 5, 6], liftDays: [2, 4] },
    done: [], food: [{ id: "f1", date: today, meal: "Breakfast", name: "Oatmeal", cal: 320, protein: 12, carbs: 54, fat: 6 }],
    checkins: [{ date: today, sleep_h: 7.5, sleep_q: 4, energy: 4, soreness: 2, stress: 2 }],
    weights: [{ date: today, lb: 175 }],
    activities: [], gear: [],
    strava: { available: true, connected: true, name: "Alex" },
    garmin: { available: true, connected: true, last_push: new Date().toISOString() },
    devices: [], reviews: {}, notes: [],
    settings: { ai: true, units_pref: "imperial", tz: "America/New_York", run_time: "07:00" },
    ai: { on: true, asked: true, needs: false, available: true },
    push: { key: null, devices: 0, ios_ready: true, ios_push: false },
    coach: true, owner: false,
    features: { ask: true, rename: true, liftdays: true, rough: true, refreward: false, source: false, ready2: true },
    founding: null,
    entitlement: { tier: "paid", active: true, paid: true, source: "apple", expires_at: addDays(today, 30) + "T00:00:00Z", trial: false, paywall: true },
    food_photos: { used: 0, limit: 30, remaining: 30, unlimited: false, day: today },
    limits: { limited: false, paywall_enabled: true, auto_adjust: true, dynamic_fuel: true, watch_workouts: true, meal_prep: true, race_search: true, coach_week: { used: 0, limit: 99, remaining: 99, unlimited: true } },
    healthkit: { last_sync: null }, health: [], sleep: { pref: null, sources: [] }, lifts: [], mealplan: null, crews: [], health_link: { on: false },
    cal: { on: true, url: "https://api.milesetapp.com/cal/abc.ics" }
  };
}

const browser = await chromium.launch();
const pageErrors = [];

try {
  // 2. iPhone app mode (isNativeIOS = true + MilesetNativeUI registered)
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const apiHits = { me: 0, stravaDisc: 0, del: 0, logout: 0, settings: [] };
    await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
    await ctx.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
      const u = new URL(r.request().url()), m = r.request().method();
      const body = r.request().postData() ? JSON.parse(r.request().postData()) : {};
      if (u.pathname === "/api/me"){ apiHits.me++; return r.fulfill({ json: makeMe() }); }
      if (u.pathname === "/api/strava/disconnect"){ apiHits.stravaDisc++; return r.fulfill({ json: { ok: true } }); }
      if (u.pathname === "/api/account" && m === "DELETE"){ apiHits.del++; return r.fulfill({ json: { ok: true, reason: body.reason || null } }); }
      if (u.pathname === "/api/logout"){ apiHits.logout++; return r.fulfill({ json: { ok: true } }); }
      if (u.pathname === "/api/settings" && m === "PUT"){ apiHits.settings.push(body); return r.fulfill({ json: { settings: { ai: true, units_pref: "imperial", tz: "America/New_York", run_time: "07:00", ...body } } }); }
      return r.fulfill({ json: { ok: true } });
    });

    const p = await ctx.newPage();
    p.on("pageerror", e => pageErrors.push("ios: " + e.message));
    await p.addInitScript(() => {
      localStorage.setItem("hp-token", "a".repeat(64));
      localStorage.setItem("hp-onb-v1-u108", "1");
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-ftour", "1");
      localStorage.setItem("hp-hk-u108", JSON.stringify({ connected: true, nutrition_write: false, last_sync: null }));
      window.__uiCalls = [];
      window.__haptics = [];
      window.__nextUI = { alert: null, actionSheet: null, pickDate: null, pickTime: null };
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Haptics: {
            async impact(o){ window.__haptics.push(["impact", o]); },
            async notification(o){ window.__haptics.push(["notification", o]); }
          },
          StatusBar: { async setStyle(){} },
          Keyboard: { async setStyle(){}, async setAccessoryBarVisible(){}, async setResizeMode(){} },
          MilesetAppearance: { async set(){}, async openSettings(){} },
          MilesetHealthKit: { async isAvailable(){ return { available: true }; }, async syncData(){ return { workouts: [], sleep: [], hrv: [], rhr: [], days: [] }; }, async disconnect(){ return { disconnected: true }; } },
          MilesetNativeUI: {
            async alert(o){ window.__uiCalls.push(["alert", o]); const fn = window.__nextUI.alert; window.__nextUI.alert = null; return fn ? fn(o) : { id: "cancel", cancelled: true }; },
            async actionSheet(o){ window.__uiCalls.push(["actionSheet", o]); const fn = window.__nextUI.actionSheet; window.__nextUI.actionSheet = null; return fn ? fn(o) : { id: "cancel", cancelled: true }; },
            async pickDate(o){ window.__uiCalls.push(["pickDate", o]); const fn = window.__nextUI.pickDate; window.__nextUI.pickDate = null; return fn ? fn(o) : { cancelled: true }; },
            async pickTime(o){ window.__uiCalls.push(["pickTime", o]); const fn = window.__nextUI.pickTime; window.__nextUI.pickTime = null; return fn ? fn(o) : { cancelled: true }; },
            async setRefreshEnabled(o){ window.__uiCalls.push(["setRefreshEnabled", o]); },
            async endRefresh(){ window.__uiCalls.push(["endRefresh", {}]); }
          }
        }
      };
    });

    await p.goto(BASE);
    await p.waitForSelector(".tdy", { timeout: 10000 });
    await p.waitForTimeout(300);

    // (4) Pull to refresh on Today, Plan, Food, Progress
    for (const tabName of ["today", "plan", "food", "training"]){
      await p.click(`#tabbar [data-tab="${tabName}"]`);
      await p.waitForTimeout(250);
      const beforeMe = apiHits.me;
      await p.evaluate(() => { window.__haptics = []; return window.__nativeRefresh(); });
      await p.waitForTimeout(200);
      const h = await p.evaluate(() => window.__haptics);
      const refEnabled = await p.evaluate(() => {
        const c = window.__uiCalls.filter(([k]) => k === "setRefreshEnabled");
        return c.length ? c[c.length - 1][1].enabled : null;
      });
      ok(refEnabled === true && apiHits.me > beforeMe && h.some(([k, o]) => k === "impact" && o && o.style === "LIGHT"),
        `iOS pull-to-refresh works on ${tabName} with enabled=true, /api/me reload, and LIGHT haptic`, { refEnabled, beforeMe, afterMe: apiHits.me, h });
    }

    // (2) Plan ••• menu uses native actionSheet instead of .sheet.calm
    await p.click('#tabbar [data-tab="plan"]');
    await p.waitForSelector('[data-act="calopen"]');
    await p.click('[data-act="calopen"]');
    await p.waitForSelector('[data-act="calmenu"]');
    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.actionSheet = () => ({ id: "calwk", cancelled: false });
    });
    await p.click('[data-act="calmenu"]');
    await p.waitForTimeout(350);
    const calmCount = await p.locator(".sheet.calm").count();
    const calwOpen = await p.locator(".sheet.calw").count();
    const calAs = await p.evaluate(() => window.__uiCalls.find(([k]) => k === "actionSheet")?.[1]);
    ok(calmCount === 0 && calwOpen === 1 && calAs && calAs.title === "Calendar" && calAs.actions.length === 6,
      "iOS Plan ••• opens native actionSheet (6 options) and opens chosen Weekly totals sheet", { calmCount, calwOpen, calAs });
    await p.click('.sheet.calw [data-act="close"]');
    await p.waitForTimeout(300);

    // (2) + (3) Plan Add race/event: date input opens native wheel pickDate
    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.actionSheet = () => ({ id: "calev", cancelled: false });
      window.__nextUI.pickDate = () => ({ value: "2027-05-15", cancelled: false });
    });
    await p.click('[data-act="calmenu"]');
    await p.waitForSelector(".sheet.cale", { timeout: 4000 });
    await p.click("#ev-d");
    await p.waitForTimeout(250);
    const evVal = await p.inputValue("#ev-d");
    const datePickCall = await p.evaluate(() => window.__uiCalls.find(([k]) => k === "pickDate")?.[1]);
    ok(evVal === "2027-05-15" && datePickCall && datePickCall.title === "Date",
      "iOS date input opens native wheel pickDate and updates value", { evVal, datePickCall });
    await p.click('.sheet.cale [data-act="close"]');
    await p.waitForTimeout(300);
    await p.click('[data-act="back"]');
    await p.waitForTimeout(300);

    // (2) <select> option list opens native actionSheet (#food-meal on Add food sheet)
    await p.click('#tabbar [data-tab="food"]');
    await p.waitForSelector('[data-act="faddopen"]');
    await p.click('[data-act="faddopen"]');
    await p.waitForSelector("#food-meal");
    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.actionSheet = () => ({ id: "idx:3", cancelled: false });
    });
    await p.click("#food-meal");
    await p.waitForTimeout(250);
    const mealVal = await p.inputValue("#food-meal");
    const mealAs = await p.evaluate(() => window.__uiCalls.find(([k]) => k === "actionSheet")?.[1]);
    ok(mealVal === "Snack" && mealAs && mealAs.title === "Meal" && mealAs.actions.length === 4,
      "iOS <select> opens native actionSheet and updates selected meal", { mealVal, mealAs });
    await p.click('.sheet.fadd [data-act="close"]');
    await p.waitForTimeout(350);

    // (3) Time input opens native wheel pickTime (Settings > Coaching and training > Running)
    await p.click('[data-act="profile"]');
    await p.waitForSelector('.pfs [data-act="menu"]');
    await p.click('.pfs [data-act="menu"]');
    await p.waitForSelector('[data-scr="set-train"]');
    // Verify setRefreshEnabled is false inside Settings sub-screen
    const refDisabledInSettings = await p.evaluate(() => {
      const c = window.__uiCalls.filter(([k]) => k === "setRefreshEnabled");
      return c.length ? c[c.length - 1][1].enabled : null;
    });
    ok(refDisabledInSettings === false, "iOS pull-to-refresh is disabled on Settings sub-screen", refDisabledInSettings);

    await p.click('[data-scr="set-train"]');
    await p.click('[data-scr="set-run"]');
    await p.waitForSelector('input[type="time"][data-set="run_time"]');
    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.pickTime = () => ({ value: "06:15", cancelled: false });
    });
    await p.click('input[type="time"][data-set="run_time"]');
    await p.waitForTimeout(250);
    const rtVal = await p.inputValue('input[type="time"][data-set="run_time"]');
    const timePickCall = await p.evaluate(() => window.__uiCalls.find(([k]) => k === "pickTime")?.[1]);
    ok(rtVal === "06:15" && timePickCall && /Usual run time/i.test(timePickCall.title) && apiHits.settings.some(s => s.run_time === "06:15"),
      "iOS time input opens native wheel pickTime and saves new run_time", { rtVal, timePickCall, settings: apiHits.settings });
    await p.click('[data-act="back"]');
    await p.click('[data-act="back"]');

    // (1) Confirms: Disconnect Strava + Disconnect Apple Health use native alert
    await p.click('[data-scr="set-watch"]');
    await p.waitForSelector('[data-act="stdisc"]');
    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.alert = () => ({ id: "go", cancelled: false });
    });
    await p.click('[data-act="stdisc"]');
    await p.waitForTimeout(300);
    const stAlert = await p.evaluate(() => window.__uiCalls.find(([k]) => k === "alert")?.[1]);
    ok(stAlert && /Disconnect Strava\?/.test(stAlert.title) && apiHits.stravaDisc === 1,
      "iOS Disconnect Strava uses native alert instead of two-tap web button", { stAlert, stravaDisc: apiHits.stravaDisc });

    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.alert = () => ({ id: "cancel", cancelled: true });
    });
    await p.click('[data-act="hkdisc"]');
    await p.waitForTimeout(250);
    const hkAlert = await p.evaluate(() => window.__uiCalls.find(([k]) => k === "alert")?.[1]);
    ok(hkAlert && /Disconnect Apple Health\?/.test(hkAlert.title), "iOS Disconnect Apple Health asks via native alert", hkAlert);
    await p.click('[data-act="back"]');

    // (1) Log out: native alert Cancel keeps session, Log out signs out
    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.alert = () => ({ id: "cancel", cancelled: true });
    });
    await p.click('[data-act="logout"]');
    await p.waitForTimeout(250);
    ok((await p.locator(".sheet.lgout").count()) === 0 && (await p.locator(".welcome").count()) === 0,
      "iOS Log out uses native alert (no .sheet.lgout) and Cancel keeps session");

    // (1) Delete account: native alert with optional reason input + Manage Apple Subscription action
    await p.click('[data-scr="set-acct"]');
    await p.click('[data-scr="set-account"]');
    await p.waitForSelector('[data-act="delacct"]');
    await p.evaluate(() => {
      window.__uiCalls = [];
      window.__nextUI.alert = () => ({ id: "go", cancelled: false, value: "Testing native dialog" });
    });
    await p.click('[data-act="delacct"]');
    await p.waitForSelector(".welcome h1", { timeout: 6000 });
    const delAlert = await p.evaluate(() => window.__uiCalls.find(([k]) => k === "alert")?.[1]);
    ok((await p.locator(".sheet.del-sheet").count()) === 0 && delAlert && /Delete your account\?/.test(delAlert.title) && delAlert.actions.some(a => a.id === "manage") && apiHits.del === 1,
      "iOS Delete account uses native alert with optional feedback input and Manage Subscription option", { delAlert, del: apiHits.del });

    await ctx.close();
  }

  // 3. Web app mode (isNativeIOS = false): unchanged behavior
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
    await ctx.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
      const u = new URL(r.request().url());
      if (u.pathname === "/api/me") return r.fulfill({ json: makeMe() });
      return r.fulfill({ json: { ok: true } });
    });
    const p = await ctx.newPage();
    p.on("pageerror", e => pageErrors.push("web: " + e.message));
    await p.addInitScript(() => {
      localStorage.setItem("hp-token", "b".repeat(64));
      localStorage.setItem("hp-onb-v1-u108", "1");
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-ftour", "1");
    });
    await p.goto(BASE);
    await p.waitForSelector(".tdy", { timeout: 10000 });
    await p.waitForTimeout(300);

    ok(await p.evaluate(() => !document.documentElement.classList.contains("native-ios") && !!document.getElementById("ptr")),
      "Web app keeps non-native mode and web #ptr pull-to-refresh");

    await p.click('#tabbar [data-tab="plan"]');
    await p.waitForSelector('[data-act="calopen"]');
    await p.click('[data-act="calopen"]');
    await p.waitForSelector('[data-act="calmenu"]');
    await p.click('[data-act="calmenu"]');
    await p.waitForSelector(".sheet.calm", { timeout: 4000 });
    ok((await p.locator(".sheet.calm .srow").count()) === 6, "Web app Plan ••• keeps .sheet.calm bottom sheet");
    await p.click('.sheet.calm [data-act="close"]');
    await p.waitForTimeout(350);
    await p.click('[data-act="back"]');
    await p.waitForTimeout(300);

    await p.click('[data-act="profile"]');
    await p.waitForSelector('.pfs [data-act="menu"]');
    await p.click('.pfs [data-act="menu"]');
    await p.click('[data-act="logout"]');
    await p.waitForSelector(".sheet.lgout", { timeout: 4000 });
    ok((await p.locator(".sheet.lgout [data-act='logoutgo']").count()) === 1, "Web app Log out keeps .sheet.lgout bottom sheet");
    await p.click('.sheet.lgout [data-act="close"]');
    await p.waitForTimeout(350);

    await p.click('[data-scr="set-acct"]');
    await p.click('[data-scr="set-account"]');
    await p.click('[data-act="delacct"]');
    await p.waitForSelector(".sheet.del-sheet", { timeout: 4000 });
    ok((await p.locator(".sheet.del-sheet [data-act='delacctgo']").count()) === 1, "Web app Delete account keeps .sheet.del-sheet");

    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

ok(pageErrors.length === 0, "no uncaught page errors", pageErrors);
console.log(fails ? `${fails} check(s) failed` : "ios_native_dialogs: all checks pass");
process.exit(fails ? 1 : 0);
