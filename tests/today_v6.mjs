// Today tab v6 layout & data-honesty check:
//   - run day (full data: weather, 3 rings, intervals hero with red/grey effort bars + 2/3 Start + 1/3 Details, Fuel ahead, 2x2 tiles, coach chips)
//   - strength day (main lifts inside hero card, no shape bars)
//   - rest day (calm rest card with stretch routine link, Fuel ahead hidden, Training says Rest)
//   - no watch (empty Recovery ring with "Check in" opening morning check-in; tiles < 2 drop the grid)
//   - no city (weather line hidden completely)
//   - food off (uset.show_food === false: Fuel ring and Fuel ahead hidden)
//   - new member with no data (no blanks, "--", NaN, or made-up numbers; hidden pieces stay hidden)
// Tests all scenarios in dark and light at 320, 393, and 430 widths plus large text (22px root).
// Run: node tests/today_v6.mjs
import {chromium} from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const root = path.resolve(path.join(here, ".."));
const SHOTS = path.resolve(path.join(root, "previews", "today-v6", "shots"));
await import("file:///" + path.join(root, "plan.js").replace(/\\/g, "/"));
const HP = globalThis.HP;

const TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": TYPES[path.extname(p)] || "application/octet-stream"}); r.end(b); });
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-10T14:00:00Z", TODAY = "2026-12-10"; // Thursday
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Find day-of-week patterns relative to TODAY (Thu = dow 3) so today has an interval run, lift, or rest day
function makeProfile(kind){
  // In plan.js: dow 0=Mon..6=Sun. TODAY 2026-12-10 is Thursday -> dow 3.
  const base = {name: "Alex", goal: "half", raceDate: add(TODAY, 84), goalSec: 6300, weekly: 30, longest: 10, prDist: "10k", prSec: 2880,
    days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", weight: 168, heightIn: 69, age: 31, sex: "f",
    start: add(TODAY, -17), built: add(TODAY, -17), pv: 3, peak: 42};
  if (kind === "run"){
    // Find a run profile where TODAY has a workout (intervals/tempo)
    for (const days of [[2, 3, 5, 6], [2, 3, 4, 6], [1, 2, 3, 5, 6], [0, 2, 3, 5, 6]]){
      const p = {...base, days}, pl = HP.buildPlan(p), d = HP.dayOf(pl, TODAY);
      if (d && d.sessions.some(s => s.type === "workout")) return p;
    }
    return base;
  }
  if (kind === "strength"){
    return {...base, goal: "everyday", bodyGoal: "gain", lifts: 3, days: [1, 3, 5], liftDays: [1, 3, 5], cardioDays: [], cardio: "walk", raceDate: null, prDist: null, prSec: 0};
  }
  // rest day
  return {...base, days: [0, 2, 4, 6], liftDays: [1]};
}

const WX_MOCK = (() => {
  const time = [], temp = [];
  for (const d of [TODAY, add(TODAY, 1)]) for (let h = 0; h < 24; h++){
    time.push(d + "T" + String(h).padStart(2, "0") + ":00");
    temp.push(d === TODAY && h >= 17 && h <= 19 ? 44 : 42);
  }
  return {current: {temperature_2m: 42, apparent_temperature: 40, dew_point_2m: 32, weather_code: 0},
    daily: {temperature_2m_min: [38], temperature_2m_max: [48]},
    hourly: {time, temperature_2m: temp, apparent_temperature: temp, dew_point_2m: time.map(() => 32), precipitation_probability: time.map(() => 0), weather_code: time.map(() => 0)}};
})();

const FULL_HEALTH = [1, 2, 3, 4, 5].map(i => ({date: add(TODAY, -i), sleep_h: 7.4, sleep_score: 80, hrv: 54, rhr: 52, steps: 9000, source: "garmin"}))
  .concat([{date: TODAY, sleep_h: 8.1, sleep_score: 86, hrv: 62, rhr: 48, steps: 6240, source: "garmin"}]);
const FULL_ACTS = [1, 2, 4].map((n, i) => ({id: "a" + n, date: add(TODAY, -n), type: "run", name: "Morning Run", mi: 6 + i, minutes: 44 + i * 6, source: "garmin"}));
const FULL_FOOD = [{id: "f1", date: TODAY, meal: "Lunch", name: "Chicken bowl", cal: 850, protein: 52, carbs: 85, fat: 28}];

