// Full-screen "Run complete" (save screen B) verification: mocked API (no live data).
// Covers:
//   - Full run with laps, HR zones (estimated from laps), plan match, aerobic efficiency, impact, fuel, route, record, shoes, notes
//   - Effort pills 1-10 (increasing red opacity + light haptic) and Save ("success" haptic) + Record ("success" haptic)
//   - No Photos or To Strava action tiles
//   - Minimal run hides every missing card & never renders "--" or "NaN"
//   - Strength with PRs + missed-set alert chip, 6-bar volume chart (Bone in dark / Night in light), Next run, and "Save workout"
//   - Strength without PRs hides Personal records card
//   - Chip colors follow exact dark (#30D158 / #FFD60A / #FF6A3D) and light (#1E9E47 / #A87C00 / #D9481A) tokens
//   - Dark and light at 320, 393, 430 widths (plus large text) with bottom bar never covering scrolled-to-bottom content
//   - Saves 393px dark/light screenshots to previews/save-run-b/shots/ when SHOTS env var is set or by default
// Run: node tests/save_b.mjs
import {chromium} from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8140;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"});
    r.end(b);
  });
}).listen(PORT);

let bad = 0;
const t = (ok, name, info = "") => {
  console.log((ok ? "ok   " : "FAIL ") + name + (ok || !info ? "" : " (" + info + ")"));
  if (!ok) bad++;
};

const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date());
const add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7;
const monday = add(today, -dw(today));

// Encode simple polyline for Leaflet route card
function encPoly(pts) {
  let lat = 0, lng = 0, out = "";
  const seg = v => { v = v < 0 ? ~(v << 1) : (v << 1); while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [y, x] of pts) {
    const iy = Math.round(y * 1e5), ix = Math.round(x * 1e5);
    seg(iy - lat); seg(ix - lng); lat = iy; lng = ix;
  }
  return out;
}
const routePoly = encPoly([[42.3601, -71.0589], [42.3624, -71.0642], [42.3658, -71.0681], [42.3641, -71.0604], [42.3604, -71.0591]]);

const baseProfile = {
  name: "Casey", goal: "10k", weekly: 25, longest: 8, prDist: "10k", prSec: 2760, easyPace: 510,
  days: [dw(today), dw(add(today, 1)), dw(add(today, 3)), dw(add(today, 5))],
  longDay: dw(add(today, 5)), lifts: 2, liftExp: "Some", weight: 165,
  maxHr: 192, restHr: 50,
  start: add(monday, -35), built: add(today, -35), pv: 2
};

function fullRunMe() {
  const laps = [
    [1609, 470, 154],
    [1609, 442, 162],
    [1609, 434, 166],
    [1609, 438, 165],
    [1609, 445, 164],
    [1609, 430, 168],
    [335, 92, 169]
  ];
  return {
    user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-10-01T10:00:00Z"},
    profile: {...baseProfile},
    settings: {hr_method: "max", hr_max: 192},
    features: {rename: true},
    strava: {available: true, connected: false},
    garmin: {available: true, connected: true, last_sync: new Date().toISOString()},
    gear: [{id: "shoe-1", name: "Pegasus 41", mi: 214, retired: false}],
    activities: [
      {
        id: "run-full-1", type: "run", source: "garmin", date: today, start_local: today + "T07:12:00",
        name: "Tempo run", mi: 6.21, minutes: 45.8, cal: 618, avg_hr: 163, max_hr: 178, elev_ft: 245,
        poly: routePoly, laps, descr: "Steady threshold miles along the river.", note: "Right calf felt good after mile 2.", gear_id: "shoe-1"
      },
      {
        id: "run-peer-1", type: "run", source: "garmin", date: add(today, -7), start_local: add(today, -7) + "T07:05:00",
        name: "Morning 10K", mi: 6.21, minutes: 47.4, avg_hr: 164
      },
      {
        id: "run-peer-2", type: "run", source: "garmin", date: add(today, -14), start_local: add(today, -14) + "T07:15:00",
        name: "Threshold loop", mi: 6.25, minutes: 48.2, avg_hr: 163
      },
      {
        id: "run-4w", type: "run", source: "garmin", date: add(today, -28), start_local: add(today, -28) + "T07:10:00",
        name: "Steady 10K", mi: 6.2, minutes: 50.1, avg_hr: 163
      },
      {
        id: "lift-yday", type: "lift", source: "garmin", date: add(today, -1), start_local: add(today, -1) + "T17:30:00",
        name: "Lower strength", minutes: 45
      }
    ],
    lifts: [
      {date: add(today, -1), ex: "Back Squat", weight: 205, reps: 5, sets: 3, hit: 1}
    ],
    food: [{date: today, meal: "breakfast", name: "Oats & banana", cal: 410, carbs: 64, protein: 24, fat: 8}],
    checkins: [{date: today, sleep_h: 7.5, sleep_q: 4, soreness: 2, energy: 4, stress: 2}],
    health: [{date: today, sleep_h: 7.6, rhr: 49, hrv: 64, recovery: 82}],
    done: [],
    push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}
  };
}

