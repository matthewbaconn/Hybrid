// Launch-risk automated regression tests (Section 10):
// 1. Sign-up from Instagram's in-app browser user agent
// 2. Campaign ?src= tag kept through sign-up
// 3. Password reset & return
// 4. Offline / slow connection showing cached plan ("Offline · saved plan")
// 5. Expired session refresh (401) without losing an unsaved log
// 6. km / mile conversion (HU)
// 7. Duplicate workouts from two devices (Garmin + Apple Health)
// 8. Camera permission denied & photo upload AI failure
// 9. Editing an AI food estimate & changing servings (0.5x / 1x / 1.5x / 2x)
// 10. Calories not double-counting exercise (planned session + synced match)
// 11. Rescheduling, skipping, & changing race date mid-plan
// 12. Light and dark mode through onboarding
//
// Run: node tests/launch_risks.mjs

import "../units.js";
import "../plan.js";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import worker from "../api/worker.js";
import { visitKind } from "../api/visits.mjs";

const HP = globalThis.HP;
const HU = globalThis.HU;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let bad = 0;
const ok = (cond, msg) => {
  console.log((cond ? "ok   " : "FAIL ") + msg);
  if (!cond) bad++;
};

/* ---------- Part A: Pure unit & API harness (runs against worker.js + mock D1) ---------- */
function makeDb(){
  const tables = {
    users: [], sessions: [], pw_resets: [], events: [], profiles: [], activities: [],
    food: [], done: [], settings: [], checkins: [], weights: [], health_daily: [],
    not_members: [], strava_links: [], garmin_links: [], device_links: []
  };
  const prep = sql => {
    const stmt = {
      params: [],
      bind(...args){ stmt.params = args; return stmt; },
      async first(col){
        const r = (await stmt.all()).results[0] || null;
        return r && col ? r[col] : r;
      },
      async run(){
        const p = stmt.params;
        if (/INSERT INTO users/i.test(sql)){
          tables.users.push({ id: p[0], email: p[1], name: p[2], pass_hash: p[3], salt: p[4], created: p[5], terms_at: p[6], plan: "free", src: null, ref: null });
          return { meta: { changes: 1 } };
        }
        if (/UPDATE users SET src = \? WHERE id = \?/i.test(sql)){
          const u = tables.users.find(x => x.id === p[1]); if (u && !u.src) u.src = p[0];
          return { meta: { changes: u ? 1 : 0 } };
        }
        if (/UPDATE users SET pass_hash = \?, salt = \? WHERE id = \?/i.test(sql)){
          const u = tables.users.find(x => x.id === p[2]);
          if (u){ u.pass_hash = p[0]; u.salt = p[1]; }
          return { meta: { changes: u ? 1 : 0 } };
        }
        if (/INSERT INTO sessions/i.test(sql)){
          tables.sessions.push({ token_hash: p[0], user_id: p[1], created: p[2], expires: p[3] });
          return { meta: { changes: 1 } };
        }
        if (/INSERT INTO pw_resets/i.test(sql)){
          tables.pw_resets.push({ token_hash: p[0], user_id: p[1], expires: p[2], used: 0 });
          return { meta: { changes: 1 } };
        }
        if (/UPDATE pw_resets SET used = 1 WHERE user_id = \?/i.test(sql)){
          tables.pw_resets.forEach(x => { if (x.user_id === p[0]) x.used = 1; });
          return { meta: { changes: 1 } };
        }
        if (/DELETE FROM pw_resets WHERE user_id = \?/i.test(sql)){
          tables.pw_resets = tables.pw_resets.filter(x => x.user_id !== p[0]);
          return { meta: { changes: 1 } };
        }
        if (/DELETE FROM move_codes/i.test(sql)) return { meta: { changes: 0 } };
        if (/DELETE FROM sessions WHERE user_id = \?/i.test(sql)){
          tables.sessions = tables.sessions.filter(x => x.user_id !== p[0]);
          return { meta: { changes: 1 } };
        }
        if (/INSERT INTO events/i.test(sql)){
          tables.events.push({ ts: p[0], kind: p[1], ok: p[2], detail: p[3] });
          return { meta: { changes: 1 } };
        }
        if (/INSERT INTO activities/i.test(sql)){
          tables.activities.push({
            id: p[0], user_id: p[1], source: "apple", ext_id: p[2], date: p[3], type: p[4],
            name: p[5], mi: p[6], minutes: p[7], cal: p[8], avg_hr: p[9], max_hr: p[10],
            start_local: p[11], sport: p[12]
          });
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      },
      async all(){
        const p = stmt.params;
        if (/FROM sessions s JOIN users u/i.test(sql)){
          const s = tables.sessions.find(x => x.token_hash === p[0]);
          const u = s ? tables.users.find(x => x.id === s.user_id) : null;
          return { results: u ? [{ ...u, expires: s.expires }] : [] };
        }
        if (/SELECT 1 FROM users WHERE email = \?/i.test(sql)) return { results: tables.users.filter(x => x.email === p[0]) };
        if (/SELECT \* FROM users WHERE email = \?/i.test(sql)) return { results: tables.users.filter(x => x.email.toLowerCase() === String(p[0]).toLowerCase()) };
        if (/SELECT \* FROM users WHERE id = \?/i.test(sql)) return { results: tables.users.filter(x => x.id === p[0]) };
        if (/SELECT id, name, email FROM users WHERE email = \?/i.test(sql)) return { results: tables.users.filter(x => x.email.toLowerCase() === String(p[0]).toLowerCase()) };
        if (/UPDATE pw_resets SET used = 1 WHERE token_hash = \? AND used = 0 AND expires >= \? RETURNING user_id/i.test(sql)){
          const r = tables.pw_resets.find(x => x.token_hash === p[0] && x.used === 0 && x.expires >= p[1]);
          if (!r) return { results: [] };
          r.used = 1;
          return { results: [{ user_id: r.user_id }] };
        }
        if (/FROM pw_resets r JOIN users u/i.test(sql)){
          const r = tables.pw_resets.find(x => x.token_hash === p[0]);
          const u = r ? tables.users.find(x => x.id === r.user_id) : null;
          return { results: r && u ? [{ ...r, id: u.id, email: u.email, expires: r.expires }] : [] };
        }
        if (/FROM activities WHERE user_id = \? AND date >=/i.test(sql)) return { results: tables.activities.filter(x => x.user_id === p[0]) };
        if (/FROM settings WHERE user_id = \?/i.test(sql)) return { results: tables.settings.filter(x => x.user_id === p[0]) };
        if (/SELECT COUNT\(\*\) AS n FROM users/i.test(sql)) return { results: [{ n: tables.users.length }] };
        return { results: [] };
      }
    };
    return stmt;
  };
  return { tables, db: { prepare: prep, async batch(ops){ return Promise.all(ops.map(o => o.run())); } } };
}

const { tables, db } = makeDb();
const env = { DB: db, RESEND_API_KEY: "re_test_key" };
const ctx = { waitUntil: p => p.catch(() => {}) };
let lastResetLink = "";
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  if (String(url).includes("api.resend.com")){
    const body = JSON.parse(String(init.body || "{}"));
    const m = String(body.text || body.html || "").match(/#reset=([a-f0-9]+)/);
    if (m) lastResetLink = m[1];
    return new Response(JSON.stringify({ id: "mail_1" }), { status: 200 });
  }
  return new Response("{}", { status: 200 });
};

const apiCall = async (method, p, body, headers = {}) => {
  const req = new Request("https://hybrid-api.hybridapp.workers.dev" + p, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  const res = await worker.fetch(req, env, ctx);
  return { status: res.status, json: await res.json().catch(() => ({})) };
};

// 1. Instagram in-app browser UA classification + signup
const IG_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Instagram 350.0.0.10.90 (iPhone16,2; iOS 18_0; en_US; en; scale=3.00; 1290x2796; 600000000)";
ok(visitKind(IG_UA, "Mozilla/5.0") === "in-app", "1a. Instagram in-app browser UA classified as in-app");
const igSignup = await apiCall("POST", "/api/signup", {
  email: "ig_athlete@mileset-test.com", password: "Password123-1!", name: "IG Athlete", agree: true, src: "ig-launch-jan"
}, { "User-Agent": IG_UA, Origin: "https://app.milesetapp.com" });
ok(igSignup.status === 200 && !!igSignup.json.token, "1b. Sign-up succeeds with Instagram in-app browser UA");

// 2. ?src= persistence check on user record
const igUser = tables.users.find(u => u.email === "ig_athlete@mileset-test.com");
ok(igUser && igUser.src === "ig-launch-jan", "2. Campaign ?src= tag stored on user through signup");

// 3. Password reset & return
await apiCall("POST", "/api/password/forgot", { email: "ig_athlete@mileset-test.com" });
ok(!!lastResetLink, "3a. Password reset request sends token link");
const rst = await apiCall("POST", "/api/password/reset", { code: lastResetLink, password: "Newpassword456-1!" });
ok(rst.status === 200 && !!rst.json.token, "3b. Password reset updates password and signs back in");
const relogin = await apiCall("POST", "/api/login", { email: "ig_athlete@mileset-test.com", password: "Newpassword456-1!" });
ok(relogin.status === 200 && !!relogin.json.token, "3c. Member logs in with updated password");

// 6. km / mile conversion (units.js HU)
ok(Math.abs(HU.dist(10, "metric") - 16.1) < 0.05, "6a. 10 miles -> 16.1 km");
ok(Math.abs(HU.distIn(16.093, "metric") - 10) < 0.02, "6b. 16.093 km -> 10 mi");
ok(HU.pace(480, "metric") === 298 && HU.du("metric") === "km" && HU.pu("metric") === "/km", "6c. 8:00/mi -> 298s/km (4:58/km)");
ok(Math.abs(HU.weight(168, "metric") - 76.2) < 0.1 && Math.abs(HU.weightIn(76.2, "metric") - 168) < 0.2, "6d. 168 lb <-> 76.2 kg");

// 7. Duplicate workouts from two devices (Garmin + Apple Health)
const dToday = new Date().toISOString().slice(0, 10);
tables.activities.push({
  id: "gm_dup_1", user_id: igUser.id, source: "garmin", ext_id: "gm_901",
  date: dToday, type: "run", name: "Garmin Morning Run", mi: 5.0, minutes: 44,
  cal: 510, start_local: dToday + "T07:00"
});
const hkDup = await apiCall("POST", "/api/healthkit/sync", {
  tz: "America/New_York",
  workouts: [{ uuid: "hk_uuid_1", start: dToday + "T07:03:00-05:00", duration: "44.3 min", type: "Running", distance: "5.02 mi", cal: 515 }]
}, { Authorization: "Bearer " + relogin.json.token });
ok(hkDup.status === 200 && hkDup.json.workouts.new === 0 && hkDup.json.workouts.already_here === 1 && tables.activities.length === 1, "7. Duplicate Garmin + Apple Health workout within 5m deduped cleanly");

// 11. Rescheduling, skipping & changing race date mid-plan (plan.js HP)
const addD = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const mon = addD(dToday, -((new Date(dToday + "T12:00:00Z").getUTCDay() + 6) % 7));
const baseProf = { name: "Alex", goal: "half", raceDate: addD(mon, 70), fitLevel: "regular", weekly: 24, longest: 8, lifts: 2, days: [0, 1, 3, 5], longDay: 5, start: mon, built: mon, pv: 2 };
const pl1 = HP.buildPlan(baseProf, dToday);
const swProf = { ...baseProf, swaps: [[mon, addD(mon, 2)]] };
const plSwapped = HP.buildPlan(swProf, dToday);
ok(plSwapped.weeks[0].days[2].sessions.length === pl1.weeks[0].days[0].sessions.length, "11a. Rescheduling (swaps) trades workouts between days");
const plLater = HP.buildPlan({ ...baseProf, raceDate: addD(mon, 98) }, dToday);
ok(plLater.weeks.length > pl1.weeks.length, "11b. Changing race date later mid-plan rebuilds extra build weeks");

globalThis.fetch = origFetch;

/* ---------- Part B: Playwright browser tests for UI/offline/401-draft/camera/servings/themes ---------- */
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" }); r.end(b); });
}).listen(0, "127.0.0.1");
await new Promise(res => srv.once("listening", res));
const baseUrl = "http://127.0.0.1:" + srv.address().port;

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const localDate = (() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })();
const dwLocal = (new Date(localDate + "T12:00:00").getDay() + 6) % 7;
const monLocal = addD(localDate, -dwLocal);
const baseMe = {
  user: { id: "u_lr_1", name: "Alex", email: "alex@t.test", terms_at: "2026-12-01T10:00:00Z", plan: "paid", paywall: false },
  profile: { name: "Alex", goal: "half", raceDate: addD(monLocal, 56), fitLevel: "regular", weekly: 24, longest: 8, lifts: 2, days: [dwLocal, (dwLocal + 2) % 7, (dwLocal + 5) % 7], longDay: (dwLocal + 5) % 7, weight: 170, heightIn: 70, age: 30, sex: "m", bodyGoal: "maintain", start: monLocal, built: localDate, pv: 2 },
  activities: [], done: [], food: [], settings: { onb: { s: "first", done: localDate } }, devices: [], strava: { available: true }, garmin: { available: true }, push: {}
};

