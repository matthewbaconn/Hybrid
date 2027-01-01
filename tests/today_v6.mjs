// Today v6 (Dec 21, 2026, Boss approved the A+B combined design for Build 11). Mocks the API and the forecast in the browser
// (test members only, no live data). For a run day, a strength day, a rest day, no watch, no city, a member with no data
// and a day-one member, in dark and light, at 320, 393 and 430 wide, at normal text and at the largest text the app allows
// (1.75x, a CSS proxy for Dynamic Type):
//   - the date, the Today title, the rings card and the session (or rest) card are there; nothing reads "--", NaN,
//     undefined or a blank number; pieces without data are hidden (tiles without numbers); without a city the weather line asks for one
//   - nothing runs off the right edge (no element wider than its box, no page scrolling sideways), no text is ellipsized,
//     and the last row clears the coach bar and the tab bar when scrolled to the bottom
//   - the removed repeats are gone (countdown bar, quick tiles, readiness card, weather card); the Recovery ring opens
//     Progress > Recovery, or the check-in when there's no score; Start and Details are on the session card
// Run: node tests/today_v6.mjs   (ROOT=<dir> serves another copy, SHOTS=<dir> saves pictures)
import {mockWx} from "./wx_mock.mjs";
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
const here = fileURLToPath(new URL("../", import.meta.url));
const root = process.env.ROOT ? path.resolve(process.env.ROOT) : here, SHOTS = process.env.SHOTS || "";
await import(pathToFileURL(path.join(root, "plan.js"))); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.existsSync(path.join(root, "ios", "fonts", "fonts.css")) ? fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/") : "";
let bad = 0, n = 0; const t = (ok, name) => { n++; if (!ok || process.env.VERBOSE) console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, k) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + k); return iso(x); };
const td = (new Date(today + "T12:00:00").getDay() + 6) % 7, wd = k => (td + k) % 7;
// a member whose plan started three weeks ago, with today's session of the wanted kind (or a rest day)
function profile(kind){
  const tries = kind === "rest" ? [[1, 3, 5], [2, 4, 6], [1, 2, 4, 6]] : [[0, 2, 4, 5], [0, 1, 3, 5], [0, 3, 5], [0, 2, 5], [0, 1, 4], [0, 2, 4]];
  for (const ks of tries) for (const goal of ["half", "10k", "marathon"]) for (const lifts of [0, 2]) {
    const days = ks.map(wd), start = add(HP.mondayOf(today), -21);
    const p = kind === "lift" ? {...HP.frProfile({kind: "lift", body: "gain", days, longDay: days[days.length - 1]}, start), start, built: start, name: "Lee"}
      : {name: "Casey", goal, raceDate: add(today, 84), days, longDay: days[days.length - 1], weekly: 22, longest: 8, prDist: "10k", prSec: 3000, goalSec: goal === "half" ? 6600 : undefined,
        lifts, liftDays: lifts ? [wd(1), wd(3)] : [], liftExp: "Some", weight: 160, start, built: start, pv: 3, age: 30};
    const s = (HP.dayOf(HP.buildPlan(p), today) || {sessions: []}).sessions[0];
    if (kind === "rest" ? !s : s && (kind === "lift" ? s.type === "lift" : ["easy", "long", "workout"].includes(s.type))) return p;
  }
  throw new Error("no profile for " + kind);
}
const health = () => { const out = []; for (let k = 14; k >= 0; k--) out.push({date: add(today, -k), sleep_h: 7 + (k % 3) * .4, rhr: 52 + (k % 2), hrv: 60 + (k % 4) * 2 + (k ? 0 : 8), steps: 7000 + k * 90, bb: 60 + (k % 5) * 2, source: "garmin"}); return out; };
const forecast = () => { const time = [], T = []; for (let d = 0; d < 3; d++) for (let h = 0; h < 24; h++){ time.push(add(today, d) + "T" + String(h).padStart(2, "0") + ":00"); T.push(40 + (h > 12 && h < 18 ? 6 : 0)); }
  return {current: {temperature_2m: 42, apparent_temperature: 42, dew_point_2m: 30, weather_code: 0}, daily: {temperature_2m_min: [34], temperature_2m_max: [48]}, hourly: {time, temperature_2m: T, apparent_temperature: T, dew_point_2m: T.map(() => 30), precipitation_probability: T.map(() => 0), weather_code: T.map(() => 0), wind_speed_10m: T.map(() => 4)}}; };