function minimalRunMe() {
  return {
    user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-10-01T10:00:00Z"},
    profile: {name: "Casey", goal: "fitness", weekly: 10, longest: 4, prDist: "none", days: [dw(add(today, 2))], longDay: dw(add(today, 2)), lifts: 0, liftExp: "None", weight: 165, start: monday, built: today, pv: 2},
    features: {rename: true},
    strava: {available: false, connected: false},
    garmin: {available: false, connected: false},
    gear: [],
    activities: [
      {id: "run-min-1", type: "run", source: "garmin", date: today, start_local: today + "T08:00:00", name: "Easy jog", mi: 3.1, minutes: 28}
    ],
    lifts: [], food: [], checkins: [], health: [], done: [],
    push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}
  };
}

function strengthMe(withPRs = true) {
  const lifts = withPRs ? [
    {date: add(today, -28), ex: "Back Squat", weight: 185, reps: 5, sets: 3, hit: 1},
    {date: add(today, -21), ex: "Back Squat", weight: 195, reps: 5, sets: 3, hit: 1},
    {date: add(today, -14), ex: "Back Squat", weight: 205, reps: 5, sets: 3, hit: 1},
    {date: add(today, -10), ex: "Back Squat", weight: 210, reps: 5, sets: 3, hit: 1},
    {date: add(today, -5),  ex: "Back Squat", weight: 215, reps: 5, sets: 3, hit: 1},
    {date: add(today, -5),  ex: "Romanian Deadlift", weight: 185, reps: 8, sets: 3, hit: 1},
    {date: today, ex: "Back Squat", weight: 225, reps: 5, sets: 4, hit: 1},
    {date: today, ex: "Bench Press", weight: 175, reps: 6, sets: 4, hit: 1},
    {date: today, ex: "Romanian Deadlift", weight: 185, reps: 8, sets: 3, hit: 0, sets_hit: 2},
    {date: today, ex: "Walking Lunge", weight: 70, reps: 8, sets: 3, hit: 1}
  ] : [
    {date: add(today, -7), ex: "Back Squat", weight: 225, reps: 5, sets: 4, hit: 1},
    {date: today, ex: "Back Squat", weight: 205, reps: 5, sets: 4, hit: 1}
  ];
  return {
    user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-10-01T10:00:00Z"},
    profile: {...baseProfile},
    settings: {hr_method: "max", hr_max: 192},
    features: {rename: true},
    strava: {available: false, connected: false},
    garmin: {available: true, connected: true, last_sync: new Date().toISOString()},
    gear: [],
    activities: [
      {id: "lift-1", type: "lift", source: "garmin", date: today, start_local: today + "T07:30:00", name: "Lower & core strength", minutes: 52, avg_hr: 124},
      {id: "run-last", type: "run", source: "garmin", date: add(today, -2), name: "Easy 4", mi: 4, minutes: 35}
    ],
    lifts,
    food: [], checkins: [], health: [], done: [],
    push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}
  };
}