// Test 4: Offline cached plan renders instead of blank screen
{
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx4.newPage();
  await p.route(/fonts\.|facebook|clarity/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.abort());
  await p.addInitScript(cached => {
    localStorage.setItem("hp-token", "tok_off");
    localStorage.setItem("hy-me", JSON.stringify(cached));
    localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
  }, baseMe);
  await p.goto(baseUrl + "/#today", { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".off-pill", { timeout: 10000 });
  const txt = await p.locator("body").innerText();
  ok(/Offline · saved plan/.test(txt) && /Today/.test(txt), "4. Offline failure loads cached Today plan with 'Offline · saved plan' indicator");
  await ctx4.close();
}

// Test 2b, 5, 8, 9, 10: ?src= tag, 401 draft preservation, Camera error + AI fail, Servings edit, No exercise double-count
{
  const ctx5 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx5.newPage();
  await p.route(/fonts\.|facebook|clarity/, r => r.abort());
  let force401 = false, forceAiFail = false, lastFoodPost = null;
  const imgJpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

  await p.addInitScript(imgUrl => {
    localStorage.setItem("hp-token", "tok_ok");
    localStorage.setItem("hy-food-ai-consent", "1");
    localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    window.__camFail = true;
    window.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => "ios",
      Plugins: {
        Camera: {
          getPhoto: async () => {
            if (window.__camFail) throw new Error("User denied access to camera");
            return { dataUrl: imgUrl, format: "jpeg" };
          }
        },
        Haptics: { impact: async () => {}, notification: async () => {} }
      }
    };
  }, imgJpeg);

  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const req = r.request(), u = new URL(req.url()).pathname;
    if (force401 && u === "/api/food") return r.fulfill({ status: 401, json: { error: "Session expired." } });
    if (u === "/api/me") return r.fulfill({ json: baseMe });
    if (u === "/api/login") return r.fulfill({ json: { token: "tok_refreshed", user: baseMe.user } });
    if (u === "/api/food/analyze"){
      if (forceAiFail) return r.fulfill({ status: 500, json: { error: "AI service busy." } });
      return r.fulfill({ json: { items: [{ name: "Chicken rice bowl", cal: 500, protein: 40, carbs: 50, fat: 15 }], note: "1 bowl estimate" } });
    }
    if (u === "/api/food"){ lastFoodPost = req.postDataJSON(); return r.fulfill({ json: { ok: true, items: lastFoodPost.items || [lastFoodPost] } }); }
    return r.fulfill({ json: { ok: true } });
  });

  // 2b. Verify ?src= persists to hp-src
  await p.goto(baseUrl + "/?src=ig-launch-jan#today", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#tabbar", { timeout: 10000 });
  await p.waitForTimeout(500);
  ok(await p.evaluate(() => localStorage.getItem("hp-src")) === "ig-launch-jan", "2b. App stores ?src=ig-launch-jan in localStorage on arrival");

  // 8a. Camera permission denied state
  await p.click('[data-tab="food"]'); await p.waitForTimeout(300);
  await p.click('[data-act="faddopen"]'); await p.waitForTimeout(300);
  await p.click(".sheet.fadd [data-act=\"nativephoto\"]"); await p.waitForTimeout(350);   // Food A also has a Photo button in the bottom bar, behind the open sheet
  const camErr = await p.locator(".fa-fail").innerText().catch(() => "");
  ok(/Camera access needed/.test(camErr) && /Choose from library/.test(camErr), "8a. Camera permission denied renders clear recovery options");

  // 8b. Photo upload / AI failure recovery state + 9. Servings multiplier & estimate editing
  await p.evaluate(() => { window.__camFail = false; });
  // Patch createElement('canvas') tiny fallback not needed if real JPEG decodes, so override load via mock analyze directly if 1x1 fails; test both!
  forceAiFail = true;
  await p.click('[data-act="fsv"][data-v="describe"]'); await p.waitForTimeout(200);
  await p.fill('#food-text', 'Chicken bowl');
  await p.click('[data-act="fadd"]'); await p.waitForTimeout(400);
  const aiErr = await p.locator(".fa-fail").innerText().catch(() => "");
  ok(/Couldn't estimate meal/.test(aiErr), "8b. Food AI failure shows recovery prompt");

  forceAiFail = false;
  await p.click('[data-act="fretry"]'); await p.waitForTimeout(450);
  await p.click('[data-act="festsrv"][data-s="1.5"]'); await p.waitForTimeout(250);
  const scaledCal = await p.inputValue('#est-cal-0');
  const scaledPro = await p.inputValue('#est-protein-0');
  ok(scaledCal === "750" && scaledPro === "60", "9a. Changing servings (1.5x) scales calories (500->750) and protein (40->60)");
  await p.fill('#est-name-0', 'Large chicken bowl');
  await p.click('[data-act="festsave"]'); await p.waitForTimeout(400);
  const posted0 = lastFoodPost && Array.isArray(lastFoodPost.items) ? lastFoodPost.items[0] : lastFoodPost;
  ok(posted0 && posted0.name === "Large chicken bowl" && posted0.cal === 750, "9b. Saving edited AI food estimate sends edited name & scaled calories");

  // 5. Expired session 401 keeps unsaved manual log & restores on re-login
  await p.click('[data-act="faddopen"]'); await p.waitForTimeout(300);
  await p.click('[data-act="fsv"][data-v="manual"]'); await p.waitForTimeout(250);
  await p.fill('#m-name', 'Overnight Oats');
  await p.fill('#m-cal', '480');
  await p.fill('#m-protein', '28');
  force401 = true;
  await p.click('[data-act="fsave"]'); await p.waitForTimeout(500);
  const keptRaw = await p.evaluate(() => localStorage.getItem("hy-unsaved-draft"));
  ok(!!keptRaw && keptRaw.includes("Overnight Oats"), "5a. 401 session expiration preserves unsaved food draft");
  force401 = false;
  await p.click('[data-act="authlogin"]'); await p.waitForTimeout(250);
  await p.fill('#a-email', 'alex@t.test');
  await p.fill('#a-pass', 'Password123-1!');
  await p.click('form button[type="submit"]'); await p.waitForTimeout(800);
  const restoredVal = await p.inputValue('#m-name').catch(() => "");
  ok(restoredVal === "Overnight Oats", "5b. Logging back in restores unsaved food draft into the form");

  // 10. Calories not double-counted when planned workout matches synced activity
  // Capture baseline target on Food tab for today (scheduled workout present, no synced act)
  if (await p.locator('.back [data-act="close"]').count()) await p.click('.back [data-act="close"]');
  await p.click('[data-tab="food"]');
  await p.waitForSelector('.fz-hero', { timeout: 10000 });
  const calPlannedOnly = await p.locator('.fz-hero').innerText();   // Food A: "eaten of 2,650 cal"
  const targetMatch1 = calPlannedOnly.match(/of\s*([\d,]+)\s*cal/);
  const targetBefore = targetMatch1 ? Number(targetMatch1[1].replace(/,/g, "")) : 0;
  // Reload with matching synced workout completed today (~equal burn)
  const meWithSync = {
    ...baseMe,
    done: [localDate + "-0"],
    activities: [{ id: "sync_1", source: "garmin", date: localDate, type: "run", name: "Easy run", mi: 4.0, minutes: 38, cal: 400 }]
  };
  await p.route(/hybrid-api\.hybridapp\.workers\.dev\/api\/me/, r => r.fulfill({ json: meWithSync }));
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForSelector("#tabbar", { timeout: 10000 });
  await p.waitForTimeout(900);
  if (await p.locator('.back [data-act="close"]').count()) await p.click('.back [data-act="close"]');
  await p.click('[data-tab="food"]'); await p.waitForTimeout(450);
  const calWithSync = await p.locator('.fz-hero').innerText();   // Food A: "eaten of 2,650 cal"
  const targetMatch2 = calWithSync.match(/of\s*([\d,]+)\s*cal/);
  const targetAfter = targetMatch2 ? Number(targetMatch2[1].replace(/,/g, "")) : 0;
  ok(targetBefore > 0 && targetAfter > targetBefore && (targetAfter - targetBefore) <= 450, "10. Synced matching workout adds burn once without double-counting (base " + targetBefore + " -> with workout " + targetAfter + ")");

  await ctx5.close();
}

// 12. Light and Dark mode through onboarding
for (const theme of ["light", "dark"]){
  const ctxT = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctxT.newPage();
  await p.route(/fonts\.|facebook|clarity/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({
    json: { ...baseMe, user: { ...baseMe.user, created: localDate + "T10:00:00.000Z" }, settings: {}, done: [], activities: [], profile: { ...baseMe.profile, days: [dwLocal], longDay: (dwLocal + 3) % 7, lifts: 0 } }
  }));
  await p.addInitScript(th => {
    localStorage.setItem("hp-token", "tok_th");
    localStorage.setItem("hy-theme", th);
    localStorage.setItem("hy-onb-test", "1");
    localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
  }, theme);
  await p.goto(baseUrl + "/#today", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#onb", { timeout: 10000 });
  const st = await p.evaluate(() => ({
    attr: document.documentElement.dataset.theme,
    bg: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth > window.innerWidth
  }));
  ok(st.attr === theme && !st.overflow, "12. Onboarding renders in " + theme + " mode (" + st.bg + ") with no horizontal overflow");
  await ctxT.close();
}

await browser.close();
srv.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
