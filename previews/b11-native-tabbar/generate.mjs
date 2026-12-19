// Generates iPhone simulator preview screenshots (Playwright WebKit, 393x852 @2x) of 3 native iOS tab bar options
// PLUS web app screenshots (non-Capacitor browser) showing the web app is unchanged,
// against claude/build11-final (fallback: current workspace). Preview-only: modifies zero app files.
// Run: node previews/b11-native-tabbar/generate.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const OUT = path.join(ROOT, "previews/b11-native-tabbar/shots");
fs.mkdirSync(OUT, {recursive: true});

async function loadPlaywright(){
  try { return await import("playwright"); } catch(e){}
  const npxRoot = path.join(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
  const msRoot = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (fs.existsSync(npxRoot)){
    const candidates = [];
    for (const dir of fs.readdirSync(npxRoot)){
      const candidate = path.join(npxRoot, dir, "node_modules", "playwright", "index.mjs");
      if (!fs.existsSync(candidate)) continue;
      let hasLocal = false;
      try {
        const bj = JSON.parse(fs.readFileSync(path.join(npxRoot, dir, "node_modules", "playwright-core", "browsers.json"), "utf8"));
        const rev = bj.browsers?.find(b => b.name === "webkit")?.revision;
        if (rev && fs.existsSync(path.join(msRoot, `webkit-${rev}`))) hasLocal = true;
      } catch(e){}
      candidates.push({candidate, hasLocal});
    }
    candidates.sort((a, b) => Number(b.hasLocal) - Number(a.hasLocal));
    if (candidates.length) return await import(pathToFileURL(candidates[0].candidate).href);
  }
  throw new Error("Playwright not found. Run: npm install --no-save playwright");
}

const {webkit} = await loadPlaywright();

// Load files from claude/build11-final when available so previews match the target base branch.
const REF = (() => {
  try { execFileSync("git", ["rev-parse", "--verify", "claude/build11-final"], {cwd: ROOT, stdio: "ignore"}); return "claude/build11-final"; }
  catch(e){ return null; }
})();

const cache = new Map();
function readRepoFile(relPath){
  const clean = relPath.replace(/^\/+/, "");
  if (cache.has(clean)) return cache.get(clean);
  let buf = null;
  if (REF){
    try { buf = execFileSync("git", ["show", `${REF}:${clean}`], {cwd: ROOT, maxBuffer: 20 * 1024 * 1024}); }
    catch(e){ buf = null; }
  }
  if (!buf){
    const abs = path.join(ROOT, clean);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) buf = fs.readFileSync(abs);
  }
  if (buf) cache.set(clean, buf);
  return buf;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2"
};