const b = await chromium.launch();
const shotDir = process.env.SHOTS || path.join(root, "previews", "save-run-b", "shots");
fs.mkdirSync(shotDir, {recursive: true});

async function openScenario(meFn, {theme = "dark", width = 393, height = 852, largeText = false} = {}) {
  const ctx = await b.newContext({viewport: {width, height}});
  const p = await ctx.newPage();
  const calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript((th) => {
    window.__hap = [];
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "ios",
      Plugins: {
        Haptics: {
          notification: o => { window.__hap.push("success:" + (o && o.type)); },
          impact: o => { window.__hap.push("impact:" + (o && o.style)); }
        }
      }
    };
    try {
      localStorage.setItem("hp-token", "test");
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-new", "9999");
      localStorage.setItem("hy-nask", String(Date.now()));
      localStorage.setItem("hy-theme", th);
      localStorage.removeItem("hy-actpop");
    } catch (e) {}
  }, theme);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|unpkg\.com/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => {
    const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
    let body = null; try { body = q.postDataJSON(); } catch (e) {}
    if (m !== "GET") calls.push({m, u, body});
    if (/\/name$/.test(u)) return r.fulfill({json: {name: body.name, src_name: "Tempo run"}});
    if (/\/details$/.test(u)) return r.fulfill({json: {activity: body}});
    if (u === "/api/gear" && m === "POST") return r.fulfill({json: {id: "shoe-new", gear: [{id: "shoe-1", name: "Pegasus 41", mi: 214}, {id: "shoe-new", name: body.name, mi: body.start_mi || 0}]}});
    return r.fulfill({json: u === "/api/me" ? meFn() : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}});
  });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#saverun.srb", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {});
  if (largeText) await p.evaluate(() => { document.documentElement.style.fontSize = "20px"; });
  await p.waitForTimeout(450);
  return {ctx, p, calls};
}

