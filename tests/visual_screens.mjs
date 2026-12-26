// Build 5 visual alignment, overflow & sheet scroll-lock verification across iPhone SE (375x667) and iPhone 16 Pro Max (440x956).
// Captures "after" screenshots into docs/build5-shots/after/.
// Run: node tests/visual_screens.mjs

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/package.json")("playwright");

const root = process.cwd();
const out = path.join(root, "docs", "build5-shots", "after");
fs.mkdirSync(out, { recursive: true });

let failed = 0;
function ok(cond, msg){
  console.log((cond ? "ok " : "::error::") + msg);
  if (!cond) failed++;
}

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

function makeMe(stravaWait = null){
  return {
    user: { id: "u5", email: "casey@milesetapp.com", name: "Casey", terms_at: "2027-01-02T00:00:00Z", created: "2027-01-02T00:00:00Z" },
    profile: { name: "Casey", start: today, raceDate: "2027-04-20", goal: "marathon", days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "m", wt: 170, goalWt: 170, age: 30, ht: 70, act: "mod", runDays: [1, 3, 5, 6], liftDays: [2, 4] },
    done: [],
    food: [{ id: "f1", date: today, meal: "Breakfast", name: "Eggs & Oatmeal", cal: 540, protein: 34, carbs: 58, fat: 16 }],
    checkins: [{ date: today, sleep_h: 7.5, sleep_q: 4, energy: 4, soreness: 2, stress: 2 }],
    weights: [{ date: today, lb: 170 }],
    activities: [{
      id: "abcdef1234567890abcd", source: "garmin", ext_id: "g1", date: today, type: "run", name: "Morning Tempo Run",
      mi: 6.2, minutes: 48, cal: 680, avg_hr: 158, max_hr: 174, elev_ft: 245, st: 1, sport: "run",
      laps: [[1609.34, 475], [1609.34, 455], [1609.34, 450]],
      poly: "_{~iF~hbvO`@oB|@{@jA{@rAeAzAkA~AcAvAeAlAeA",
      start_local: today + "T07:00:00", rpe: 7, tag: "workout", note: "Felt strong on the last 2 miles."
    }],
    gear: [],
    strava: { available: true, connected: false },
    strava_full: true,
    strava_wait: stravaWait,
    garmin: { available: true, connected: true, last_push: new Date().toISOString() },
    devices: [],
    reviews: {},
    notes: [],
    settings: { ai: true, units_pref: "mi", tz: "America/New_York", run_time: "07:00" },
    ai: { on: true, asked: true, needs: false, available: true },
    push: { key: null, devices: 0 },
    coach: true,
    owner: false,
    features: { ask: true, rename: true, liftdays: true, rough: true, refreward: false, source: false, ready2: true },
    founding: null,
    entitlement: { tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, paywall: true },
    food_photos: { used: 0, limit: 1, remaining: 1, unlimited: false, limited: true, day: today },
    limits: { limited: true, paywall_enabled: true, auto_adjust: false, dynamic_fuel: true, fuel_extras: false, watch_workouts: false, meal_prep: false, race_search: false, coach_week: { used: 0, limit: 3, remaining: 3, unlimited: false } },
    two_factor: { enabled: false, backup_remaining: 0 },
    healthkit: { last_sync: null }, health: [], sleep: { pref: null, sources: [] }, lifts: [], mealplan: null, crews: [], health_link: { on: false }
  };
}