// scenarios: [name, kind, options]
const SC = [
  ["run day", "run", {watch: true, city: true}],
  ["strength day", "lift", {watch: true, city: true}],
  ["rest day", "rest", {watch: true, city: true}],
  ["no watch", "run", {city: true}],
  ["no city", "run", {watch: true}],
  ["no data", "run", {}],
  ["day one", "run", {dayOne: true}],
];
// every session on the days before today checked off (from three weeks back), so the week ring and "trained" are real
const pastDone = prof => { const pl = HP.buildPlan(prof), out = []; for (let k = 1; k <= 21; k++){ const d = add(today, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => out.push(d + "-" + i)); } return out; };
const me = (prof, o) => ({user: {id: "u1", name: prof.name + " Test", email: "u1@t.test", created: o.dayOne ? today + "T06:00:00Z" : prof.start + "T06:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: prof,
  activities: [], done: o.dayOne ? [] : pastDone(prof), lifts: [], features: {ask: true, rough: true, ready2: true}, coach: true, ai: {on: true, asked: true, needs: false, available: true},
  strava: {available: true, connected: false}, garmin: o.watch ? {available: true, connected: true, workouts: null} : {available: true, connected: false}, health: o.watch ? health() : [], food: [], devices: [],
  push: {key: "", devices: 0}, settings: {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "17:00", ...(o.city ? {lat: 40.7, lon: -74, place: "Test City"} : {})}});
const b = await chromium.launch();
async function open(prof, o, w, theme){
  const ctx = await b.newContext({viewport: {width: w, height: 852}, colorScheme: theme, deviceScaleFactor: SHOTS ? 2 : 1}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(([th, css]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){}
    if (css) document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }); }, [theme, FONT_CSS]);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|geocoding/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname; return r.fulfill({json: u === "/api/me" ? me(prof, o) : u === "/api/founding" ? {left: 48, max: 100, members: 52} : {}}); });
  await mockWx(p, forecast());
  await p.goto(ORIGIN + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {});
  await p.waitForSelector(".tdy.t6", {timeout: 8000}).catch(() => {});
  await p.waitForTimeout(o.city ? 900 : 500);
  return {p, ctx};
}
// layout: overflow, ellipsis, bad text, and the bottom clears the coach bar and the tab bar
const audit = p => p.evaluate(() => {
  const root = document.querySelector(".tdy.t6"); if (!root) return {missing: true};
  const over = [], ell = [];
  root.querySelectorAll("*").forEach(e => { const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.closest("svg") || e.closest(".vh,.sr")) return;
    if (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== "auto" && cs.overflowX !== "scroll" && e.clientWidth > 0) over.push((e.className && e.className.baseVal === undefined ? e.className : e.tagName) + ":" + e.scrollWidth + ">" + e.clientWidth);
    if (cs.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1) ell.push(String(e.className)); });
  const r = root.getBoundingClientRect(), outside = [...root.querySelectorAll(".t6card,.t6hero,.t6tile,.t6wx,.t6pill,.t6btn,.t6ring")].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > innerWidth + 1); }).map(e => e.className);
  const txt = root.innerText;
  return {over, ell, outside, sideways: document.documentElement.scrollWidth > innerWidth + 1, bad: /(^|\s)(--|NaN|undefined|null|Infinity)(\s|$)|NaN|undefined/.test(txt) ? txt.match(/.{0,20}(--|NaN|undefined|null|Infinity).{0,20}/)[0] : "",
    has: s => 0, rings: root.querySelectorAll(".t6ring").length, hero: !!root.querySelector(".t6hero"), rest: !!root.querySelector(".t6rest"), start: !!root.querySelector('.t6hero [data-act="t6start"],.t6hero [data-act="d1start"]'), det: !!root.querySelector('.t6hero [data-scr="session"]'),
    lifts: !!root.querySelector(".t6lifts"), shape: !!root.querySelector(".t6shape .effort"), wx: !!root.querySelector(".t6wx"), wxTxt: (root.querySelector(".t6wx") || {}).innerText || "", fuel: !!root.querySelector(".t6fuel"), tiles: root.querySelectorAll(".t6tile").length,
    chips: [...root.querySelectorAll(".t6pill")].map(e => e.textContent), title: (root.querySelector(".t6head .ttl") || {}).textContent, date: (root.querySelector(".t6head .ddate") || {}).textContent,
    old: ["#d-ready .ci-done", ".dcd", ".dquick", ".dwx", ".readycard", ".rdy2", ".dfuel", ".dtiles"].filter(s => root.querySelector(s)),
    recAct: (root.querySelector(".t6ring") || {dataset: {}}).dataset.act, recTab: (root.querySelector(".t6ring") || {dataset: {}}).dataset.tab,
    empty: [...root.querySelectorAll(".t6tv,.t6rg b,.t6t,.t6rl")].filter(e => !e.textContent.trim() && !e.querySelector("svg")).length };
});
const clears = p => p.evaluate(async () => { window.scrollTo(0, document.documentElement.scrollHeight); await new Promise(r => setTimeout(r, 300));
  const els = [...document.querySelectorAll(".tdy.t6 .ds")].filter(e => e.offsetHeight), last = els[els.length - 1]; if (!last) return true;
  const lb = last.getBoundingClientRect().bottom, ask = document.querySelector("#askbar:not([hidden])"), tab = document.querySelector("#tabbar");
  const top = Math.min(ask ? ask.getBoundingClientRect().top : innerHeight, tab ? tab.getBoundingClientRect().top : innerHeight);
  return lb <= top + 1; });