function buildMe(name){
  const user = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(TODAY, -20)};
  const settings = {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "17:30", n_bed: true, lat: 42.36, lon: -71.06, place: "Boston", show_food: true};
  const base = {user, profile: makeProfile("run"), activities: FULL_ACTS, done: [], health: FULL_HEALTH, food: FULL_FOOD,
    weights: [{date: add(TODAY, -1), lb: 168}], features: {ask: true, ready2: true}, coach: true,
    ai: {on: true, asked: true, needs: false, available: true}, garmin: {available: true, connected: true}, strava: {available: true, connected: false},
    push: {key: "x", devices: 0}, settings};
  if (name === "run") return base;
  if (name === "strength") return {...base, profile: makeProfile("strength"), activities: [{id: "s1", date: add(TODAY, -2), type: "lift", name: "Strength", minutes: 48, source: "garmin"}]};
  if (name === "rest") return {...base, profile: makeProfile("rest")};
  if (name === "nowatch") return {...base, health: [], garmin: {available: true, connected: false}};
  if (name === "nocity") return {...base, settings: {...settings, lat: null, lon: null, place: null}};
  if (name === "foodoff") return {...base, settings: {...settings, show_food: false}};
  if (name === "nodata") return {user: {...user, created: TODAY + "T08:00:00Z"}, profile: {...makeProfile("rest"), prDist: null, prSec: 0, raceDate: null},
    activities: [], done: [], health: [], food: [], weights: [], checkins: [], features: {ask: true}, coach: true,
    ai: {on: true, asked: true, needs: false, available: true}, garmin: {available: true, connected: false}, strava: {available: true, connected: false},
    push: {key: "", devices: 0}, settings: {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "07:00"}};
  throw new Error("unknown scenario: " + name);
}

let bad = 0;
const t = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) bad++; };
const b = await chromium.launch();

async function runCase(scen, width, theme, bigText, saveShot){
  const tag = `${scen}-${width}-${theme}${bigText ? "-big" : ""}`;
  const meData = buildMe(scen);
  const ctx = await b.newContext({viewport: {width, height: width === 320 ? 640 : 852}, deviceScaleFactor: 2, colorScheme: theme, isMobile: true, hasTouch: true, timezoneId: "America/New_York"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, big]) => {
    try {
      localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999");
      localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th);
      localStorage.setItem("hy-actpop", JSON.stringify(["a1", "a2", "a4", "s1"]));
    } catch(e){}
    if (big) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "22px"; });
  }, [theme, bigText]);
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/api\.open-meteo\.com/, r => r.fulfill({json: WX_MOCK}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|geocoding-api|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: meData});
    return r.fulfill({json: {ok: true}});
  });
  await p.goto(ORIGIN + "/");
  await p.waitForSelector(".tdy-rings", {timeout: 15000});
  await p.waitForSelector("#splash", {state: "hidden", timeout: 15000});
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.waitForTimeout(350);

  const info = await p.evaluate(() => {
    const tdy = document.querySelector(".tdy");
    const appText = (tdy ? tdy.innerText : "").trim();
    const q = s => tdy ? tdy.querySelector(s) : null;
    const qa = s => tdy ? [...tdy.querySelectorAll(s)] : [];
    const rings = qa(".tdy-ring-btn");
    const svgs = qa(".tdy-ring-wrap svg").map(s => ({w: +s.getAttribute("width"), h: +s.getAttribute("height"), sw: s.querySelector("circle")?.getAttribute("stroke-width")}));
    const pills = qa(".tdy-hacts .tdy-pill").map(b => { const r = b.getBoundingClientRect(); return {txt: b.innerText.trim(), w: Math.round(r.width), h: Math.round(r.height)}; });
    const ab = document.getElementById("askbar"), abTop = ab && !ab.hidden ? ab.getBoundingClientRect().top : innerHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
    const low = qa("*").reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0);
    window.scrollTo(0, 0);
    const overflow = document.documentElement.scrollWidth > innerWidth;
    const clips = qa("*").filter(el => {
      const s = getComputedStyle(el); if (s.display === "none" || s.visibility === "hidden") return false;
      return el.scrollWidth > el.clientWidth + 2 && s.overflowX !== "auto" && s.overflowX !== "scroll" && el.tagName !== "SVG" && !el.closest("svg");
    }).map(el => el.className || el.tagName);
    return {
      errs: [], text: appText, overflow, clips, lowClear: low <= abTop,
      bg: getComputedStyle(document.body).backgroundColor,
      hasHeader: !!q(".dhead h1 .ttl") && q(".dhead h1 .ttl").textContent === "Today",
      hasProfile: !!q('[data-act="profile"]'),
      hasWx: !!q(".tdy-wx"), wxText: q(".tdy-wx")?.innerText.replace(/\s+/g, " ") || "",
      ringCount: rings.length, svgs,
      hasRecRing: !!q(".tdy-ring-rec"), recText: q(".tdy-ring-rec")?.innerText.replace(/\s+/g, " ") || "",
      hasTrnRing: !!q(".tdy-ring-trn"), trnText: q(".tdy-ring-trn")?.innerText.replace(/\s+/g, " ") || "",
      hasFuelRing: !!q(".tdy-ring-fuel"), fuelText: q(".tdy-ring-fuel")?.innerText.replace(/\s+/g, " ") || "",
      hasHero: !!q(".tdy-hero"), heroRest: !!q(".tdy-hero.is-rest"), heroTitle: q(".tdy-hero-ttl")?.textContent || "",
      hasEffort: !!q(".tdy-hero .effort"), hasLifts: !!q(".tdy-lifts"), hasStretch: !!q(".tdy-rest-link"),
      pills,
      hasFuelAhead: !!q(".tdy-fuelahead"),
      hasGrid: !!q(".tdy-grid"), tileCount: qa(".tdy-grid .tdy-tile").length,
      hasChips: !!q(".tdy-chips"), chipTexts: qa(".tdy-cchip").map(x => x.innerText.trim()),
      hasLegacyRepeat: !!(q(".rcard") || q(".dcd") || q(".wxs") || q(".ci-done"))
    };
  });

  t(errs.length === 0, `${tag}: no page errors${errs.length ? " (" + errs[0] + ")" : ""}`);
  t(!info.overflow, `${tag}: no horizontal overflow`);
  t(info.clips.length === 0, `${tag}: no clipped elements (${info.clips.slice(0, 3).join(", ")})`);
  t(info.lowClear, `${tag}: clears floating coach bar`);
  t(!/\bNaN\b|\bundefined\b|^\s*--\s*$/m.test(info.text), `${tag}: no NaN / undefined / blank -- values`);
  t(info.hasHeader && info.hasProfile && !info.hasLegacyRepeat, `${tag}: header + profile button rendered, legacy repeat cards gone`);
  t(info.svgs.every(s => s.w === 70 && s.h === 70 && s.sw === "7"), `${tag}: rings are 70px with 7px stroke`);

  if (scen === "run"){
    t(info.hasWx && /42° clear/i.test(info.wxText) && /best run window/i.test(info.wxText), `${tag}: weather line matches ("${info.wxText}")`);
    t(info.ringCount === 3 && info.hasFuelRing && /Ready/.test(info.recText), `${tag}: all 3 rings present`);
    t(info.hasHero && info.hasEffort && info.pills.length === 2 && info.pills.every(p => p.h >= 50), `${tag}: run hero with effort bars + 50px Start/Details pills`);
    t(info.pills[0].w > info.pills[1].w * 1.5, `${tag}: Start is ~2/3 width (${info.pills[0].w}px vs ${info.pills[1].w}px)`);
    t(info.hasFuelAhead && info.hasGrid && info.tileCount >= 3, `${tag}: Fuel ahead + metric tiles present`);
    t(info.hasChips && info.chipTexts.includes("Rough night") && info.chipTexts.includes("Swap today"), `${tag}: Rough night & Swap today chips shown`);
  } else if (scen === "strength"){
    t(info.hasHero && info.hasLifts && !info.hasEffort, `${tag}: strength hero shows main lifts instead of shape`);
  } else if (scen === "rest"){
    t(info.heroRest && info.hasStretch && /Rest/.test(info.trnText), `${tag}: rest day shows calm rest card + stretch link`);
    t(!info.hasFuelAhead, `${tag}: rest day hides Fuel ahead`);
  } else if (scen === "nowatch"){
    t(/Check in/.test(info.recText), `${tag}: no watch shows Check in ring`);
    t(!info.hasGrid, `${tag}: <2 tiles drops the 2x2 grid`);
    // Verify tapping Check in opens morning check-in
    await p.click(".tdy-ring-rec"); await p.waitForSelector('[data-act="cisave"]', {timeout: 4000});
    t(await p.locator('[data-act="cisave"]').isVisible(), `${tag}: tapping Check in opens morning check-in`);
  } else if (scen === "nocity"){
    t(!info.hasWx, `${tag}: no city hides weather line`);
  } else if (scen === "foodoff"){
    t(!info.hasFuelRing && !info.hasFuelAhead && info.ringCount === 2, `${tag}: food off hides Fuel ring and Fuel ahead`);
  } else if (scen === "nodata"){
    t(!info.hasWx && /Check in/.test(info.recText) && !info.hasGrid, `${tag}: new member with no data hides missing tiles & weather`);
  }

  if (saveShot){
    fs.mkdirSync(SHOTS, {recursive: true});
    await p.screenshot({path: path.join(SHOTS, saveShot + ".png"), fullPage: true});
  }
  await ctx.close();
}

