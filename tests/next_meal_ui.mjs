// The next meal's row on Food (Dec 23, 2026, Build 13, features.nextmeal). Mocks the API (test members only): one row at the foot of
// today's calories, the right meal and reason for the hour and what was eaten, Log it opens the add sheet on that meal; nothing on other
// days, when it's held, or after a full day. Fits 320 to 430 wide, dark and light, large text.
// Run: node tests/next_meal_ui.mjs   (SHOTS=<dir> saves 393 pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "";
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + srv.address().port;
const FONT = fs.readFileSync(path.join(root, "ios/fonts/fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + O + "/ios/fonts/") + (SHOTS ? ':root{--f-body:"Inter",sans-serif!important}' + (process.env.CSS || "") : "");
let bad = 0, n = 0; const t = (ok, name) => { n++; if (!ok || process.env.VERBOSE) console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const TODAY = "2026-12-21", add = (d, k) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const base = {name: "Alex", days: [0, 2, 4, 6], longDay: 6, weekly: 22, longest: 8, prDist: "10k", prSec: 3000, lifts: 2, liftDays: [1, 3], liftExp: "Some", weight: 160, start: add(TODAY, -21), built: add(TODAY, -21), pv: 3, age: 30};
const race = (days, o) => ({...base, goal: "half", raceDate: add(TODAY, days), raceName: "River City Half", goalSec: 6600, ...o});
const F = (meal, name, cal, protein, carbs, fat) => ({meal, name, cal, protein, carbs, fat});
const OATS = F("Breakfast", "Oatmeal with berries", 420, 14, 70, 9), BOWL = F("Lunch", "Chicken rice bowl", 680, 45, 80, 16), WRAP = F("Lunch", "Turkey wrap", 380, 28, 40, 11), PIZZA = F("Lunch", "Pizza, 4 slices", 1500, 55, 170, 62);
const past = ms => [1, 2, 3, 4, 5].flatMap(k => ms.map(m => ({...F(m, "Usual " + m.toLowerCase(), 600, 35, 70, 18), date: add(TODAY, -k)})));
const SC = {
  "man 24 marathon, light lunch": {p: race(83, {goal: "marathon", sex: "m", age: 24, weekly: 40, weight: 170}), hour: 16, food: [OATS, WRAP], meal: "Dinner", has: /Dinner: about [\d,]+ cal[\s\S]*Bigger than usual/},
  "woman 45, usual day": {p: race(83, {sex: "f", age: 45, weight: 140}), hour: 16, food: [OATS, BOWL], meal: "Dinner", has: /Dinner: about [\d,]+ cal\n\d+ g protein · \d+ g carbs/},
  "woman 33, big lunch": {p: race(83, {sex: "f", age: 33, weight: 135}), hour: 16, food: [OATS, PIZZA], meal: "Dinner", has: /Most of today's target is eaten\. Still have dinner\./},
  "man 67, no lunch logged": {p: race(40, {goal: "5k", goalSec: undefined, sex: "m", age: 67, weekly: 8, longest: 3}), hour: 16, food: [OATS], meal: "Dinner", has: /Lunch isn't logged, so this leaves room for it\./},
  "skips breakfast": {p: race(83, {sex: "f", age: 29}), hour: 8, food: [], past: past(["Lunch", "Dinner"]), meal: "Lunch", has: /Lunch: about/, no: /Breakfast: about/},
  "morning": {p: race(83, {sex: "m", age: 52}), hour: 8, food: [], meal: "Breakfast", has: /Breakfast: about[\s\S]*A usual breakfast for today's target/},
  "evening, room left": {p: race(83, {sex: "m", age: 38}), hour: 20, food: [OATS, BOWL, F("Dinner", "Pasta", 700, 40, 90, 18)], meal: "Snack", has: /A snack: about \d+ cal[\s\S]*Only if you're hungry/},
  "full day": {p: race(83, {sex: "m", age: 30}), hour: 20, food: [OATS, PIZZA, F("Dinner", "Pasta", 1300, 40, 160, 40)], none: 1},
  held: {p: race(83, {sex: "f", age: 45}), hour: 16, food: [OATS, BOWL], none: 1, off: 1},
};
const health = [...Array(15)].map((_, i) => ({date: add(TODAY, i - 14), sleep_h: 7.4, rhr: 52, hrv: i === 14 ? 70 : 62, steps: 7000 + i * 90, source: "garmin"}));
const T = [...Array(72)].map((_, h) => 40 + (h % 24 > 12 && h % 24 < 18 ? 6 : 0)), z = v => T.map(() => v);
const FC = {current: {temperature_2m: 42, apparent_temperature: 42, dew_point_2m: 30, weather_code: 0}, daily: {temperature_2m_min: [34], temperature_2m_max: [48]}, hourly: {time: T.map((_, h) => add(TODAY, Math.floor(h / 24)) + "T" + String(h % 24).padStart(2, "0") + ":00"), temperature_2m: T, apparent_temperature: T, dew_point_2m: z(30), precipitation_probability: z(0), weather_code: z(0), wind_speed_10m: z(4)}};
const me = (S, on, p = S.p) => ({user: {id: "u1", name: "Alex Test", email: "u1@t.test", created: base.start + "T06:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: p, activities: [], done: [], lifts: [], features: {ask: true, nextmeal: !!on}, coach: true,
  ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: true}, health, food: S.food.map((x, i) => ({id: "f" + i, date: TODAY, ...x})).concat((S.past || []).map((x, i) => ({id: "p" + i, ...x}))), devices: [], push: {key: "", devices: 0},
  settings: {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "17:00", lat: 40.7, lon: -74, place: "Test City", }});
const b = await chromium.launch();
const shutAll = async p => { for (let i = 0; i < 5; i++){ if (!await p.evaluate(() => { const k = document.querySelector(".back:not(.out):not([data-gone])"); if (!k) return false; const x = k.querySelector('[data-act="close"],[aria-label="Close"],.x'); x ? x.click() : k.click(); return true; })) return; await p.waitForTimeout(500); } };
async function run(name, w, th, big){
  const S = SC[name], tag = name + " " + w + " " + th + (big ? " large text" : ""), pic = SHOTS && w === 393 && !big;
  const ctx = await b.newContext({viewport: {width: w, height: 852}, deviceScaleFactor: pic ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: th, timezoneId: "America/New_York", locale: "en-US"}), p = await ctx.newPage();
  try {
    await ctx.clock.setFixedTime(new Date(TODAY + "T" + String(S.hour).padStart(2, "0") + ":30:00-05:00")); p.on("pageerror", e => t(false, tag + ": page error " + e.message));
    await ctx.addInitScript(([th, css, big]) => { const s = localStorage; s.setItem("hp-token", "t"); s.setItem("hy-nask", String(Date.now())); s.setItem("hy-ftour", "1"); s.setItem("hy-nonew", "1"); s.setItem("hy-new", "9999"); s.setItem("hy-theme", th);
      document.addEventListener("DOMContentLoaded", () => { const e = document.createElement("style"); e.textContent = css + (big ? "html{font-size:175%!important}" : ""); document.head.appendChild(e); }); }, [th, FONT, big]);
    await p.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === O) return r.continue(); if (/open-meteo/.test(u.host)) return r.fulfill({json: FC});
      if (/workers\.dev$|^api\./.test(u.host)) return r.fulfill({json: u.pathname === "/api/me" ? me(S, !S.off) : u.pathname === "/api/founding" ? {left: 48, max: 100, members: 52} : {}}); return r.abort(); });
    const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 47, bottom: 34, left: 0, right: 0}}).catch(() => {});
    await p.goto(O + "/"); await p.waitForSelector(".tdy.t6", {timeout: 20000}); await p.waitForTimeout(1500); await shutAll(p); if (pic) await p.waitForTimeout(3000);
    const snap = async k => { if (!pic) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name.replace(/[ ,:]+/g, "-") + "-" + k + "-" + th + ".png")}); };
    const look = sel => p.evaluate(sel => { const W = innerWidth, s = document.querySelector(sel); if (!s) return {txt: "", gone: true}; const vis = [...s.querySelectorAll("*")].filter(e => !e.closest("svg") && e.offsetParent);
      return {txt: s.innerText, over: vis.filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName), out: vis.filter(e => e.getBoundingClientRect().right > W + 1 || e.getBoundingClientRect().left < -1).map(e => e.className || e.tagName), side: document.documentElement.scrollWidth > W + 1}; }, sel);
    const clean = v => !v.gone && !v.over.length && !v.out.length && !v.side && !/NaN|undefined|null|Infinity/.test(v.txt), why = v => JSON.stringify([v.gone, v.over, v.out, v.side]);
    await p.click('#tabbar [data-tab="food"]'); await p.waitForSelector(".fz-hero"); await p.waitForTimeout(900);
    const cards = await p.$$eval(".fz .fd-box", e => e.length), v = await look(".fz-hero"), row = await p.$$eval(".fz-nx", e => e.length); t(clean(v), tag + ": today's calories fit " + why(v)); await snap("food");
    if (S.none){ t(!row, tag + ": no next meal row"); return; }
    t(row === 1, tag + ": one row, in the calories box (" + cards + " boxes)"); t(S.has.test(v.txt) && !(S.no && S.no.test(v.txt)), tag + ": the right meal and reason: " + JSON.stringify(v.txt.slice(-160)));
    const box = await p.$eval(".fz-nx .fz-log", e => { const r = e.getBoundingClientRect(); return [r.width, r.height, e.getAttribute("aria-label")]; }); t(box[0] >= 44 && box[1] >= 44 && box[2] === "Log " + (S.meal === "Snack" ? "a snack" : S.meal.toLowerCase()), tag + ": Log it is easy to tap and named " + box);
    await p.$eval(".fz-nx .fz-log", e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(300); await p.click(".fz-nx .fz-log"); await p.waitForTimeout(700); t(await p.evaluate(m => { const c = document.querySelector('[data-act="fmeal"][aria-checked="true"]'), l = document.querySelector("#food-meal"); return (c ? c.dataset.m : l ? l.value : "") === m; }, S.meal), tag + ": Log it opens the add sheet on that meal"); await shutAll(p);
    await p.$eval('.fd-d[data-date="' + add(TODAY, -1) + '"]', e => e.click()); await p.waitForTimeout(300); t(!(await p.$(".fz-nx")), tag + ": nothing on another day");
  } catch (e){ t(false, tag + ": " + e.message.split("\n")[0]); } finally { await ctx.close(); }
}
const jobs = []; for (const k of Object.keys(SC)) for (const th of ["dark", "light"]) jobs.push([k, 393, th]);
for (const k of ["man 24 marathon, light lunch", "man 67, no lunch logged", "woman 33, big lunch"]) for (const w of [320, 430]) for (const big of [false, true]) jobs.push([k, w, "dark", big]);
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await run(...jobs.shift()); }));
await b.close(); srv.close(); console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " next meal screen checks passed"); process.exit(bad ? 1 : 0);