const PORT = 8765;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || "/").split("?")[0]);
  if (p === "/") p = "/index.html";
  const rel = p.replace(/^\/+/, "");
  const buf = readRepoFile(rel);
  if (!buf){ res.writeHead(404); res.end(); return; }
  res.writeHead(200, {"content-type": TYPES[path.extname(rel)] || "application/octet-stream"});
  res.end(buf);
});
await new Promise(r => srv.listen(PORT, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${PORT}`;
const FONT_CSS = (readRepoFile("ios/fonts/fonts.css")?.toString("utf8") || "").replace(/url\(fonts\//g, `url(${ORIGIN}/ios/fonts/`);

// Made-up test member (matches build11_audit_shots.mjs; no live API or real member data)
const TODAY = "2026-12-17", NOW = "2026-12-17T14:00:00Z";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function testMember(){
  const laps = [8.3, 8.2, 8.1].map(m => [1609.34, m * 60, 150 + Math.round(m)]);
  const acts = [1, 2, 3, 5, 6, 8].map((n, i) => ({
    id: "a" + n, date: add(TODAY, -n), start_local: add(TODAY, -n) + "T07:05:00",
    type: i === 2 ? "lift" : "run", name: i === 2 ? "Upper body strength" : i === 4 ? "Long run" : "Morning run",
    mi: i === 2 ? 0 : [3.1, 5, 0, 4, 8, 3][i], minutes: i === 2 ? 45 : [28, 45, 0, 37, 75, 28][i],
    avg_hr: 148, max_hr: 171, cal: 420, source: i % 2 ? "strava" : "garmin",
    ...(i === 0 ? {laps: JSON.stringify(laps)} : {})
  }));
  const food = [
    ["Breakfast", "Greek yogurt with berries", 260, 22, 30, 6],
    ["Breakfast", "Coffee with milk", 40, 2, 4, 2],
    ["Lunch", "Chicken rice bowl", 640, 45, 70, 16],
    ["Snack", "Banana", 105, 1, 27, 0]
  ].map(([meal, name, cal, protein, carbs, fat], i) => ({id: "f" + i, date: TODAY, meal, name, cal, protein, carbs, fat}));
  return {
    user: {id: "u-test", name: "Alex Tester", email: "alex@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(TODAY, -24) + "T12:00:00Z"},
    profile: {
      name: "Alex", goal: "half", raceDate: add(TODAY, 84), goalSec: 6300, weekly: 24, longest: 8,
      prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4],
      liftExp: "Some", ownWeek: 1, weight: 182, goalWeight: 170, heightIn: 70, age: 27, sex: "m",
      bodyGoal: "lose", trackWeight: true, start: "2026-11-23", built: "2026-11-23", pv: 3, peak: 36
    },
    activities: acts,
    done: [add(TODAY, -1) + "-0", add(TODAY, -2) + "-0"],
    food,
    weights: Array.from({length: 14}, (_, i) => ({date: add(TODAY, -i), lb: Math.round((178 + i / 6) * 10) / 10})),
    health: Array.from({length: 7}, (_, i) => ({date: add(TODAY, -i), sleep_h: 7.4, rhr: 51, hrv: 62, steps: 8400, source: "garmin"})),
    checkins: [{date: TODAY, sleep_h: 7.4, sleep_q: 4, soreness: 2, energy: 4, stress: 2}],
    features: {}, strava: {available: true, connected: true},
    garmin: {available: true, connected: true, last_push: NOW},
    devices: [], coach: true, ai: {on: true, asked: true, needs: false, available: true},
    push: {key: "x", devices: 1}, founding: 37,
    settings: {tz: "America/New_York", run_time: "07:00", units_pref: "imperial"},
    notes: [{date: TODAY, kind: "morning", text: "Easy day. Keep the run conversational and eat a solid lunch before lifting."}],
    reviews: {}, gear: [], lifts: [], crews: [], reports: []
  };
}

// SF Symbols-style crisp icons + real Mileset mark for Today
const TAB_ICONS = {
  plan: {
    off: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v3.5M16 2.5v3.5M3 9.5h18"/><circle cx="8" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="16" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="8" cy="17" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/></svg>`,
    on: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v3M16 2.5v3" stroke-width="2"/><rect x="3" y="4.5" width="18" height="16.5" rx="3" fill="currentColor" stroke="none"/><rect x="3" y="4.5" width="18" height="4.8" rx="1.5" fill="currentColor" opacity=".85"/><circle cx="8" cy="13.5" r="1.15" fill="var(--tb-cut)" stroke="none"/><circle cx="12" cy="13.5" r="1.15" fill="var(--tb-cut)" stroke="none"/><circle cx="16" cy="13.5" r="1.15" fill="var(--tb-cut)" stroke="none"/><circle cx="8" cy="17" r="1.15" fill="var(--tb-cut)" stroke="none"/><circle cx="12" cy="17" r="1.15" fill="var(--tb-cut)" stroke="none"/></svg>`
  },
  food: {
    off: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5v6.5a2.5 2.5 0 0 0 5 0V2.5M7 2.5v19M19.5 14V2.5a4.5 4.5 0 0 0-4.5 4.5v5.5a1.5 1.5 0 0 0 1.5 1.5h3Zm0 0v7.5"/></svg>`,
    on: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5v6.5a2.5 2.5 0 0 0 5 0V2.5M7 2.5v19"/><path d="M19.5 14V2.5a4.5 4.5 0 0 0-4.5 4.5v5.5a1.5 1.5 0 0 0 1.5 1.5h3Z" fill="currentColor"/><path d="M19.5 14v7.5"/></svg>`
  },
  today: {
    off: `<svg class="ic mark" viewBox="-16 -24 92 344" fill="none" stroke="currentColor" stroke-width="34" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M58 -10 L30 95 L52 102 L18 205 L44 212 L26 300"/><path d="M30 95 L8 140 M18 205 L4 236"/></svg>`,
    on: `<svg class="ic mark" viewBox="-16 -24 92 344" fill="none" stroke="currentColor" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M58 -10 L30 95 L52 102 L18 205 L44 212 L26 300"/><path d="M30 95 L8 140 M18 205 L4 236"/></svg>`
  },
  training: {
    off: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="13" width="3.5" height="7.5" rx="1.2"/><rect x="10.25" y="8.5" width="3.5" height="12" rx="1.2"/><rect x="16.5" y="4" width="3.5" height="16.5" rx="1.2"/></svg>`,
    on: `<svg class="ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="4" y="13" width="3.5" height="7.5" rx="1.2"/><rect x="10.25" y="8.5" width="3.5" height="12" rx="1.2"/><rect x="16.5" y="4" width="3.5" height="16.5" rx="1.2"/></svg>`
  },
  activities: {
    off: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.5" cy="18.5" r="2.2"/><circle cx="17.5" cy="5.5" r="2.2"/><path d="M8.7 18.5h7.3a3.2 3.2 0 0 0 0-6.4H8a3.2 3.2 0 0 1 0-6.4h7.3"/></svg>`,
    on: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.5" cy="18.5" r="2.6" fill="currentColor"/><circle cx="17.5" cy="5.5" r="2.6" fill="currentColor"/><path d="M8.7 18.5h7.3a3.2 3.2 0 0 0 0-6.4H8a3.2 3.2 0 0 1 0-6.4h7.3"/></svg>`
  }
};

function variantCSS(opt){
  const common = `
    /* Simulated iPhone 15 safe areas (status bar + Dynamic Island + home indicator) */
    body{padding-top:54px!important}
    .wrap{padding-top:8px!important;padding-bottom:170px!important}
    .wrap > .top{top:54px!important;background:var(--bg,#0A0B0F)!important}
    html[data-theme="light"] .wrap > .top{background:var(--bg,#F0E4E4)!important}
    .sim-statusbar{position:fixed;top:0;left:0;right:0;height:54px;z-index:90;pointer-events:none;display:flex;align-items:center;justify-content:space-between;padding:12px 26px 0;font:600 15px/1 -apple-system,"SF Pro Text",system-ui,sans-serif;letter-spacing:-.02em;color:#fff;background:var(--bg,#0A0B0F)}
    html[data-theme="light"] .sim-statusbar{color:#000;background:var(--bg,#F0E4E4)}
    .sim-statusbar .di{position:absolute;left:50%;top:11px;transform:translateX(-50%);width:120px;height:34px;border-radius:20px;background:#000;box-shadow:inset 0 0 0 1px rgba(255,255,255,.06)}
    .sim-statusbar .sb-r{display:flex;align-items:center;gap:6px}
    .sim-scrim{position:fixed;left:0;right:0;bottom:0;height:112px;z-index:28;pointer-events:none;background:linear-gradient(to bottom,rgba(10,11,15,0),rgba(10,11,15,.82) 48%,rgba(10,11,15,.96))}
    html[data-theme="light"] .sim-scrim{background:linear-gradient(to bottom,rgba(240,228,228,0),rgba(240,228,228,.82) 48%,rgba(240,228,228,.96))}
    .sim-home{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);width:136px;height:5px;border-radius:999px;background:rgba(255,255,255,.90);z-index:95;pointer-events:none}
    html[data-theme="light"] .sim-home{background:rgba(0,0,0,.85)}
    .tabbar{view-transition-name:none!important;transform:none!important;will-change:auto!important}
    .tabbar button{position:relative;overflow:visible!important}
    .tabbar .tb-badge{position:absolute;top:2px;right:calc(50% - 21px);min-width:17px;height:17px;padding:0 5px;border-radius:999px;background:#D92D36;color:#fff;font:700 11px/17px -apple-system,"SF Pro Text",system-ui,sans-serif;text-align:center;box-shadow:0 0 0 1.5px rgba(10,11,15,.9)}
    html[data-theme="light"] .tabbar .tb-badge{background:#B81D24;box-shadow:0 0 0 1.5px rgba(255,255,255,.95)}
  `;
  if (opt === "a"){
    return common + `
      /* Option A: Standard Native iOS Tab Bar (edge-to-edge UITabBar with system blur) */
      :root{--tb-cut:#16171D}
      html[data-theme="light"]{--tb-cut:#F8F6F6}
      .sim-scrim{display:none!important}
      .tabbar{left:0!important;right:0!important;bottom:0!important;height:83px!important;padding:6px 4px 30px!important;gap:0!important;
        border-radius:0!important;border:0!important;border-top:.5px solid rgba(255,255,255,.16)!important;
        background:rgba(18,19,24,.95)!important;-webkit-backdrop-filter:blur(28px) saturate(1.85)!important;backdrop-filter:blur(28px) saturate(1.85)!important;
        box-shadow:none!important;align-items:start!important}
      .tabbar .tb-lens{display:none!important}
      .tabbar button{min-height:46px!important;padding:3px 0!important;gap:3px!important;border-radius:0!important;color:rgba(235,235,245,.58)!important}
      .tabbar button .ic{width:23px!important;height:23px!important}
      .tabbar .tb-today .ic.mark{width:13px!important;height:24px!important;margin:-1px 0!important}
      .tabbar button span{font:600 10.5px/1.1 -apple-system,"SF Pro Text",system-ui,sans-serif!important;letter-spacing:0!important}
      .tabbar button[aria-current="page"],.tabbar button[aria-current="page"] .ic,.tabbar button[aria-current="page"] span{color:#E05258!important}
      .tabbar .tb-badge{top:0;right:calc(50% - 20px)}
      html[data-theme="light"] .tabbar{background:rgba(249,246,246,.95)!important;border-top:.5px solid rgba(60,60,67,.18)!important;box-shadow:none!important}
      html[data-theme="light"] .tabbar button,html[data-theme="light"] .tabbar .tb-today:not([aria-current]){color:rgba(60,60,67,.64)!important}
      html[data-theme="light"] .tabbar button[aria-current="page"],html[data-theme="light"] .tabbar button[aria-current="page"] .ic,html[data-theme="light"] .tabbar button[aria-current="page"] span{color:#A11D23!important}
      .askbar{bottom:93px!important;left:22px!important;right:22px!important}
    `;
  }
  if (opt === "b"){
    return common + `
      /* Option B: Floating Pill Tab Bar (native frosted glass capsule + Mileset red active pill) */
      :root{--tb-cut:#A81D24}
      .tabbar{left:14px!important;right:14px!important;bottom:28px!important;height:64px!important;padding:5px!important;gap:2px!important;
        border-radius:32px!important;border:0!important;
        background:rgba(22,20,24,.92)!important;-webkit-backdrop-filter:blur(28px) saturate(1.85)!important;backdrop-filter:blur(28px) saturate(1.85)!important;
        box-shadow:inset 0 0 0 .5px rgba(255,255,255,.15),inset 0 1px 0 rgba(255,255,255,.10),0 14px 32px rgba(0,0,0,.52)!important}
      .tabbar button{min-height:54px!important;padding:6px 0!important;gap:3px!important;border-radius:26px!important;color:rgba(235,235,245,.66)!important}
      .tabbar button .ic{width:22px!important;height:22px!important}
      .tabbar .tb-today .ic.mark{width:13px!important;height:24px!important;margin:-1px 0!important}
      .tabbar button span{font:600 10.5px/1.1 -apple-system,"SF Pro Text",system-ui,sans-serif!important}
      .tabbar .tb-lens{top:5px!important;height:54px!important;border-radius:26px!important;opacity:1!important;
        background:linear-gradient(160deg,#C93B42,#800000)!important;
        box-shadow:inset 0 1px 0 rgba(255,255,255,.24),inset 0 0 0 .5px rgba(255,170,170,.28),0 4px 14px rgba(128,0,0,.45)!important}
      .tabbar button[aria-current="page"],.tabbar button[aria-current="page"] .ic,.tabbar button[aria-current="page"] span{color:#fff!important}
      html[data-theme="light"] .tabbar{background:rgba(255,255,255,.94)!important;
        box-shadow:inset 0 0 0 .5px rgba(0,0,0,.09),inset 0 1px 0 rgba(255,255,255,.98),0 12px 30px rgba(20,16,24,.16)!important}
      html[data-theme="light"] .tabbar button,html[data-theme="light"] .tabbar .tb-today:not([aria-current]){color:rgba(60,60,67,.74)!important}
      html[data-theme="light"] .tabbar .tb-lens{background:linear-gradient(160deg,#CF4248,#9A151B)!important;
        box-shadow:inset 0 1px 0 rgba(255,255,255,.26),0 4px 14px rgba(161,29,35,.32)!important}
      .askbar{bottom:102px!important;left:28px!important;right:28px!important}
    `;
  }
  // Option C: iOS 26 Liquid Glass Tab Bar
  return common + `
    /* Option C: iOS 26 Liquid Glass Tab Bar (translucent refractive glass capsule + luminous tinted lens) */
    :root{--tb-cut:#331518}
    html[data-theme="light"]{--tb-cut:#F5ECEC}
    .tabbar{left:12px!important;right:12px!important;bottom:27px!important;height:62px!important;padding:4px!important;gap:2px!important;
      border-radius:31px!important;border:0!important;
      background:linear-gradient(180deg,rgba(44,42,48,.88),rgba(24,23,28,.92))!important;
      -webkit-backdrop-filter:blur(36px) saturate(2.1)!important;backdrop-filter:blur(36px) saturate(2.1)!important;
      box-shadow:inset 0 1px 0 rgba(255,255,255,.34),inset 0 -1px 0 rgba(255,255,255,.07),inset 0 0 0 .75px rgba(255,255,255,.20),0 16px 38px rgba(0,0,0,.48)!important}
    .tabbar button{min-height:54px!important;padding:6px 0!important;gap:2.5px!important;border-radius:27px!important;color:rgba(242,242,247,.70)!important}
    .tabbar button .ic{width:22px!important;height:22px!important}
    .tabbar .tb-today .ic.mark{width:13px!important;height:24px!important;margin:-1px 0!important}
    .tabbar button span{font:600 10.5px/1.1 -apple-system,"SF Pro Text",system-ui,sans-serif!important}
    .tabbar .tb-lens{top:4px!important;height:54px!important;border-radius:27px!important;opacity:1!important;
      background:radial-gradient(130% 100% at 50% 0%,rgba(255,255,255,.24),rgba(212,88,92,.16) 55%,rgba(128,0,0,.26))!important;
      box-shadow:inset 0 1.2px 0 rgba(255,255,255,.46),inset 0 0 0 .75px rgba(224,96,102,.46),0 4px 16px rgba(190,56,62,.28)!important}
    .tabbar button[aria-current="page"],.tabbar button[aria-current="page"] .ic,.tabbar button[aria-current="page"] span{color:#F26B70!important;text-shadow:0 0 12px rgba(224,82,88,.25)}
    html[data-theme="light"] .tabbar{
      background:linear-gradient(180deg,rgba(255,255,255,.92),rgba(248,242,242,.88))!important;
      box-shadow:inset 0 1.2px 0 rgba(255,255,255,.98),inset 0 0 0 .75px rgba(255,255,255,.84),0 14px 36px rgba(28,18,22,.15)!important}
    html[data-theme="light"] .tabbar button,html[data-theme="light"] .tabbar .tb-today:not([aria-current]){color:rgba(40,40,46,.74)!important}
    html[data-theme="light"] .tabbar .tb-lens{
      background:radial-gradient(130% 100% at 50% 0%,rgba(255,255,255,.96),rgba(190,56,62,.12) 72%,rgba(161,29,35,.15))!important;
      box-shadow:inset 0 1.2px 0 #fff,inset 0 0 0 .75px rgba(161,29,35,.24),0 3px 12px rgba(161,29,35,.14)!important}
    html[data-theme="light"] .tabbar button[aria-current="page"],html[data-theme="light"] .tabbar button[aria-current="page"] .ic,html[data-theme="light"] .tabbar button[aria-current="page"] span{color:#A11D23!important;text-shadow:none}
    .askbar{bottom:99px!important;left:26px!important;right:26px!important;
      background:linear-gradient(180deg,rgba(44,42,48,.88),rgba(24,23,28,.92))!important;
      box-shadow:inset 0 1px 0 rgba(255,255,255,.26),inset 0 0 0 .75px rgba(255,255,255,.14),0 10px 26px rgba(0,0,0,.34)!important}
    html[data-theme="light"] .askbar{
      background:linear-gradient(180deg,rgba(255,255,255,.92),rgba(248,242,242,.88))!important;
      box-shadow:inset 0 1px 0 #fff,inset 0 0 0 .75px rgba(255,255,255,.84),0 10px 24px rgba(28,18,22,.12)!important}
  `;
}

async function openMemberPage(browser, {nativeIOS, theme, tab}){
  const ctx = await browser.newContext({
    viewport: {width: 393, height: 852},
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  });
  const me = testMember();
  await ctx.addInitScript(([th, nat]) => {
    try {
      localStorage.setItem("hp-token", "preview");
      localStorage.setItem("hy-new", "9999");
      localStorage.setItem("hy-nask", String(Date.now()));
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-theme", th);
      localStorage.setItem("hp-intro-seen", "1");
      sessionStorage.setItem("hp-intro-seen", "1");
    } catch(e){}
    if (nat) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
  }, [theme, nativeIOS]);

  const p = await ctx.newPage();
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook|googletagmanager|accounts\.google|clarity\.ms|apple\.com|testflight/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: me});
    return r.fulfill({json: {ok: true, items: []}});
  });

  await p.goto(`${ORIGIN}/`, {waitUntil: "load"});
  await p.waitForSelector("#tabbar button[data-tab='today']", {timeout: 15000});
  await p.waitForFunction(() => {
    const s = document.getElementById("splash");
    return !s || s.hidden || getComputedStyle(s).display === "none" || parseFloat(getComputedStyle(s).opacity) === 0;
  }, null, {timeout: 5000}).catch(() => {});
  await p.waitForTimeout(400);

  if (tab !== "today"){
    await p.click(`#tabbar button[data-tab="${tab}"]`);
    await p.waitForTimeout(600);
    await p.evaluate(() => window.scrollTo(0, 340));
    await p.waitForTimeout(300);
  } else {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(200);
  }
  return {ctx, p};
}

