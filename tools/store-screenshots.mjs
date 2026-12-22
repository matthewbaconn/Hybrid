#!/usr/bin/env node
// Generates 1024x1024 opaque App Store icon (RGB, no alpha) and 6 framed App Store marketing
// screenshots at 1320x2868 (6.9") and 1290x2796 (6.7") using the real app UI & Alex Reviewer data.
// Usage: node tools/store-screenshots.mjs

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outRoot = path.join(root, "store-assets");
const dir69 = path.join(outRoot, "screenshots", "6.9");
const dir67 = path.join(outRoot, "screenshots", "6.7");
fs.mkdirSync(dir69, { recursive: true });
fs.mkdirSync(dir67, { recursive: true });

/* ---------- Pure-Node 24-bit RGB PNG encoder (colorType = 2, zero transparency) ---------- */
function crc32(buf){
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++){
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data){
  const t = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodeRgbPng(width, height, rgba){
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++){
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x++){
      const s = (y * width + x) * 4;
      const d = rowStart + 1 + x * 3;
      raw[d] = rgba[s];
      raw[d + 1] = rgba[s + 1];
      raw[d + 2] = rgba[s + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 2;  // colorType 2 = RGB (no alpha channel)
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

/* ---------- Demo account fixtures (matches tools/seed-app-review.mjs, using local calendar dates) ---------- */
const dayOffset = n => {
  const d = new Date(); d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const TODAY = dayOffset(0);
const dow = (new Date(TODAY + "T12:00:00Z").getUTCDay() + 6) % 7;
const WEEK_START = dayOffset(-dow);
// Ensure "today" inside the screenshot has both a run AND a strength lift so Screen 2 pops
const TODAY_IDX = (new Date(TODAY + "T12:00:00Z").getUTCDay() + 6) % 7;
const LIFT_DAY = TODAY_IDX;
const LONG_DAY = (TODAY_IDX + 3) % 7;

const PROFILE = {
  name: "Alex",
  goal: "half",
  raceDate: dayOffset(56),
  raceName: "City Half Marathon",
  fitLevel: "regular",
  weeklyMiles: 28,
  lifts: 3,
  liftDays: 3,
  days: [0, 1, 2, 3, 4, 5, 6],
  longDay: LONG_DAY,
  liftOn: [LIFT_DAY, (LIFT_DAY + 2) % 7, (LIFT_DAY + 4) % 7],
  heightIn: 70,
  weight: 168,
  age: 30,
  sex: "m",
  daily: "some",
  bodyGoal: "maintain",
  start: WEEK_START,
  built: dayOffset(-7),
  pv: 1
};

const ACTS = [
  { id: "rv_act_5", source: "garmin", ext_id: "gm_5", date: dayOffset(-1), type: "run", name: "Morning Tempo Run", mi: 6.2, minutes: 51, cal: 640, avg_hr: 162, max_hr: 179, sport: "Running", laps: [{ mi: 1, sec: 515, hr: 148 }, { mi: 2, sec: 482, hr: 159 }, { mi: 3, sec: 470, hr: 165 }, { mi: 4, sec: 475, hr: 168 }, { mi: 5, sec: 478, hr: 170 }, { mi: 6, sec: 510, hr: 158 }] },
  { id: "rv_act_4", source: "apple", ext_id: "hk_4", date: dayOffset(-2), type: "lift", name: "Upper Body Strength", mi: 0, minutes: 45, cal: 310, avg_hr: 116, max_hr: 142, sport: "Strength" },
  { id: "rv_act_3", source: "garmin", ext_id: "gm_3", date: dayOffset(-3), type: "run", name: "Threshold Intervals", mi: 6.0, minutes: 48, cal: 610, avg_hr: 160, max_hr: 181, sport: "Running" },
  { id: "rv_act_2", source: "apple", ext_id: "hk_2", date: dayOffset(-4), type: "lift", name: "Lower Body Strength", mi: 0, minutes: 50, cal: 350, avg_hr: 121, max_hr: 148, sport: "Strength" },
  { id: "rv_act_1", source: "garmin", ext_id: "gm_1", date: dayOffset(-5), type: "run", name: "Easy Aerobic Run", mi: 4.5, minutes: 41, cal: 460, avg_hr: 142, max_hr: 155, sport: "Running" },
  { id: "rv_act_0", source: "garmin", ext_id: "gm_0", date: TODAY, type: "run", name: "Morning Easy 4 mi", mi: 4.0, minutes: 37, cal: 430, avg_hr: 144, max_hr: 157, sport: "Running" }
];

const MEALS_TODAY = [
  { id: "f1", date: TODAY, meal: "Breakfast", name: "Greek yogurt bowl, berries & granola", cal: 460, protein: 34, carbs: 54, fat: 11 },
  { id: "f2", date: TODAY, meal: "Lunch", name: "Grilled salmon, sweet potato & greens", cal: 685, protein: 46, carbs: 62, fat: 26 },
  { id: "f3", date: TODAY, meal: "Snack", name: "Banana & whey protein shake", cal: 290, protein: 28, carbs: 38, fat: 3 }
];

const ME_PAYLOAD = {
  user: {
    id: "appreview_demo_001", email: "reviewer@milesetapp.com", name: "Alex Reviewer", terms_at: dayOffset(-10) + "T12:00:00Z",
    plan: "paid", source: "apple", expires_at: dayOffset(30) + "T00:00:00Z", trial: false, paywall: false
  },
  profile: PROFILE,
  done: [dayOffset(-5) + "-0", dayOffset(-4) + "-0", dayOffset(-3) + "-0", dayOffset(-2) + "-0", dayOffset(-1) + "-0"],
  food: MEALS_TODAY,
  checkins: [
    { date: dayOffset(-1), sleep_h: 7.7, sleep_q: 4, soreness: 2, energy: 4, stress: 2 },
    { date: TODAY, sleep_h: 8.1, sleep_q: 5, soreness: 1, energy: 5, stress: 2 }
  ],
  weights: [{ date: dayOffset(-2), lb: 168.4 }, { date: TODAY, lb: 168.0 }],
  activities: ACTS,
  health_daily: [
    { date: dayOffset(-1), sleep_h: 7.7, rhr: 51, hrv: 64, steps: 10840, active_cal: 610, source: "apple" },
    { date: TODAY, sleep_h: 8.1, rhr: 49, hrv: 71, steps: 8420, active_cal: 430, source: "apple" }
  ],
  reviews: {
    rv_act_5: {
      headline: "Controlled tempo finish right on target",
      meaning: "Heart rate stayed steady through mile 5 while pace dropped cleanly by 18 sec/mi.",
      next: "Keep tomorrow easy and load 65g carbs tonight for leg strength.",
      metrics: [["Pace", "8:13 /mi"], ["Avg HR", "162 bpm"], ["Burned", "640 cal"]]
    }
  },
  garmin: { available: true, connected: true, last_push: TODAY + "T06:30:00Z", workouts: 6 },
  strava: { available: true, connected: false, full: true },
  devices: [
    { id: "whoop", name: "WHOOP", available: true, connected: true, brings: "Recovery, sleep & HRV", last_sync: TODAY + "T07:02:00Z" },
    { id: "oura", name: "Oura", available: true, connected: false, brings: "Sleep, readiness, resting heart rate and HRV" }
  ],
  settings: { tz: "America/New_York", units: "imperial", onb: { s: "first", done: dayOffset(-5) } },
  ai: { on: true, asked: true, needs: false, available: true },
  photo_quota: { used: 0, limit: 3, remaining: 3, unlimited: true },
  entitlement: { tier: "paid", active: true, paid: true, source: "apple", expires_at: dayOffset(30) + "T00:00:00Z", trial: false, paywall: false },
  features: { rename: true, ai: true, fuel: true }
};

/* ---------- Clean plate photo SVG -> JPEG/PNG data URI rendered inside Chromium ---------- */
const MEAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 720 480">
  <defs>
    <radialGradient id="bg" cx="50%" cy="45%" r="70%"><stop offset="0%" stop-color="#2a2422"/><stop offset="100%" stop-color="#111216"/></radialGradient>
    <radialGradient id="plate" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#f7f7f5"/><stop offset="85%" stop-color="#dedee2"/><stop offset="100%" stop-color="#bdbdc4"/></radialGradient>
    <linearGradient id="salmon" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e77e66"/><stop offset="100%" stop-color="#c44f38"/></linearGradient>
  </defs>
  <rect width="720" height="480" fill="url(#bg)"/>
  <ellipse cx="360" cy="245" rx="220" ry="205" fill="#000" opacity=".45"/>
  <circle cx="360" cy="240" r="206" fill="url(#plate)"/>
  <circle cx="360" cy="240" r="172" fill="none" stroke="#c8c8cf" stroke-width="2"/>
  <path d="M225 185 C255 135 340 135 365 185 C390 235 320 275 245 255 Z" fill="url(#salmon)"/>
  <path d="M242 180 L345 198 M248 205 L340 222 M255 230 L328 244" stroke="#f6b6a5" stroke-width="4" stroke-linecap="round" opacity=".65"/>
  <circle cx="430" cy="185" r="56" fill="#d88038"/>
  <circle cx="412" cy="172" r="24" fill="#ea9b52"/>
  <circle cx="448" cy="202" r="22" fill="#c76d29"/>
  <path d="M265 280 C315 260 400 265 445 315 C420 365 305 370 250 325 Z" fill="#46784f"/>
  <circle cx="315" cy="310" r="18" fill="#5e9667"/><circle cx="360" cy="322" r="20" fill="#3a6842"/><circle cx="395" cy="304" r="16" fill="#639a6c"/>
  <rect x="335" y="135" width="48" height="16" rx="8" fill="#e9d27d"/>
</svg>`;
const MEAL_DATA_URI = "data:image/svg+xml;base64," + Buffer.from(MEAL_SVG).toString("base64");

/* ---------- MIME types & Local Server ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2"
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const p = decodeURIComponent(url.pathname);
  if (p === "/api/me"){
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(ME_PAYLOAD));
  }
  if (p.startsWith("/api/")){
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, notifications: [] }));
  }
  const rel = p === "/" ? "index.html" : p.replace(/^\/+/, "");
  let full = path.join(root, rel);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()){
    const homeFallback = path.join(root, "home", rel);
    if (fs.existsSync(homeFallback) && !fs.statSync(homeFallback).isDirectory()) full = homeFallback;
    else { res.writeHead(404); return res.end(); }
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const fontSansB64 = fs.readFileSync(path.join(root, "home/fonts/instrument-sans.woff2")).toString("base64");
const fontNumB64 = fs.readFileSync(path.join(root, "home/fonts/archivo.woff2")).toString("base64");

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

/* ---------- 1. Export 1024x1024 Non-Alpha RGB App Store Icon ---------- */
{
  const iconB64 = fs.readFileSync(path.join(root, "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")).toString("base64");
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  const rgba = await page.evaluate(async b64 => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 1024;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0A0B0F";
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.drawImage(img, 0, 0, 1024, 1024);
    return Array.from(ctx.getImageData(0, 0, 1024, 1024).data);
  }, iconB64);
  await page.close();
  const iconPng = encodeRgbPng(1024, 1024, Uint8Array.from(rgba));
  fs.writeFileSync(path.join(outRoot, "AppStoreIcon-1024.png"), iconPng);
  console.log("ok   store-assets/AppStoreIcon-1024.png exported (" + iconPng.length + " bytes, colorType=2 RGB no-alpha)");
}

/* ---------- 2. Capture 6 Live App Screens at Phone Resolution ---------- */
// Generate crisp JPEG data URL of the salmon/sweet-potato/greens plate so shrinkDataUrl() accepts it
const prepPage = await browser.newPage({ viewport: { width: 720, height: 480 } });
await prepPage.setContent(`<img id="p" src="${MEAL_DATA_URI}" width="720" height="480">`);
const mealJpegUrl = await prepPage.evaluate(async () => {
  const img = document.getElementById("p"); await img.decode();
  const c = document.createElement("canvas"); c.width = 720; c.height = 480;
  c.getContext("2d").drawImage(img, 0, 0);
  return c.toDataURL("image/jpeg", 0.9);
});
await prepPage.close();

const appCtx = await browser.newContext({ viewport: { width: 393, height: 804 }, deviceScaleFactor: 3, colorScheme: "dark" });
const appPage = await appCtx.newPage();

await appPage.addInitScript(({ hkConnected, hkSync, mealUrl }) => {
  localStorage.setItem("hp-token", "demo_store_token");
  localStorage.setItem("hy-theme", "dark");
  localStorage.setItem("hy-food-ai-consent", "1");
  localStorage.setItem("hp-hk-appreview_demo_001", JSON.stringify({ available: true, connected: hkConnected, last_sync: hkSync, nutrition_write: true }));
  localStorage.setItem("hy-new", "9999");
  localStorage.setItem("hy-nask", String(Date.now()));
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => "ios",
    Plugins: {
      Camera: {
        getPhoto: async () => ({ dataUrl: mealUrl, format: "jpeg" })
      },
      MilesetHealthKit: {
        isAvailable: async () => ({ available: true }),
        syncData: async () => ({ workouts: [], daily: [] }),
        requestAuthorization: async () => ({ authorized: true }),
        enableBackgroundDelivery: async () => ({ enabled: true })
      },
      MilesetStoreKit: {
        getProducts: async () => ({ products: [{ id: "mileset_monthly", displayPrice: "$12.99" }, { id: "mileset_yearly", displayPrice: "$79.99" }] })
      },
      Haptics: { impact: async () => {}, notification: async () => {} },
      LocalNotifications: { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }), getPending: async () => ({ notifications: [] }), schedule: async () => ({}) }
    }
  };
}, { hkConnected: true, hkSync: TODAY + "T07:10:00Z", mealUrl: mealJpegUrl });

await appPage.route(/^(https:\/\/fonts\.|https:\/\/connect\.facebook|https:\/\/www\.clarity)/, r => r.abort());
await appPage.route(/hybrid-api\.hybridapp\.workers\.dev/, route => {
  const pathOnly = new URL(route.request().url()).pathname;
  if (pathOnly === "/api/me") return route.fulfill({ json: ME_PAYLOAD });
  if (pathOnly === "/api/food/analyze"){
    return route.fulfill({
      json: {
        items: [
          { name: "6 oz grilled Atlantic salmon", cal: 350, protein: 38, carbs: 0, fat: 21 },
          { name: "1 medium roasted sweet potato", cal: 165, protein: 3, carbs: 38, fat: 0 },
          { name: "2 cups sautéed mixed greens", cal: 170, protein: 5, carbs: 14, fat: 5 }
        ],
        note: "Estimated from grilled fillet and medium sweet potato."
      }
    });
  }
  return route.fulfill({ json: { ok: true } });
});

async function clearModals(){
  for (let i = 0; i < 3; i++){
    const back = appPage.locator(".back, #onb [data-act='onbx']");
    if (await back.count()){
      await appPage.keyboard.press("Escape").catch(() => {});
      await appPage.waitForTimeout(200);
    }
  }
}

await appPage.goto(baseUrl + "/#today", { waitUntil: "domcontentloaded" });
await appPage.waitForSelector('[data-tab="today"]', { timeout: 10000 });
await appPage.waitForTimeout(700);
await clearModals();

const SCREENS = [];

// 02. Today run + lift
await appPage.click('[data-tab="today"]');
await appPage.waitForTimeout(450);
const shot02 = (await appPage.screenshot({ type: "png" })).toString("base64");
console.log("ok   captured screen 2 (today)");

// 03. Nutrition targets that change with training
await appPage.click('[data-tab="food"]');
await appPage.waitForTimeout(450);
const shot03 = (await appPage.screenshot({ type: "png" })).toString("base64");
console.log("ok   captured screen 3 (nutrition)");

// 01. Food photo estimate flow
await appPage.click('[data-act="faddopen"]');
await appPage.waitForTimeout(350);
await appPage.click('[data-act="nativephoto"]');
await appPage.waitForTimeout(700);
const shot01 = (await appPage.screenshot({ type: "png" })).toString("base64");
console.log("ok   captured screen 1 (food photo)");
await clearModals();

// 04. Apple Health / Garmin / WHOOP connections
await appPage.click('[data-act="profile"]'); await appPage.click('.pfs [data-act="menu"]');
await appPage.waitForTimeout(350);
await appPage.click('[data-act="go"][data-scr="set-watch"]');
await appPage.waitForTimeout(450);
const shot04 = (await appPage.screenshot({ type: "png" })).toString("base64");
console.log("ok   captured screen 4 (devices)");

// 05. Weekly plan view
await appPage.click('[data-tab="plan"]');
await appPage.waitForTimeout(450);
const shot05 = (await appPage.screenshot({ type: "png" })).toString("base64");
console.log("ok   captured screen 5 (plan)");

// 06. Workout recap (via #recap=<id> deep-link on load)
await appPage.goto(baseUrl + "/#recap=rv_act_5", { waitUntil: "domcontentloaded" });
await appPage.waitForSelector('.rc-hero', { timeout: 10000 });
await appPage.waitForTimeout(500);
const shot06 = (await appPage.screenshot({ type: "png" })).toString("base64");
console.log("ok   captured screen 6 (recap)");

SCREENS.push(
  { file: "01-food-photo.png", kicker: "MEAL PHOTO AI", headline: "Snap a meal.\nGet your macros.", sub: "Point, confirm portions, and save straight to your daily log.", shot: shot01 },
  { file: "02-today-run-lift.png", kicker: "HYBRID TRAINING", headline: "Running and lifting,\none plan.", sub: "Leg days stay away from long runs, with a readiness score each morning.", shot: shot02 },
  { file: "03-nutrition-targets.png", kicker: "ADAPTIVE FUELING", headline: "Macros that move\nwith your miles.", sub: "Calories and carbs scale up automatically on hard training days.", shot: shot03 },
  { file: "04-devices.png", kicker: "AUTO SYNC", headline: "Apple Health, Garmin\n& WHOOP together.", sub: "One copy of each workout, with sleep & HRV in your readiness score.", shot: shot04 },
  { file: "05-weekly-plan.png", kicker: "WEEK AT A GLANCE", headline: "Your entire week,\nbalanced cleanly.", sub: "Swap workouts anytime without breaking your build to race day.", shot: shot05 },
  { file: "06-workout-recap.png", kicker: "WORKOUT RECAP", headline: "Every run and lift,\nrecapped clearly.", sub: "Pacing, heart rate zones, and coaching notes — ready to share.", shot: shot06 }
);

await appCtx.close();

/* ---------- 3. Render Framed App Store Marketing Images (6.9" and 6.7") ---------- */
const framePage = await browser.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });

async function renderFramed(targetDir, width, height, item){
  await framePage.setViewportSize({ width, height });
  const padX = Math.round(width * 0.085);
  const topPad = Math.round(height * 0.055);
  const phoneW = Math.round(width * 0.80);
  const phoneH = Math.round(phoneW * (852 / 393));
  const bezel = Math.round(width * 0.018);
  const radius = Math.round(width * 0.115);
  const innerRadius = radius - bezel;

  await framePage.setContent(`<!doctype html>
<html>
<head>
<style>
@font-face{font-family:"Instrument Sans";src:url("data:font/woff2;base64,${fontSansB64}") format("woff2");font-weight:400 700}
@font-face{font-family:"Archivo";src:url("data:font/woff2;base64,${fontNumB64}") format("woff2");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${width}px;height:${height}px;overflow:hidden;background:#0A0B0F;color:#F5F6FA;font-family:"Instrument Sans",system-ui,-apple-system,sans-serif}
.canvas{
  width:100%;height:100%;position:relative;display:flex;flex-direction:column;align-items:center;
  padding:${topPad}px ${padX}px 0;
  background:radial-gradient(85% 42% at 50% 0%, rgba(190,56,62,0.28) 0%, rgba(128,0,0,0.12) 45%, #0A0B0F 85%), #0A0B0F;
}
.kicker{
  font-size:${Math.round(width * 0.022)}px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;
  color:#E8545A;margin-bottom:${Math.round(height * 0.012)}px;text-align:center;
}
h1{
  font-size:${Math.round(width * 0.072)}px;line-height:1.03;font-weight:700;letter-spacing:-.035em;
  text-align:center;white-space:pre-line;color:#F5F6FA;margin-bottom:${Math.round(height * 0.016)}px;
}
.sub{
  font-size:${Math.round(width * 0.031)}px;line-height:1.38;font-weight:500;color:#B2B5BF;
  text-align:center;max-width:26em;margin-bottom:${Math.round(height * 0.036)}px;
}
.phone{
  width:${phoneW}px;height:${phoneH}px;position:relative;flex:none;
  background:#16171C;border-radius:${radius}px;padding:${bezel}px;
  box-shadow:0 36px 90px rgba(0,0,0,.78), 0 0 0 2px rgba(255,255,255,.14), inset 0 0 0 1px rgba(255,255,255,.06);
}
.screen{
  width:100%;height:100%;border-radius:${innerRadius}px;overflow:hidden;position:relative;background:#0A0B0F;
  display:flex;flex-direction:column;
}
.statusbar{
  width:100%;height:${Math.round(phoneW * 0.122)}px;flex:none;z-index:10;
  display:flex;align-items:center;justify-content:space-between;padding:0 ${Math.round(phoneW * 0.078)}px;
  background:#0A0B0F;
  color:#FFFFFF;font-family:system-ui,-apple-system,sans-serif;font-weight:700;font-size:${Math.round(phoneW * 0.038)}px;
}
.screen img.app{width:100%;flex:1;min-height:0;object-fit:cover;object-position:top center;display:block}
.island{
  width:${Math.round(phoneW * 0.28)}px;height:${Math.round(phoneW * 0.072)}px;border-radius:999px;
  background:#000000;border:1px solid rgba(255,255,255,.08);
}
.icons{display:flex;align-items:center;gap:${Math.round(phoneW * 0.015)}px}
.icons svg{height:${Math.round(phoneW * 0.03)}px;width:auto;fill:#FFFFFF}
</style>
</head>
<body>
<div class="canvas">
  <div class="kicker">${item.kicker}</div>
  <h1>${item.headline}</h1>
  <p class="sub">${item.sub}</p>
  <div class="phone">
    <div class="screen">
      <div class="statusbar">
        <span>9:41</span>
        <div class="island"></div>
        <div class="icons">
          <svg viewBox="0 0 18 12"><rect x="0" y="7" width="3" height="5" rx="1"/><rect x="5" y="5" width="3" height="7" rx="1"/><rect x="10" y="2.5" width="3" height="9.5" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
          <svg viewBox="0 0 26 12"><rect x=".75" y=".75" width="21.5" height="10.5" rx="3" fill="none" stroke="#fff" stroke-width="1.5"/><rect x="2.5" y="2.5" width="16.5" height="7" rx="1.5" fill="#fff"/><path d="M23.5 4v4a1.5 1.5 0 0 0 0-4z" fill="#fff"/></svg>
        </div>
      </div>
      <img class="app" src="data:image/png;base64,${item.shot}" alt="">
    </div>
  </div>
</div>
</body>
</html>`, { waitUntil: "load" });
  await framePage.waitForTimeout(80);
  await framePage.screenshot({ path: path.join(targetDir, item.file), type: "png" });
}

for (const item of SCREENS){
  await renderFramed(dir69, 1320, 2868, item);
  await renderFramed(dir67, 1290, 2796, item);
  console.log("ok   rendered 6.9 & 6.7:", item.file);
}

await browser.close();
server.close();
console.log("All App Store assets generated in store-assets/");
