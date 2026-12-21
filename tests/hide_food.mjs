// Setting to hide food and fuel (Dec 21, 2026). Mocks the API in the browser (no live data). Checks:
//   - Settings > Body and goals has "Show food and fuel" (on by default)
//   - Switching it off hides the Food tab, Today's fuel target, Add food tile, meal cards, and Fuel ring
//   - The setting saves to member settings (PUT /api/settings), not profile, and survives a reload
//   - Switching it back on restores the Food tab, Today cards, and logged food (nothing deleted)
//   - In the iOS app mock, turning it off stops the meal reminder (id 102) without deleting mealOn, and turning it back on restores it
//   - askContext in api/worker.js omits fuel_target_today when settings.show_food === false
// Run: node tests/hide_food.mjs   (SHOTS=previews/hide-food/shots saves today-before.png and today-after.png)
import {chromium} from "playwright";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import "../units.js";
import "../plan.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const HP = globalThis.HP;

const SHOTS = process.env.SHOTS || "";
const PORT = +(process.env.PORT || 8765);
const VIEW = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, timezoneId: "America/New_York", locale: "en-US"};
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p);
  if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => {
    if (e){ r.writeHead(404); r.end(); return; }
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"});
    r.end(b);
  });
});
await new Promise(r => srv.listen(PORT, "127.0.0.1", r));
const ORIGIN = "http://127.0.0.1:" + PORT;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20) + "T10:00:00Z"};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 62, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = [{id: "a6", date: add(today, -6), type: "run", name: "Morning run", mi: 4, minutes: 38, avg_hr: 146, source: "garmin"}];
const FOOD = [{id: "f1", date: today, meal: "Breakfast", name: "Oats with berries", cal: 380, protein: 14, carbs: 64, fat: 7}];