async function renderShot(browser, {opt, theme, tab, badge}){
  const {ctx, p} = await openMemberPage(browser, {nativeIOS: true, theme, tab});
  // Inject iPhone status bar + home indicator + option tab bar styling & SF Symbol icons
  await p.evaluate(({css, icons, activeTab, showBadge}) => {
    const st = document.createElement("style");
    st.id = "preview-tabbar-style";
    st.textContent = css;
    document.head.appendChild(st);

    if (!document.querySelector(".sim-statusbar")){
      const sb = document.createElement("div");
      sb.className = "sim-statusbar";
      sb.innerHTML = `<span>9:41</span><span class="di"></span><span class="sb-r">
        <svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor"><rect x="0" y="7" width="3" height="5" rx=".8"/><rect x="4.5" y="5" width="3" height="7" rx=".8"/><rect x="9" y="2.5" width="3" height="9.5" rx=".8"/><rect x="13.5" y="0" width="3" height="12" rx=".8"/></svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M1.5 4.2a9.8 9.8 0 0 1 13 0M4.2 7a6 6 0 0 1 7.6 0"/><circle cx="8" cy="10" r="1.2" fill="currentColor" stroke="none"/></svg>
        <svg width="26" height="13" viewBox="0 0 26 13" fill="none"><rect x=".75" y=".75" width="21.5" height="11.5" rx="3.4" stroke="currentColor" stroke-opacity=".45" stroke-width="1.2"/><rect x="2.5" y="2.5" width="18" height="8" rx="1.8" fill="currentColor"/><path d="M23.8 4.4v4.2a1.7 1.7 0 0 0 0-4.2Z" fill="currentColor" fill-opacity=".5"/></svg>
      </span>`;
      document.body.appendChild(sb);
    }
    if (!document.querySelector(".sim-scrim")){
      const scrim = document.createElement("div");
      scrim.className = "sim-scrim";
      document.body.appendChild(scrim);
    }
    if (!document.querySelector(".sim-home")){
      const home = document.createElement("div");
      home.className = "sim-home";
      document.body.appendChild(home);
    }

    const bar = document.getElementById("tabbar");
    bar.querySelectorAll("button[data-tab]").forEach(btn => {
      const k = btn.dataset.tab;
      const isOn = k === activeTab;
      const oldIc = btn.querySelector("svg.ic");
      if (oldIc && icons[k]){
        oldIc.outerHTML = isOn ? icons[k].on : icons[k].off;
      }
      if (showBadge && k === "activities" && !btn.querySelector(".tb-badge")){
        const b = document.createElement("span");
        b.className = "tb-badge";
        b.textContent = "1";
        btn.appendChild(b);
      }
    });

    // Position the sliding lens under the active button for options B and C
    const activeBtn = bar.querySelector(`button[data-tab="${activeTab}"]`);
    const lens = bar.querySelector(".tb-lens");
    if (activeBtn && lens){
      const br = bar.getBoundingClientRect();
      const ar = activeBtn.getBoundingClientRect();
      lens.style.width = ar.width + "px";
      lens.style.transform = `translateX(${ar.left - br.left}px)`;
      bar.classList.add("lens-on");
    }
  }, {css: variantCSS(opt), icons: TAB_ICONS, activeTab: tab, showBadge: !!badge});

  await p.waitForTimeout(350);
  const fileName = `option-${opt}-${tab}-${theme}.png`;
  const filePath = path.join(OUT, fileName);
  await p.screenshot({path: filePath});
  await ctx.close();
  return filePath;
}