async function checkNoOverflow(p, label){
  await p.waitForTimeout(340);
  await p.waitForFunction(() => !document.querySelector(".nav-old"), null, { timeout: 5000 });   // the page before slides away under this one
  const res = await p.evaluate(() => {
    const docOver = document.documentElement.scrollWidth > window.innerWidth + 1;
    const bad = [];
    for (const card of document.querySelectorAll(".card, .scards, #authform")){
      const cr = card.getBoundingClientRect();
      if (cr.width < 10) continue;
      if (cr.right > window.innerWidth + 1.5 || cr.left < -1.5){
        bad.push(`container ${card.className} edges [${cr.left.toFixed(1)}, ${cr.right.toFixed(1)}] > viewport ${window.innerWidth}`);
      }
      for (const el of card.querySelectorAll("input, select, button, .btn")){
        if (el.closest(".strip-track, .afilt")) continue;   // inside intentional horizontal overflow-hidden/scrollable track
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > cr.right + 2 || r.left < cr.left - 2){
          bad.push(`${el.tagName}.${el.className} [${r.left.toFixed(1)}..${r.right.toFixed(1)}] exceeds card [${cr.left.toFixed(1)}..${cr.right.toFixed(1)}]`);
        }
      }
    }
    return { docOver, sw: document.documentElement.scrollWidth, iw: window.innerWidth, bad };
  });
  ok(!res.docOver && res.bad.length === 0, `${label}: zero horizontal overflow (${res.sw}/${res.iw})` + (res.bad.length ? " -> " + res.bad.join("; ") : ""));
}

const SIZES = [
  { name: "se", vp: { width: 375, height: 667 } },
  { name: "promax", vp: { width: 440, height: 956 } }
];