const b = await chromium.launch();
try {
  // 1. Web flow: toggle off, verify Today + tabbar, reload, toggle back on
  let settings = {tz: "America/New_York", run_time: "07:00", notif_ask: today};
  const puts = [], profPuts = [];
  const ctx = await b.newContext(VIEW);
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("hp-token", "test");
      localStorage.setItem("hy-new", "9999");
      localStorage.setItem("hy-nask", String(Date.now()));
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-theme", "dark");
      localStorage.setItem("hy-actpop", JSON.stringify(["a6"]));
    } catch(e){}
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (!u.pathname.startsWith("/api/")) return r.fallback();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: USER, profile: PROFILE, activities: ACTS, done: [], food: FOOD, features: {ask: true}, coach: true, strava: {available: false, connected: false}, garmin: {available: true, connected: true}, push: {key: "x", devices: 0}, settings}});
    if (m === "PUT" && u.pathname === "/api/settings"){ const body = JSON.parse(r.request().postData() || "{}"); puts.push(body); settings = {...settings, ...body}; return r.fulfill({json: {ok: true, settings}}); }
    if (m === "PUT" && u.pathname === "/api/profile"){ profPuts.push(JSON.parse(r.request().postData() || "{}")); return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {ok: true}});
  });

  await p.goto(ORIGIN + "/index.html");
  await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await p.waitForSelector("#splash", {state: "hidden", timeout: 15000});
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.waitForTimeout(700);

  const visibleTabs = () => p.evaluate(() => [...document.querySelectorAll("#tabbar [data-tab]")].filter(e => !e.hidden && getComputedStyle(e).display !== "none").map(e => e.dataset.tab));
  const todayState = () => p.evaluate(() => {
    const txt = (document.querySelector("#app") || {}).innerText || "";
    return {
      hasFuelCard: !!document.querySelector(".tdy .dfuel"),
      hasAddFood: !!document.querySelector('.tdy [data-act="todayfood"]'),
      hasFtw: !!document.querySelector(".tdy .ftw"),
      hasFuelWord: /\bFuel\b/.test(txt),
      scrollW: document.documentElement.scrollWidth <= innerWidth
    };
  });

  const tabs0 = await visibleTabs(), t0 = await todayState();
  t(tabs0.includes("food") && tabs0.length === 5, "default: Food tab is in the 5-tab bar (" + tabs0.join(", ") + ")");
  t(t0.hasFuelCard && t0.hasAddFood && t0.hasFtw, "default: Today shows fuel target card, Add food tile, and Fuel, then train meal card");
  t(t0.scrollW, "default: Today fits phone width without sideways scroll");
  if (SHOTS){
    fs.mkdirSync(SHOTS, {recursive: true});
    await p.screenshot({path: path.join(SHOTS, "today-before.png")});
  }

  // Open Settings > Body and goals
  const openBodyAndGoals = async () => {
    await p.locator('[data-act="profile"]').click();
    await p.waitForTimeout(450);
    await p.locator('.pfs [data-act="menu"]').click();
    await p.waitForTimeout(400);
    await p.locator('[data-scr="set-acct"]').first().click();
    await p.waitForTimeout(400);
    await p.locator('[data-scr="set-profile"]').click();
    await p.waitForTimeout(400);
  };

  await openBodyAndGoals();
  const swBefore = await p.evaluate(() => {
    const el = document.querySelector("#pf-food");
    return {exists: !!el, checked: !!(el && el.checked), label: el && el.closest("label") ? el.closest("label").textContent.trim() : ""};
  });
  t(swBefore.exists && swBefore.checked && swBefore.label === "Show food and fuel", "Body and goals has 'Show food and fuel' switch, on by default");

  // Turn Show food and fuel off
  await p.locator("#pf-food").click();
  await p.waitForTimeout(500);
  const tabsOff = await visibleTabs();
  t(!tabsOff.includes("food") && tabsOff.length === 4, "after switching off: Food tab leaves the tab bar (" + tabsOff.join(", ") + ")");
  t(puts.length === 1 && puts[0].show_food === false && profPuts.length === 0, "switch off saves show_food:false to /api/settings, not profile");

  // Go to Today and verify cards dropped
  await p.locator('#tabbar [data-tab="today"]').click();
  await p.waitForTimeout(500);
  const tOff = await todayState();
  t(!tOff.hasFuelCard && !tOff.hasAddFood && !tOff.hasFtw && !tOff.hasFuelWord, "after switching off: Today drops fuel target, Add food tile, and meal cards");
  t(tOff.scrollW, "after switching off: Today fits phone width without sideways scroll");
  await p.locator('[data-act="ringsopen"]').click();
  await p.waitForTimeout(400);
  const ringsOffTxt = await p.locator(".sheet.rings").innerText();
  t(!/\bFuel\b/.test(ringsOffTxt), "after switching off: Today's rings sheet hides Fuel");
  await p.locator('.sheet.rings [data-act="close"]').click();
  await p.waitForTimeout(350);
  if (SHOTS) await p.screenshot({path: path.join(SHOTS, "today-after.png")});

  // Reload and verify persistence
  await p.reload();
  await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await p.waitForSelector("#splash", {state: "hidden", timeout: 15000});
  await p.waitForTimeout(600);
  const tabsReload = await visibleTabs(), tReload = await todayState();
  t(!tabsReload.includes("food") && tabsReload.length === 4, "after reload: Food tab stays hidden");
  t(!tReload.hasFuelCard && !tReload.hasAddFood && !tReload.hasFtw, "after reload: Today still hides fuel target and meal cards");

  // Turn Show food and fuel back on
  await openBodyAndGoals();
  const swAfterReload = await p.isChecked("#pf-food");
  t(!swAfterReload, "after reload: Body and goals switch stays off");
  await p.locator("#pf-food").click();
  await p.waitForTimeout(500);
  const tabsBack = await visibleTabs();
  t(tabsBack.includes("food") && tabsBack.length === 5, "after switching back on: Food tab returns to the tab bar");
  t(puts.length === 2 && puts[1].show_food === true, "switch back on saves show_food:true to /api/settings");

  await p.locator('#tabbar [data-tab="today"]').click();
  await p.waitForTimeout(500);
  const tBack = await todayState();
  t(tBack.hasFuelCard && tBack.hasAddFood && tBack.hasFtw, "after switching back on: Today shows fuel card, Add food, and meal card again");

  await p.locator('#tabbar [data-tab="food"]').click();
  await p.waitForTimeout(500);
  const foodTxt = await p.locator("#app").innerText();
  t(foodTxt.includes("Oats with berries"), "after switching back on: logged food is still intact (nothing deleted)");
  t(!errs.length, "no page errors in web flow" + (errs.length ? ": " + errs[0] : ""));
  await ctx.close();

  // 2. Native iOS mock: meal reminder stops when hidden, returns when re-enabled, nothing deleted
  let iosSettings = {tz: "America/New_York", run_time: "07:00", notif_ask: today};
  const ctxIos = await b.newContext(VIEW);
  await ctxIos.clock.setFixedTime(new Date(NOW));
  await ctxIos.addInitScript(() => {
    window.__lnLog = [];
    localStorage.setItem("hp-token", "test");
    localStorage.setItem("hy-new", "9999");
    localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1");
    localStorage.setItem("hy-theme", "dark");
    localStorage.setItem("hp-iosn-u1", JSON.stringify({workoutOn: true, workoutTime: "07:00", mealOn: true, mealTime: "12:30"}));
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "ios",
      Plugins: {
        LocalNotifications: {
          checkPermissions: async () => ({display: "granted"}),
          requestPermissions: async () => ({display: "granted"}),
          cancel: async arg => { window.__lnLog.push({op: "cancel", arg}); },
          schedule: async arg => { window.__lnLog.push({op: "schedule", arg}); }
        }
      }
    };
  });
  const pIos = await ctxIos.newPage();
  const iosErrs = [];
  pIos.on("pageerror", e => iosErrs.push(e.message));
  await pIos.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await pIos.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await pIos.route(/workers\.dev|api\.milesetapp\.com|\/api\//, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (!u.pathname.startsWith("/api/")) return r.fallback();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: USER, profile: PROFILE, activities: ACTS, done: [], food: FOOD, features: {}, strava: {available: false, connected: false}, garmin: {available: false, connected: false}, push: {key: "", devices: 0}, settings: iosSettings}});
    if (m === "PUT" && u.pathname === "/api/settings"){ const body = JSON.parse(r.request().postData() || "{}"); iosSettings = {...iosSettings, ...body}; return r.fulfill({json: {ok: true, settings: iosSettings}}); }
    return r.fulfill({json: {ok: true}});
  });
  await pIos.goto(ORIGIN + "/index.html");
  await pIos.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await pIos.waitForSelector("#splash", {state: "hidden", timeout: 15000});
  await pIos.waitForTimeout(500);

  await pIos.locator('[data-act="profile"]').click(); await pIos.waitForTimeout(400);
  await pIos.locator('.pfs [data-act="menu"]').click(); await pIos.waitForTimeout(350);
  await pIos.locator('[data-scr="set-acct"]').first().click(); await pIos.waitForTimeout(350);
  await pIos.locator('[data-scr="set-profile"]').click(); await pIos.waitForTimeout(350);

  await pIos.locator("#pf-food").click();
  await pIos.waitForTimeout(400);
  const offLog = await pIos.evaluate(() => ({log: window.__lnLog.slice(), saved: JSON.parse(localStorage.getItem("hp-iosn-u1") || "{}")}));
  const cancelledMeal = offLog.log.some(x => x.op === "cancel" && (x.arg.notifications || []).some(n => n.id === 102));
  const scheduledMealOff = offLog.log.some(x => x.op === "schedule" && (x.arg.notifications || []).some(n => n.id === 102));
  t(cancelledMeal && !scheduledMealOff && offLog.saved.mealOn === true, "iOS: turning Show food and fuel off stops meal reminder (id 102) and keeps mealOn saved");

  await pIos.locator("#pf-food").click();
  await pIos.waitForTimeout(400);
  const onLog = await pIos.evaluate(() => window.__lnLog.slice());
  const rescheduledMeal = onLog.some(x => x.op === "schedule" && (x.arg.notifications || []).some(n => n.id === 102));
  t(rescheduledMeal, "iOS: turning Show food and fuel back on schedules meal reminder (id 102) again");
  t(!iosErrs.length, "no page errors in iOS mock flow" + (iosErrs.length ? ": " + iosErrs[0] : ""));
  await ctxIos.close();
} finally {
  await b.close();
  srv.close();
}