try {
  // Core 7 scenarios at 393 dark & light (save screenshots) + 320 and 430 widths + large text
  await runCase("run", 393, "dark", false, "today-run-dark");
  await runCase("run", 393, "light", false, "today-run-light");
  await runCase("run", 320, "dark", false);
  await runCase("run", 320, "light", true);
  await runCase("run", 430, "dark", true);
  await runCase("strength", 393, "dark", false, "today-strength-dark");
  await runCase("strength", 393, "light", false, "today-strength-light");
  await runCase("strength", 320, "dark", false);
  await runCase("rest", 393, "dark", false, "today-rest-dark");
  await runCase("rest", 393, "light", false, "today-rest-light");
  await runCase("nowatch", 393, "dark", false, "today-nowatch-dark");
  await runCase("nowatch", 320, "light", false);
  await runCase("nocity", 393, "dark", false);
  await runCase("foodoff", 393, "dark", false);
  await runCase("foodoff", 430, "light", false);
  await runCase("nodata", 393, "dark", false, "today-nodata-dark");
  await runCase("nodata", 393, "light", false, "today-nodata-light");
  await runCase("nodata", 320, "dark", true);
} finally {
  await b.close();
  srv.close();
}
console.log(bad ? "today_v6: " + bad + " FAIL" : "today_v6: all checks pass");
process.exit(bad ? 1 : 0);