const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
try {
  for (const sz of SIZES){
    const ctx = await browser.newContext({ viewport: sz.vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    let emptyActs = false, waited = false;
    await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
    await ctx.route(/^https:\/\/hybrid-api\.hybridapp\.workers\.dev\//, async r => {
      const u = new URL(r.request().url()).pathname;
      if (u === "/api/me"){
        const m = makeMe(waited ? { position: 1, open: false } : null);
        if (emptyActs) m.activities = [];
        return r.fulfill({ json: m });
      }
      if (u === "/api/auth/google/config") return r.fulfill({ json: { client_id: "mock-web.apps.googleusercontent.com", ios_client_id: "mock-ios.apps.googleusercontent.com" } });
      if (u === "/api/strava/start"){ waited = true; return r.fulfill({ json: { waitlist: { position: 1, open: false } } }); }
      if (/^\/api\/activity\/[^/]+\/track$/.test(u)) return r.fulfill({ json: { stats: { cad: 176, cadx: 188 } } });   // what else the watch sent
      if (u === "/api/founding") return r.fulfill({ json: { left: 42, max: 100 } });
      if (u === "/api/ask") return r.fulfill({ json: { answer: "Keep today's tempo steady.", actions: [] } });
      return r.fulfill({ json: { ok: true } });
    });

    const p = await ctx.newPage();
    await p.addInitScript(() => {
      window.__kbCalls = [];
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Keyboard: {
            setAccessoryBarVisible: async o => { window.__kbCalls.push(["acc", o]); },
            setStyle: async o => { window.__kbCalls.push(["style", o]); },
            setResizeMode: async o => { window.__kbCalls.push(["resize", o]); }
          },
          StatusBar: { setStyle: async () => {} },
          Haptics: { impact: async () => {}, notification: async () => {} },
          MilesetAppleAuth: { authorize: async () => ({ cancelled: true }) },
          MilesetGoogleAuth: { authorize: async () => ({ cancelled: true }) },
          MilesetStoreKit: { getProducts: async () => ({ products: [] }), addListener: () => {} },
          MilesetHealthKit: { isAvailable: async () => ({ available: true }), addListener: () => {} }
        }
      };
    });

    // Signed-out auth screens
    await p.goto(BASE);
    await p.waitForSelector('[data-act="authlogin"]', { timeout: 8000 });
    await checkNoOverflow(p, `${sz.name} welcome`);

    await p.click('[data-act="authlogin"]');
    await p.waitForSelector(".googlebtn");
    await p.waitForTimeout(200);
    await checkNoOverflow(p, `${sz.name} login`);

    // Verify Apple & Google buttons have equal width/height/font
    const soc = await p.evaluate(() => {
      const a = document.querySelector(".applebtn")?.getBoundingClientRect();
      const g = document.querySelector(".googlebtn")?.getBoundingClientRect();
      const kb = window.__kbCalls;
      return { a, g, kb };
    });
    ok(soc.a && soc.g && Math.abs(soc.a.width - soc.g.width) < 1 && Math.abs(soc.a.height - soc.g.height) < 1 && soc.g.top > soc.a.top,
      `${sz.name} login: Apple & Google buttons equal size (${soc.a?.width}x${soc.a?.height}) and stacked cleanly`);
    ok(soc.kb.some(([k, v]) => k === "acc" && v.isVisible === false) && soc.kb.some(([k, v]) => k === "style" && v.style === "DARK"),
      `${sz.name}: Keyboard plugin dark style & accessory bar disabled`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "login-after.png") });

    await p.click('[data-act="authsignup"]');
    await p.waitForSelector("#pw-str");
    await p.waitForTimeout(200);
    await checkNoOverflow(p, `${sz.name} signup`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "signup-after.png") });

    // Signed-in screens
    await p.evaluate(() => { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hp-onb-v1-u5", "1"); });
    await p.reload();
    await p.waitForSelector(".tdy", { timeout: 10000 });
    await p.waitForTimeout(1600);
    await checkNoOverflow(p, `${sz.name} today`);

    // Post-workout sheet auto-opened or open via Activities -> Edit
    if (!(await p.$(".apls"))){
      await p.click('[data-tab="activities"]');
      await p.waitForSelector('[data-act="aopen"]');
      await p.click('[data-act="aopen"]');
      await p.waitForSelector('[data-act="aedit"]');
      await p.click('[data-act="aedit"]');
    }
    await p.waitForSelector(".apls");
    await checkNoOverflow(p, `${sz.name} post-workout sheet`);
    // Dec 22: the sheet keeps Share and the main numbers; cadence, elevation and splits are on the workout's own page
    const sheetTxt = await p.innerText(".apls");
    ok(await p.locator('.apls [data-act="aplshare"]').count() >= 1 && /6\.2/.test(sheetTxt) && /48/.test(sheetTxt), `${sz.name} post-workout sheet: Share button, distance and time present`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "post-workout-after.png") });
    await p.click('[data-act="close"]');
    await p.waitForTimeout(220);

    // the workout's own page: every number the watch sent
    await p.click('[data-tab="activities"]');
    await p.click('[data-act="actopen"]');
    await p.waitForSelector('[data-act="aedit"]');
    await checkNoOverflow(p, `${sz.name} workout page`);
    const page = await p.innerText("#app");
    ok(/Elevation/i.test(page) && /Splits/i.test(page), `${sz.name} workout page: elevation and splits present`);
    await p.click('text=More details');
    ok(await p.waitForFunction(() => /176 spm/.test(document.querySelector("#app").innerText), null, { timeout: 5000 }).then(() => true, () => false), `${sz.name} workout page: More details shows the cadence the watch sent`);
    await p.click('[data-act="actback"]');

    // Today screenshot (after closing post-workout sheet)
    await p.click('[data-tab="today"]');
    await p.waitForSelector(".tdy");
    await p.waitForTimeout(250);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "today-after.png") });

    // Sheet scroll lock test (4b)
    await p.evaluate(() => window.scrollTo(0, 120));
    const yBefore = await p.evaluate(() => window.scrollY);
    await p.click("#askbar");
    await p.waitForSelector(".sheet.asks");
    await checkNoOverflow(p, `${sz.name} coach sheet`);
    const lockOk = await p.evaluate(() => {
      const log = document.querySelector(".ask-log");
      if (log) log.scrollTop = 40;
      const locked = document.documentElement.classList.contains("sheet-open");
      const z = Number(getComputedStyle(document.querySelector(".back")).zIndex || 0);
      return { locked, z };
    });
    ok(lockOk.locked && lockOk.z >= 100, `${sz.name} coach sheet: background scroll locked cleanly & z-index=${lockOk.z}`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "coach-after.png") });
    await p.click('[data-act="askclose"]');
    await p.waitForTimeout(260);
    const yAfter = await p.evaluate(() => window.scrollY);
    ok(Math.abs(yAfter - yBefore) <= 2, `${sz.name} sheet close restores exact background scroll (${yAfter} vs ${yBefore})`);

    // Plan, Food, Progress (Training + Recovery)
    for (const tb of ["plan", "food", "training"]){
      await p.click(`[data-tab="${tb}"]`);
      await p.waitForTimeout(250);
      await checkNoOverflow(p, `${sz.name} tab=${tb}`);
    }
    await p.click('[data-tab="training"]');
    await p.waitForSelector('[data-act="paseg"][data-tab2="recovery"]');
    await p.click('[data-act="paseg"][data-tab2="recovery"]');
    await p.waitForTimeout(200);
    await checkNoOverflow(p, `${sz.name} tab=recovery`);

    // Paywall / Settings checks
    await p.click('[data-act="profile"]'); await p.click('.pfs [data-act="menu"]');
    await p.waitForSelector('[data-act="go"][data-scr="set-train"]');
    await checkNoOverflow(p, `${sz.name} settings`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "settings-after.png") });

    // Settings -> Coaching and training -> Running / Workout time screen (verifying 7:00 AM box fix!)
    await p.click('[data-act="go"][data-scr="set-train"]');
    await p.waitForSelector('[data-act="go"][data-scr="set-run"]');
    await checkNoOverflow(p, `${sz.name} set-train`);
    await p.click('[data-act="go"][data-scr="set-run"]');
    await p.waitForSelector('input[type="time"]');
    await p.waitForTimeout(200);
    await checkNoOverflow(p, `${sz.name} workout time (set-run)`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "workout-time-after.png") });

    // Settings -> Account -> 2FA screen & Delete Account
    await p.click('[data-act="back"]');
    await p.waitForSelector('[data-act="back"]');
    await p.click('[data-act="back"]');
    await p.waitForSelector('[data-act="go"][data-scr="set-acct"]');
    await p.click('[data-act="go"][data-scr="set-acct"]');
    await p.waitForSelector('[data-act="go"][data-scr="set-2fa"]');
    await checkNoOverflow(p, `${sz.name} set-acct`);
    await p.click('[data-act="go"][data-scr="set-2fa"]');
    await p.waitForSelector('[data-act="tfasetup"]');
    await checkNoOverflow(p, `${sz.name} set-2fa`);
    await p.click('[data-act="back"]');
    await p.waitForSelector('[data-act="go"][data-scr="set-account"]');
    await p.click('[data-act="go"][data-scr="set-account"]');
    await p.waitForSelector('[data-act="delacct"]');
    await checkNoOverflow(p, `${sz.name} delete account`);

    // Strava waitlist card on empty Activities (Section 2)
    emptyActs = true;
    await p.reload();
    await p.waitForSelector(".tabbar");
    await p.waitForTimeout(300);
    await p.click('[data-tab="activities"]');
    await p.waitForSelector(".stv-wait");
    const card1 = (await p.locator(".stv-wait").innerText()).trim();
    ok(/Strava is at capacity for now\./.test(card1) && /Join waitlist/.test(card1) && !/Garmin|Today tab/i.test(card1),
      `${sz.name} activities Strava card concise: "${card1.replace(/\s+/g, " ")}"`);
    await checkNoOverflow(p, `${sz.name} activities waitlist`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "activities-after.png") });
    await p.click('.stv-wait [data-act="stconnect"]');
    await p.waitForFunction(() => /You're on the list/.test(document.querySelector(".stv-wait")?.innerText || ""));
    const card2 = (await p.locator(".stv-wait").innerText()).trim();
    ok(card2 === "You're on the list. We'll let you know.", `${sz.name} activities waitlist joined: "${card2}"`);
    if (sz.name === "promax") await p.screenshot({ path: path.join(out, "activities-wait-after.png") });

    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

console.log(failed ? failed + " FAILED" : "ALL VISUAL SCREEN TESTS PASSED");
process.exit(failed ? 1 : 0);