try {
  for (const [name, kind, o] of (process.env.ONLYFULL ? [] : SC)){
    const prof = profile(kind);
    for (const theme of ["dark", "light"]) for (const w of [320, 393, 430]) for (const big of [false, true]){
      const tag = name + " " + theme + " " + w + (big ? " large text" : "");
      const {p, ctx} = await open(prof, o, w, theme);
      if (big){ await p.addStyleTag({content: "html{font-size:175%!important}"}); await p.waitForTimeout(150); }
      const v = await audit(p);
      if (v.missing){ t(false, tag + ": Today v6 didn't render"); await ctx.close(); continue; }
      t(!v.over.length && !v.outside.length && !v.sideways, tag + ": nothing runs off the edge " + JSON.stringify({over: v.over.slice(0, 4), outside: v.outside.slice(0, 4), sideways: v.sideways}));
      t(!v.ell.length, tag + ": no text cut off with an ellipsis " + JSON.stringify(v.ell.slice(0, 3)));
      t(!v.bad && !v.empty, tag + ": no blanks, dashes or NaN " + JSON.stringify(v.bad || v.empty));
      t(v.title === "Today" && /^([A-Z][a-z]+day|[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+.*(·.*(days?|today)|Week \d+ · [A-Z]))/.test(v.date || ""), tag + ": date and title");
      t(!v.old.length, tag + ": the old repeats are gone " + JSON.stringify(v.old));
      t(await clears(p), tag + ": the last row clears the coach bar and the tab bar");
      if (w === 393 && !big){
        t(v.rings === (o.noFuel ? 2 : 3), tag + ": three rings");
        t(v.wx === !o.dayOne, tag + ": weather line " + (!o.dayOne ? "shows" : "is hidden") + " " + JSON.stringify(v.wxTxt));
        if (!o.city && !o.dayOne) t(/Add your city/.test(v.wxTxt), tag + ": no city: the weather line asks for a city " + JSON.stringify(v.wxTxt));
        if (o.city && !o.dayOne) t(/^\d+°/.test(v.wxTxt.replace(/^\W+/, "")) && /best (today|tomorrow)/.test(v.wxTxt), tag + ": weather reads like 42° clear · best today 8–11 AM " + JSON.stringify(v.wxTxt));
        if (kind === "rest") t(v.rest && !v.start && !v.fuel, tag + ": a rest card, no Start, no Fuel ahead");
        else t(v.hero && v.start && v.det, tag + ": session card with Start and Details");
        if (kind === "lift") t(v.lifts && !v.shape, tag + ": strength shows the main lifts");
        if (kind === "run") t(!o.dayOne ? v.fuel : !v.fuel, tag + ": Fuel ahead " + (o.dayOne ? "waits for the first workout" : "shows"));
        t(o.watch && !o.dayOne ? v.tiles >= 2 : v.tiles === 0 || v.tiles >= 2, tag + ": tiles " + v.tiles);
        t(o.watch ? v.recAct === "t6rec" : v.recAct === "ringsci", tag + ": the Recovery ring opens " + (o.watch ? "today's recovery" : "the check-in"));
        if (kind !== "rest") t(v.chips.includes("Rough night"), tag + ": coach chips " + JSON.stringify(v.chips));
        if (SHOTS && (w === 393)){ fs.mkdirSync(SHOTS, {recursive: true}); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({path: path.join(SHOTS, name.replace(/ /g, "-") + "-" + theme + ".png")}); await p.screenshot({path: path.join(SHOTS, name.replace(/ /g, "-") + "-" + theme + "-full.png"), fullPage: true}); }
      }
      await ctx.close();
    }
  }
  // FULL=<dir>: one picture of the whole Today, top to bottom, with the coach bar and tab bar at the end (393 wide)
  if (process.env.FULL) for (const theme of ["dark", "light"]){ const {p, ctx} = await open(profile("run"), {watch: true, city: true}, 393, theme);
    fs.mkdirSync(process.env.FULL, {recursive: true}); await p.screenshot({path: path.join(process.env.FULL, "today-top-" + theme + ".png")});
    const h = await p.evaluate(() => document.documentElement.scrollHeight); await p.setViewportSize({width: 393, height: h}); await p.waitForTimeout(500);
    fs.mkdirSync(process.env.FULL, {recursive: true}); await p.screenshot({path: path.join(process.env.FULL, "today-full-" + theme + ".png")}); await ctx.close(); }
  // taps: Recovery ring > Progress > Recovery; no-watch ring > the check-in opens on Today; Start opens the phone coach or the timer
  for (const theme of ["dark", "light"]) for (const w of [320, 393, 430]){
    const {p, ctx} = await open(profile("run"), {watch: true, city: true}, w, theme);
    await p.click(".tdy.t6 .t6ring >> nth=0"); await p.waitForTimeout(600);
    t(await p.evaluate(() => {
      const sheet = document.querySelector(".sheet.t6recs");
      const styled = el => el && getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)" && getComputedStyle(el).borderTopWidth === "0px";
      const feel = sheet?.querySelector('[data-act="askfeel"]');
      return styled(feel) && getComputedStyle(feel).display === "flex" && ["sleep", "hrv", "rhr"].every(key => {
        const stat = sheet.querySelector('[data-act="rstat"][data-k="' + key + '"]');
        return styled(stat) && stat.querySelector(".l").getBoundingClientRect().top >= stat.querySelector(".v").getBoundingClientRect().bottom;
      });
    }), theme + " " + w + ": styled recovery buttons with labels below values");
    if (SHOTS) await p.screenshot({path: path.join(SHOTS, "recovery-" + theme + "-" + w + ".png")});
    t(await p.evaluate(() => { const s = document.querySelector(".back:not(.out) .sheet.t6recs"); return !!s && /\d/.test(s.innerText) && !!s.querySelector('[data-act="t6rectrend"]'); }), "Recovery ring opens today's recovery card (watch numbers and the coach's note), with Recovery trends");
    t(await p.evaluate(() => {
      const sheet = document.querySelector(".sheet.t6recs");
      const entrance = getComputedStyle(sheet).animationName;
      sheet.querySelector('[aria-label="Close"]').click();
      return entrance === "ui-up" && getComputedStyle(sheet).animationName === "sh-down";
    }), theme + " " + w + ": one slide in and one slide out");
    await p.waitForSelector(".back.t6detail", {state: "detached"});
    if (w === 393){
      await p.emulateMedia({reducedMotion: "reduce"});
      await p.click(".tdy.t6 .t6ring >> nth=0");
      t(await p.evaluate(() => {
        const sheet = document.querySelector(".sheet.t6recs");
        const still = [sheet, sheet.parentElement].every(el => getComputedStyle(el).animationName === "none");
        sheet.querySelector('[aria-label="Close"]').click();
        return still && !sheet.isConnected;
      }), theme + ": reduced motion opens and closes recovery immediately");
      await p.emulateMedia({reducedMotion: "no-preference"});
    }
    await p.click(".tdy.t6 .t6ring >> nth=0");
    await p.click('.sheet.t6recs [data-act="askfeel"]');
    await p.waitForSelector(".back.t6detail .sheet.asks");
    t(await p.locator(".back .sheet").count() === 1, theme + " " + w + ": coach replaces recovery");
    await p.click(".sheet.asks .ask-x");
    await p.waitForSelector(".back.t6detail", {state: "detached"});
    await p.click(".tdy.t6 .t6ring >> nth=0");
    await p.click('.sheet.t6recs [data-act="t6rectrend"]'); await p.waitForTimeout(700);
    t(await p.evaluate(() => /Resting heart rate|HRV/.test(document.querySelector("#app").innerText)), "Recovery trends opens Progress > Recovery");
    await ctx.close(); }
  { const {p, ctx} = await open(profile("run"), {city: true}, 393, "dark");
    await p.click(".tdy.t6 .t6ring >> nth=0"); await p.waitForTimeout(500);
    t(await p.evaluate(() => !!document.querySelector(".tdy.t6 #d-ready .ci")), "no watch: the Recovery ring opens the morning check-in on Today");
    await ctx.close(); }
  { const {p, ctx} = await open(profile("run"), {watch: true, city: true}, 393, "dark");
    t(await p.evaluate(() => [...document.querySelectorAll(".tdy.t6 .t6rl")].map(e => e.textContent).join(",") === "Recovery,This week,Fuel"), "rings: Recovery, This week, Fuel (the workout time lives on the session card only)");
    t(await p.evaluate(() => /sleep/i.test((document.querySelector(".tdy.t6 .t6why") || {}).textContent || "")), "a line under the rings says why the recovery score is what it is");
    await p.click('.tdy.t6 .t6add'); await p.waitForTimeout(700);
    t(await p.evaluate(() => !!document.querySelector(".back:not(.out) .sheet")), "+ Add food under the rings opens the add-food sheet");
    await ctx.close(); }
  { const {p, ctx} = await open(profile("run"), {watch: true, city: true}, 393, "dark");
    await p.click('.tdy.t6 .t6ring >> nth=2'); await p.waitForTimeout(700);
    t(await p.evaluate(() => !!document.querySelector(".back:not(.out) .sheet")), "the Fuel ring opens the add-food sheet");
    await p.click('.back.t6detail .fa-hd [aria-label="Close"]');
    await p.waitForSelector(".back.t6detail", {state: "detached"});
    await ctx.close(); }
  { const {p, ctx} = await open(profile("run"), {watch: true, city: true}, 393, "light");
    await p.click('.tdy.t6 [data-act="t6start"]'); await p.waitForTimeout(600);
    t(await p.evaluate(() => !!document.querySelector("#player, .gt, .back:not(.out) .sheet")), "Start opens the workout on the phone");
    await ctx.close(); }
  { const {p, ctx} = await open(profile("run"), {watch: true, city: true}, 393, "dark");
    await p.click('.tdy.t6 .t6hero [data-scr="session"]'); await p.waitForTimeout(500);
    t(await p.evaluate(() => !!document.querySelector('#app [data-act="skipday"]') && !!document.querySelector('#app [data-act="play"]')), "Details opens the session, with move and skip");
    await ctx.close(); }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " Today v6 checks passed");
process.exit(bad ? 1 : 0);
