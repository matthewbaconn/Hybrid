// Effort out of 10 and the VO2 max estimate (Dec 23, 2026, Build 13). Mocks the API (test members only):
//   - on (features.effort): Progress > Training time shows one VO2 max line and opens the Training load screen with the estimate, where it came
//     from and people their age; a workout's page shows its effort as one row. Runners only; with nothing to go on it says how to get one
//   - off: both screens read as they did
// Run: node tests/effort_ui.mjs   (SHOTS=<dir> saves 393 pictures, dark and light)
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
const SC = {
  "woman 45, watch": {p: race(83, {sex: "f", age: 45, prDist: undefined, prSec: undefined}), pace: 650, hr: 146, has: /Well above average for women in their 40s[\s\S]*From pace and heart rate on \d+ recent runs\. It uses a max heart rate guessed from your age\.[\s\S]*Set your max heart rate/},
  "man 24, 5K": {p: race(83, {sex: "m", age: 24}), pace: 540, hr: 150, extra: {type: "run", name: "Campus 5K race", mi: 3.11, minutes: 21.5, avg_hr: 182}, has: /About average for men in their 20s[\s\S]*From your 5K in 21:30/},
  "man 67, first 5K": {p: race(40, {goal: "5k", goalSec: undefined, prDist: undefined, prSec: undefined, paceUnknown: 1, sex: "m", age: 67, weekly: 8, longest: 3}), pace: 800, hr: 128, has: /for men in their 60s/},
  "no sex given, km": {p: race(83, {sex: "x"}), metric: 1, pace: 620, hr: 140, has: /From the 10K time you gave us, 50:00/, no: /for (wo)?men/},
  "no heart rate": {p: race(83, {prDist: undefined, prSec: undefined, sex: "f"}), pace: 700, hr: 0, none: 1, has: /No estimate yet[\s\S]*Record a 5K/, no: /Strava/},
  "Strava only": {p: race(83, {prDist: undefined, prSec: undefined, sex: "f"}), pace: 700, hr: 145, src: "strava", none: 1, has: /No estimate yet[\s\S]*Runs from Strava don't count here/},
  off: {p: race(83, {sex: "f", age: 45}), pace: 650, hr: 146, off: 1},
};
const acts = S => { const pl = HP.buildPlan(S.p), o = []; for (let k = 1; k <= 21; k++){ const d = add(TODAY, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => { const l = s.type === "lift"; if (l || s.mi) o.push({id: "a" + d + i, date: d, type: l ? "lift" : "run", name: l ? "Strength" : "Morning run", mi: l ? 0 : s.mi, minutes: l ? 45 : Math.round(s.mi * S.pace / 60 * 10) / 10, avg_hr: l ? 0 : S.hr, source: l ? "garmin" : S.src || "garmin"}); }); }
  if (S.extra) o.push({id: "race1", date: add(TODAY, -9), source: "garmin", ...S.extra}); o.sort((a, b) => b.date.localeCompare(a.date)); const r = o.filter(a => a.type === "run"); if (r[1]) r[1].rpe = 8; return o; };
const done = p => { const pl = HP.buildPlan(p), o = []; for (let k = 1; k <= 21; k++){ const d = add(TODAY, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => o.push(d + "-" + i)); } return o; };
const health = [...Array(15)].map((_, i) => ({date: add(TODAY, i - 14), sleep_h: 7.4, rhr: 52, hrv: i === 14 ? 70 : 62, steps: 7000 + i * 90, source: "garmin"}));
const T = [...Array(72)].map((_, h) => 40 + (h % 24 > 12 && h % 24 < 18 ? 6 : 0)), z = v => T.map(() => v);
const FC = {current: {temperature_2m: 42, apparent_temperature: 42, dew_point_2m: 30, weather_code: 0}, daily: {temperature_2m_min: [34], temperature_2m_max: [48]}, hourly: {time: T.map((_, h) => add(TODAY, Math.floor(h / 24)) + "T" + String(h % 24).padStart(2, "0") + ":00"), temperature_2m: T, apparent_temperature: T, dew_point_2m: z(30), precipitation_probability: z(0), weather_code: z(0), wind_speed_10m: z(4)}};
const me = (S, metric, on, p = S.p) => ({user: {id: "u1", name: "Alex Test", email: "u1@t.test", created: base.start + "T06:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: p, activities: acts(S), done: done(p), lifts: [], features: {ask: true, effort: !!on}, coach: true,
  ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: true}, health, food: [], devices: [], push: {key: "", devices: 0},
  settings: {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "17:00", lat: 40.7, lon: -74, place: "Test City", ...(metric ? {units_pref: "metric"} : {})}});
const b = await chromium.launch();
const shutAll = async p => { for (let i = 0; i < 5; i++){ if (!await p.evaluate(() => { const k = document.querySelector(".back:not(.out):not([data-gone])"); if (!k) return false; const x = k.querySelector('[data-act="close"],[aria-label="Close"],.x'); x ? x.click() : k.click(); return true; })) return; await p.waitForTimeout(500); } };
async function run(name, w, th, big){
  const S = SC[name], metric = !!S.metric, tag = name + " " + w + " " + th + (big ? " large text" : ""), pic = SHOTS && w === 393 && !big;
  const ctx = await b.newContext({viewport: {width: w, height: 852}, deviceScaleFactor: pic ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: th, timezoneId: "America/New_York", locale: "en-US"}), p = await ctx.newPage();
  try {
    await ctx.clock.setFixedTime(new Date(TODAY + "T14:00:00Z")); p.on("pageerror", e => t(false, tag + ": page error " + e.message));
    await ctx.addInitScript(([th, css, big]) => { const s = localStorage; s.setItem("hp-token", "t"); s.setItem("hy-nask", String(Date.now())); s.setItem("hy-ftour", "1"); s.setItem("hy-nonew", "1"); s.setItem("hy-new", "9999"); s.setItem("hy-theme", th);
      document.addEventListener("DOMContentLoaded", () => { const e = document.createElement("style"); e.textContent = css + (big ? "html{font-size:175%!important}" : ""); document.head.appendChild(e); }); }, [th, FONT, big]);
    await p.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === O) return r.continue(); if (/open-meteo/.test(u.host)) return r.fulfill({json: FC});
      if (/workers\.dev$|^api\./.test(u.host)) return r.fulfill({json: u.pathname === "/api/me" ? me(S, metric, !S.off) : u.pathname === "/api/founding" ? {left: 48, max: 100, members: 52} : {}}); return r.abort(); });
    const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 47, bottom: 34, left: 0, right: 0}}).catch(() => {});
    await p.goto(O + "/"); await p.waitForSelector(".tdy.t6", {timeout: 20000}); await p.waitForTimeout(1500); await shutAll(p); if (pic) await p.waitForTimeout(3000);
    const snap = async k => { if (!pic) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name.replace(/[ ,:]+/g, "-") + "-" + k + "-" + th + ".png")}); };
    const look = sel => p.evaluate(sel => { const W = innerWidth, s = document.querySelector(sel); if (!s) return {txt: "", gone: true}; const vis = [...s.querySelectorAll("*")].filter(e => !e.closest("svg") && e.offsetParent);
      return {txt: s.innerText, over: vis.filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName), out: vis.filter(e => e.getBoundingClientRect().right > W + 1 || e.getBoundingClientRect().left < -1).map(e => e.className || e.tagName), side: document.documentElement.scrollWidth > W + 1}; }, sel);
    const clean = v => !v.gone && !v.over.length && !v.out.length && !v.side && !/NaN|undefined|null|Infinity/.test(v.txt), why = v => JSON.stringify([v.gone, v.over, v.out, v.side]);
    await p.click('#tabbar [data-tab="training"]'); await p.waitForTimeout(900);
    const card = '.pc[data-scr="p-load"]'; let v = await look(card); t(clean(v), tag + ": the Training time card fits " + why(v));
    t(/VO2 max/.test(v.txt) === !(S.off || S.none), tag + ": one VO2 max line only when there is an estimate"); await p.evaluate(s => document.querySelector(s).scrollIntoView({block: "center"}), card); await p.waitForTimeout(400); await snap("1-progress");
    await p.click(card); await p.waitForTimeout(800); await p.evaluate(() => { const e = document.querySelector(".vo2"); if (e) scrollBy(0, e.getBoundingClientRect().top - 120); }); await p.waitForTimeout(400); await snap("2-vo2");
    const all = await p.evaluate(() => document.querySelector("#app").innerText);
    if (S.off) t(!/VO2/.test(all) && !/effort \d+\/10/.test(all), tag + ": the Training load screen reads as it did");
    else { if (!S.none){ await p.click(".vo2 summary"); await p.waitForTimeout(300); v = await look(".vo2"); t(clean(v) && /not a lab test/.test(v.txt), tag + ": what it means opens and fits " + why(v)); await snap("2b-means"); await p.click(".vo2 summary"); await p.waitForTimeout(200); } v = await look(".vo2"); t(clean(v), tag + ": VO2 max fits " + why(v)); t(S.has.test(v.txt), tag + ": says " + S.has + " in " + v.txt); if (S.no) t(!S.no.test(v.txt), tag + ": doesn't say " + S.no); t(!!(await p.$(".vo2-b")) === (!S.none && S.p.sex !== "x"), tag + ": the scale only with people to compare"); t(S.none ? !(await p.$(".vo2-n")) : +(await p.$eval(".vo2-n", e => e.textContent)) > 15, tag + ": a number only when there is one"); if (S.hr) t(/effort \d+\/10/.test(all), tag + ": this week's list shows effort"); }
    const load = await p.evaluate(() => { const r = [...document.querySelectorAll('.fl [data-act="actgo"]')].find(e => /Morning run|race/.test(e.innerText)); if (!r) return null; const n = r.querySelector(".fc").textContent; r.click(); return n; });
    t(load != null, tag + ": a run to open"); await p.waitForSelector(".asum"); await p.waitForTimeout(800); v = await look(".asum"); t(clean(v), tag + ": the workout's summary fits " + why(v));
    if (S.off) t(/Effort \d+\/10 \(/.test(v.txt) && !(await p.$(".eff")), tag + ": the effort sentence is unchanged");
    else { t(await p.$$eval(".eff u.on", e => e.length) === +(await p.$eval(".eff em", e => e.textContent.split(" ")[0])), tag + ": the bar matches the number"); t(!/Training load \d/.test(v.txt), tag + ": one score, not two");
      if (S.hr){ await p.evaluate(() => { const d = document.querySelector("details.adx"); if (d) d.open = true; }); const l = await p.evaluate(() => { const r = [...document.querySelectorAll("details.adx .svb-kv")].find(e => /Training load/.test(e.textContent)); return r ? r.querySelector("em").textContent : null; }); t(l === load, tag + ": the same load here and on the Training load screen (" + l + ", " + load + ")"); await p.evaluate(() => { document.querySelector("details.adx").open = false; }); }
      else t(/Typical for this kind of workout/.test(v.txt), tag + ": says when it's only typical"); }
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await snap("3-workout"); await p.evaluate(() => document.querySelector(".asum").scrollIntoView({block: "center"})); await p.waitForTimeout(400); await snap("4-effort");
  } catch (e){ t(false, tag + ": " + e.message.split("\n")[0]); } finally { await ctx.close(); }
}
const jobs = []; for (const k of Object.keys(SC)) for (const th of ["dark", "light"]) jobs.push([k, 393, th]);
for (const k of ["woman 45, watch", "man 24, 5K", "no heart rate"]) for (const w of [320, 430]) for (const big of [false, true]) jobs.push([k, w, "dark", big]);
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await run(...jobs.shift()); }));
await b.close(); srv.close(); console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " effort and VO2 max checks passed"); process.exit(bad ? 1 : 0);