// Render unmodified web app screenshot (window.Capacitor absent — exact app.milesetapp.com runtime)
async function renderWebShot(browser, {theme, tab}){
  const {ctx, p} = await openMemberPage(browser, {nativeIOS: false, theme, tab});
  const check = await p.evaluate(() => ({
    nativeClass: document.documentElement.classList.contains("native-ios"),
    tabbarVisible: !document.getElementById("tabbar").hidden,
    tabs: [...document.querySelectorAll("#tabbar button[data-tab]")].map(b => b.dataset.tab)
  }));
  if (check.nativeClass || !check.tabbarVisible || check.tabs.length !== 5){
    throw new Error(`Web runtime check failed: ${JSON.stringify(check)}`);
  }
  const fileName = `web-${tab}-${theme}.png`;
  const filePath = path.join(OUT, fileName);
  await p.screenshot({path: filePath});
  await ctx.close();
  return filePath;
}

async function renderComparison(browser, theme){
  const items = [
    {opt: "a", title: "Option A — Standard iOS Tab Bar", sub: "Edge-to-edge native UITabBar with blur + Mileset red active tint", file: `option-a-today-${theme}.png`},
    {opt: "b", title: "Option B — Floating Pill Bar", sub: "Frosted capsule above home bar + solid Mileset red active pill", file: `option-b-today-${theme}.png`},
    {opt: "c", title: "Option C — iOS 26 Liquid Glass", sub: "Translucent glass capsule + luminous Mileset red glass lens", file: `option-c-today-${theme}.png`}
  ];
  const cards = items.map(it => {
    const b64 = fs.readFileSync(path.join(OUT, it.file)).toString("base64");
    return `<div class="card">
      <div class="head"><span class="badge">${it.opt.toUpperCase()}</span><div><b>${it.title}</b><small>${it.sub}</small></div></div>
      <div class="phone"><img src="data:image/png;base64,${b64}" alt="${it.title}"></div>
    </div>`;
  }).join("");

  const isLight = theme === "light";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;padding:28px 32px;background:${isLight ? "#ECE7E7" : "#07080B"};color:${isLight ? "#141418" : "#F5F6FA"};font-family:-apple-system,"SF Pro Display",system-ui,sans-serif}
    .top{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:20px}
    .top h1{margin:0;font-size:22px;font-weight:800;letter-spacing:-.02em}
    .top span{font-size:13px;color:${isLight ? "#5F5659" : "#9CA3B4"}}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;align-items:start}
    .card{background:${isLight ? "#FFFFFF" : "#13151B"};border:1px solid ${isLight ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.09)"};border-radius:20px;padding:16px}
    .head{display:flex;gap:12px;align-items:center;margin-bottom:14px}
    .badge{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;flex:none;background:#800000;color:#fff;font-weight:800;font-size:14px}
    .head b{display:block;font-size:15px;font-weight:700;letter-spacing:-.01em}
    .head small{display:block;font-size:12px;color:${isLight ? "#5F5659" : "#9CA3B4"};margin-top:2px;line-height:1.3}
    .phone{border-radius:36px;overflow:hidden;border:6px solid ${isLight ? "#1E1F26" : "#252832"};box-shadow:0 16px 38px rgba(0,0,0,${isLight ? ".16" : ".55"});background:${isLight ? "#F0E4E4" : "#0A0B0F"}}
    .phone img{display:block;width:100%;height:auto}
  </style></head><body>
    <div class="top"><h1>Mileset Native iOS Tab Bar — Pick A, B, or C (${isLight ? "Light" : "Dark"})</h1><span>iPhone 15 · 393×852 · Gated to isNativeIOS</span></div>
    <div class="grid">${cards}</div>
  </body></html>`;

  const ctx = await browser.newContext({viewport: {width: 1280, height: 930}, deviceScaleFactor: 2});
  const p = await ctx.newPage();
  await p.setContent(html, {waitUntil: "load"});
  await p.waitForTimeout(200);
  const outPath = path.join(OUT, `compare-${theme}.png`);
  await p.screenshot({path: outPath, fullPage: true});
  await ctx.close();
  return outPath;
}

async function renderWebVsIosComparison(browser){
  const items = [
    {badge: "WEB", web: true, title: "Web App (Unchanged)", sub: "app.milesetapp.com · keeps existing web #tabbar & navigation", file: "web-today-dark.png"},
    {badge: "A", title: "iPhone Option A — Standard", sub: "Native UITabBar only when isNativeIOS === true", file: "option-a-today-dark.png"},
    {badge: "B", title: "iPhone Option B — Pill", sub: "Native frosted capsule only when isNativeIOS === true", file: "option-b-today-dark.png"},
    {badge: "C", title: "iPhone Option C — Liquid Glass", sub: "Native glass lens only when isNativeIOS === true", file: "option-c-today-dark.png"}
  ];
  const cards = items.map(it => {
    const b64 = fs.readFileSync(path.join(OUT, it.file)).toString("base64");
    return `<div class="card${it.web ? " web" : ""}">
      <div class="head"><span class="badge${it.web ? " web" : ""}">${it.badge}</span><div><b>${it.title}</b><small>${it.sub}</small></div></div>
      <div class="phone"><img src="data:image/png;base64,${b64}" alt="${it.title}"></div>
    </div>`;
  }).join("");

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;padding:28px 32px;background:#07080B;color:#F5F6FA;font-family:-apple-system,"SF Pro Display",system-ui,sans-serif}
    .top{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:20px}
    .top h1{margin:0;font-size:22px;font-weight:800;letter-spacing:-.02em}
    .top span{font-size:13px;color:#9CA3B4}
    .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;align-items:start}
    .card{background:#13151B;border:1px solid rgba(255,255,255,.09);border-radius:20px;padding:14px}
    .card.web{border-color:rgba(92,199,138,.45);background:linear-gradient(180deg,rgba(92,199,138,.08),#13151B 24%)}
    .head{display:flex;gap:10px;align-items:center;margin-bottom:12px}
    .badge{min-width:30px;height:30px;padding:0 7px;border-radius:9px;display:grid;place-items:center;flex:none;background:#800000;color:#fff;font-weight:800;font-size:13px}
    .badge.web{background:#1F7A4C;font-size:11px;letter-spacing:.04em}
    .head b{display:block;font-size:14px;font-weight:700;letter-spacing:-.01em}
    .head small{display:block;font-size:11.5px;color:#9CA3B4;margin-top:2px;line-height:1.3}
    .phone{border-radius:30px;overflow:hidden;border:5px solid #252832;box-shadow:0 16px 38px rgba(0,0,0,.55);background:#0A0B0F}
    .phone img{display:block;width:100%;height:auto}
  </style></head><body>
    <div class="top"><h1>Web App Unchanged vs. iPhone-Only Native Tab Bar (A / B / C)</h1><span>393×852 · Runtime gated via isNativeIOS · Build 11</span></div>
    <div class="grid">${cards}</div>
  </body></html>`;

  const ctx = await browser.newContext({viewport: {width: 1520, height: 860}, deviceScaleFactor: 2});
  const p = await ctx.newPage();
  await p.setContent(html, {waitUntil: "load"});
  await p.waitForTimeout(200);
  const outPath = path.join(OUT, "compare-web-vs-ios.png");
  await p.screenshot({path: outPath, fullPage: true});
  await ctx.close();
  return outPath;
}

const browser = await webkit.launch();
const saved = [];
try {
  saved.push(await renderWebShot(browser, {theme: "dark", tab: "today"}));
  saved.push(await renderWebShot(browser, {theme: "light", tab: "today"}));
  saved.push(await renderWebShot(browser, {theme: "dark", tab: "food"}));
  for (const opt of ["a", "b", "c"]){
    saved.push(await renderShot(browser, {opt, theme: "dark", tab: "today", badge: false}));
    saved.push(await renderShot(browser, {opt, theme: "light", tab: "today", badge: false}));
    saved.push(await renderShot(browser, {opt, theme: "dark", tab: "food", badge: true}));
  }
  saved.push(await renderComparison(browser, "dark"));
  saved.push(await renderComparison(browser, "light"));
  saved.push(await renderWebVsIosComparison(browser));
} finally {
  await browser.close();
  srv.close();
}

for (const f of saved){
  console.log("saved", path.relative(ROOT, f).replace(/\\/g, "/"));
}