// 3. Server askContext check from api/worker.js
const workerSrc = fs.readFileSync(path.join(root, "api", "worker.js"), "utf8").replaceAll("\r\n", "\n");
const part = (start, end) => {
  const i = workerSrc.indexOf(start), j = workerSrc.indexOf(end, i + start.length);
  assert(i >= 0 && j > i, "missing slice: " + start);
  return workerSrc.slice(i, j);
};
const ctxFn = new Function("HP", "NO_AI", "clip", [
  part("const ASK_FAMILY =", "async function askAnything("),
  "return askContext;"
].join("\n"))(HP, new Set(["strava"]), (s, n) => String(s || "").slice(0, n));

const uObj = {name: "Alex Runner", profile: PROFILE, plan: HP.buildPlan(PROFILE, today), acts: ACTS, weights: {}, checkins: {}, dev: {}};
const ctxOn = ctxFn(uObj, {date: today}, {show_food: true});
const ctxOff = ctxFn(uObj, {date: today}, {show_food: false});
t(!!(ctxOn.fuel_target_today && ctxOn.fuel_target_today.calories > 0), "api/worker.js askContext includes fuel_target_today when show_food is on");
t(!("fuel_target_today" in ctxOff), "api/worker.js askContext leaves fuel_target_today out when show_food is false");
t(/show_food/.test(part("const DEFAULT_SETTINGS =", "\n")) && /show_food/.test(part('if (M === "PUT" && path === "/api/settings")', "if (M === \"POST\" && path === \"/api/onboarding\")")),
  "api/worker.js defaults show_food:true and saves boolean show_food in PUT /api/settings");
t(/askContext\(noStrava\(U0, L\.date\), L, st\)/.test(workerSrc), "api/worker.js askAnything passes member settings to askContext");

console.log(bad ? bad + " hide-food check(s) failed" : "hide-food: all checks pass");
process.exit(bad ? 1 : 0);