try {
  // 1. Full Run (dark) + haptics + cards + chips + action tiles + save
  {
    const {ctx, p, calls} = await openScenario(fullRunMe, {theme: "dark", width: 393, height: 852});
    const text = await p.$eval("#saverun", e => e.innerText);
    const hapOnOpen = await p.evaluate(() => window.__hap.slice());
    t(hapOnOpen.includes("success:SUCCESS"), "full run: success haptic on record", JSON.stringify(hapOnOpen));
    t(/RUN COMPLETE/.test(text), "full run: RUN COMPLETE label");
    t(/Today 7:12 AM · Garmin/.test(text), "full run: centered Today 7:12 AM · Garmin");
    t(/6\.21/.test(text) && /\bmi\b/.test(text), "full run: big number 6.21 mi");
    t(/Tempo run · counts for today's plan/.test(text), "full run: plan subtitle");
    t(["Time", "Avg pace", "Avg HR", "Max HR", "Climb", "Calories"].every(k => text.includes(k)), "full run: 3x2 stats present");
    t(await p.$("#saverun .srb-map") !== null, "full run: route card present");
    t(/Fastest 10K pace this year/.test(text), "full run: record card shown");

    const tileLabels = await p.$$eval("#saverun .srb-tile span", els => els.map(e => e.innerText.trim()));
    t(JSON.stringify(tileLabels) === JSON.stringify(["Share card", "Rename", "Shoes", "Notes", "Compare", "Full run"]), "full run: 6 action tiles, no Photos or To Strava", JSON.stringify(tileLabels));

    for (const h of ["Plan vs done", "Splits", "Heart-rate zones", "estimated from laps", "Aerobic efficiency", "What it did to you", "Fuel", "Compare", "How did it feel?", "Shoes", "Notes"]) {
      t(text.includes(h), "full run: card/label present -> " + h);
    }
    t(/Readiness tomorrow/.test(text) && /Training load this week/.test(text) && /Run vs lift share/.test(text) && /Hours since heavy legs/.test(text), "full run: all 4 'What it did to you' items shown");
    t(/Carbs before/.test(text) && /Calories added today/.test(text) && /Protein to eat next/.test(text), "full run: all 3 Fuel items shown");

    // Check green chip & fastest split color in dark mode (#30D158 = rgb(48, 209, 88))
    const darkColors = await p.evaluate(() => ({
      goodChip: getComputedStyle(document.querySelector("#saverun .srb-chip.good")).color,
      fastSplit: getComputedStyle(document.querySelector("#saverun .srb-sp.fast .srb-sp-p")).color
    }));
    t(darkColors.goodChip === "rgb(48, 209, 88)", "dark good chip uses #30D158", darkColors.goodChip);
    t(darkColors.fastSplit === "rgb(48, 209, 88)", "dark fastest split uses #30D158", darkColors.fastSplit);

    // Bottom buttons width & labels
    const footBtns = await p.evaluate(() => {
      const sh = document.querySelector("#saverun .srb-btn-share"), sv = document.querySelector("#saverun .srb-btn-save");
      return {shW: sh.getBoundingClientRect().width, svW: sv.getBoundingClientRect().width, svTxt: sv.innerText.trim(), shBg: getComputedStyle(sv).backgroundColor};
    });
    t(footBtns.svTxt === "Save run" && footBtns.svW > footBtns.shW * 1.6 && footBtns.shBg === "rgb(255, 77, 94)", "full run: Save run 2/3 red pill", JSON.stringify(footBtns));

    await p.screenshot({path: path.join(shotDir, "run-dark-393.png")});

    // Effort 1-10 pills: light haptic + increasing opacity
    await p.click('#saverun [data-act="srbrpe"][data-n="7"]');
    await p.waitForTimeout(100);
    const effCheck = await p.evaluate(() => {
      const alphas = [1,2,3,4,5,6,7].map(n => parseFloat(getComputedStyle(document.querySelector('#saverun .srb-e[data-n="' + n + '"]')).backgroundColor.match(/[\d.]+\)$/)?.[0] || "1"));
      const inc = alphas.every((a, i) => i === 0 || a > alphas[i - 1]);
      const p8 = document.querySelector('#saverun .srb-e[data-n="8"]').classList.contains("fill");
      return {alphas, inc, p8, hap: window.__hap.slice()};
    });
    t(effCheck.inc && !effCheck.p8, "effort pills 1..7 filled with increasing red opacity", JSON.stringify(effCheck.alphas));
    t(effCheck.hap[effCheck.hap.length - 1] === "impact:LIGHT", "effort pill triggers light haptic", JSON.stringify(effCheck.hap));

    // Rename sheet & Save run ("success" haptic + PUT calls)
    await p.click('#saverun [data-act="srbrename"]');
    await p.fill("#srb-q", "Morning Tempo");
    await p.click('#srb-rform button[type="submit"]');
    await p.waitForTimeout(150);
    t((await p.$eval("#saverun .srb-hero .srb-sub", e => e.innerText)).includes("Morning Tempo"), "rename updates hero subtitle");

    const hapBeforeSave = await p.evaluate(() => window.__hap.length);
    await p.click('#saverun [data-act="aplsave"]');
    await p.waitForTimeout(250);
    const hapAfterSave = await p.evaluate(() => window.__hap.slice());
    t(hapAfterSave.slice(hapBeforeSave).includes("success:SUCCESS"), "Save run triggers success haptic", JSON.stringify(hapAfterSave));
    t(await p.$("#saverun") === null, "Save run closes #saverun");
    t(calls.some(c => c.u.endsWith("/name") && c.body.name === "Morning Tempo"), "Save run PUTs renamed title");
    t(calls.some(c => c.u.endsWith("/details") && c.body.rpe === 7), "Save run PUTs effort RPE 7");
    await ctx.close();
  }

  // 2. Minimal Run (all missing cards hidden, zero -- or NaN)
  {
    const {ctx, p} = await openScenario(minimalRunMe, {theme: "dark", width: 393, height: 852});
    const text = await p.$eval("#saverun", e => e.innerText);
    const cards = await p.$$eval("#saverun .srb-card h3", els => els.map(e => e.innerText.trim()));
    t(!/--|NaN|undefined/.test(text), "minimal run: no --, NaN or undefined shown");
    t(await p.$("#saverun .srb-map") === null, "minimal run: route card hidden");
    t(await p.$("#saverun .srb-rec") === null, "minimal run: record card hidden");
    t(JSON.stringify(cards) === JSON.stringify(["How did it feel?"]), "minimal run: every missing deeper card hidden", JSON.stringify(cards));
    await ctx.close();
  }

  // 3. Strength Complete (PRs + missed set + 6-bar Volume + Next run) AND Strength without PRs
  {
    const {ctx, p} = await openScenario(() => strengthMe(true), {theme: "dark", width: 393, height: 852});
    const text = await p.$eval("#saverun", e => e.innerText);
    const hap = await p.evaluate(() => window.__hap.slice());
    t(/STRENGTH COMPLETE/.test(text), "strength: STRENGTH COMPLETE label");
    t(/14,820/.test(text) && /\blb\b/.test(text), "strength: big volume 14,820 lb");
    t(/Minutes/.test(text) && /Sets/.test(text) && /Avg HR/.test(text), "strength: Minutes, Sets, Avg HR grid");
    t(/Personal records/.test(text) && /225 lb × 5 · PR/.test(text) && /✕ 2 of 3 sets hit/.test(text), "strength: PR green + missed set alert chip", text.slice(0, 500));
    t(/Volume vs last time/.test(text) && (await p.$$("#saverun .srb-vcol")).length === 6, "strength: 6-bar Volume vs last time");
    const strengthColors = await p.evaluate(() => ({
      prChip: getComputedStyle(document.querySelector("#saverun .srb-chip.good")).color,
      missChip: getComputedStyle(document.querySelector("#saverun .srb-chip.bad")).color,
      curBar: getComputedStyle(document.querySelector("#saverun .srb-vcol.cur .srb-vbar")).backgroundColor,
      tiles: [...document.querySelectorAll("#saverun .srb-tile span")].map(e => e.innerText.trim()),
      saveTxt: document.querySelector("#saverun .srb-btn-save").innerText.trim()
    }));
    t(strengthColors.prChip === "rgb(48, 209, 88)" && strengthColors.missChip === "rgb(255, 106, 61)", "strength chips dark colors (#30D158 / #FF6A3D)", JSON.stringify(strengthColors));
    t(strengthColors.curBar === "rgb(246, 242, 235)", "strength latest volume bar is Bone in dark", strengthColors.curBar);
    t(!strengthColors.tiles.includes("Shoes") && strengthColors.saveTxt === "Save workout", "strength omits Shoes tile & uses Save workout");
    t(/Heavy legs today, so tomorrow's run stays easy\./.test(text), "strength: Next run plain sentence");
    t(hap.includes("success:SUCCESS"), "strength PR triggers success haptic");
    await p.screenshot({path: path.join(shotDir, "strength-dark-393.png")});
    await ctx.close();

    // Light strength check & screenshot + Night latest bar
    const lSt = await openScenario(() => strengthMe(true), {theme: "light", width: 393, height: 852});
    const lightStr = await lSt.p.evaluate(() => ({
      bg: getComputedStyle(document.querySelector("#saverun")).backgroundColor,
      prChip: getComputedStyle(document.querySelector("#saverun .srb-chip.good")).color,
      missChip: getComputedStyle(document.querySelector("#saverun .srb-chip.bad")).color,
      curBar: getComputedStyle(document.querySelector("#saverun .srb-vcol.cur .srb-vbar")).backgroundColor
    }));
    t(lightStr.prChip === "rgb(30, 158, 71)" && lightStr.missChip === "rgb(217, 72, 26)", "light strength chips (#1E9E47 / #D9481A)", JSON.stringify(lightStr));
    t(lightStr.curBar === "rgb(9, 10, 13)", "strength latest volume bar is Night in light", lightStr.curBar);
    await lSt.p.screenshot({path: path.join(shotDir, "strength-light-393.png")});
    await lSt.ctx.close();

    // Strength WITHOUT PRs
    const noPr = await openScenario(() => strengthMe(false), {theme: "dark", width: 393, height: 852});
    const cardsNoPr = await noPr.p.$$eval("#saverun .srb-card h3", els => els.map(e => e.innerText.trim()));
    t(!cardsNoPr.includes("Personal records"), "strength without PRs hides Personal records card", JSON.stringify(cardsNoPr));
    await noPr.ctx.close();
  }

  // 4. Dark & Light at 320, 393, 430 (and large text) + bottom bar never covering content + light run screenshot
  for (const theme of ["dark", "light"]) {
    for (const [w, h, lt] of [[320, 568, false], [393, 852, false], [393, 852, true], [430, 932, false]]) {
      const {ctx, p} = await openScenario(fullRunMe, {theme, width: w, height: h, largeText: lt});
      if (theme === "light" && w === 393 && !lt) {
        const lc = await p.evaluate(() => ({
          chip: getComputedStyle(document.querySelector("#saverun .srb-chip.good")).color,
          fast: getComputedStyle(document.querySelector("#saverun .srb-sp.fast .srb-sp-p")).color,
          card: getComputedStyle(document.querySelector("#saverun .srb-card")).backgroundColor
        }));
        t(lc.chip === "rgb(30, 158, 71)" && lc.fast === "rgb(30, 158, 71)" && lc.card === "rgb(255, 255, 255)", "light run palette verified", JSON.stringify(lc));
        await p.screenshot({path: path.join(shotDir, "run-light-393.png")});
      }
      const layout = await p.evaluate(async () => {
        const sr = document.querySelector("#saverun");
        sr.scrollTop = sr.scrollHeight;
        await new Promise(r => setTimeout(r, 60));
        const foot = sr.querySelector(".srb-foot").getBoundingClientRect();
        const cards = [...sr.querySelectorAll(".srb-in > section, .srb-in > div.srb-actions")];
        const last = cards[cards.length - 1].getBoundingClientRect();
        const btns = [...sr.querySelectorAll("button")];
        const smallBtns = btns.filter(b => { const r = b.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map(b => b.getAttribute("aria-label") || b.innerText.trim());
        const clipped = [...sr.querySelectorAll(".srb-tile span, .srb-btn-save, .srb-btn-share, .srb-chip")].filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.innerText.trim());
        return {
          overflow: sr.scrollWidth > sr.clientWidth,
          sw: sr.scrollWidth, cw: sr.clientWidth,
          lastBottom: Math.round(last.bottom), footTop: Math.round(foot.top),
          covered: last.bottom > foot.top + 1,
          smallBtns, clipped
        };
      });
      const tag = theme + " " + w + (lt ? " large" : "");
      t(!layout.overflow, tag + ": no horizontal overflow", layout.sw + " vs " + layout.cw);
      t(!layout.covered, tag + ": bottom bar never covers content", "lastBottom=" + layout.lastBottom + " footTop=" + layout.footTop);
      t(layout.smallBtns.length === 0, tag + ": all buttons >= 44pt", JSON.stringify(layout.smallBtns));
      t(layout.clipped.length === 0, tag + ": no clipped labels/chips", JSON.stringify(layout.clipped));
      await ctx.close();
    }
  }
} finally {
  await b.close();
  srv.close();
}

console.log("\n" + (bad ? bad + " FAILED" : "All save screen B tests passed."));
process.exit(bad ? 1 : 0);
