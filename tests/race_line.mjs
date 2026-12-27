// The line over the Today title and the race page (Dec 21, 2026, Boss picked C). Mocks the API (test members only):
//   - with a race: its name and days left; a tap opens the race page (days, week, goal, race pace, block chart, race fueling)
//   - no race: the plan week, and a tap opens Plan; race day reads "today"; a long race name shows its distance on the line
//   - the tap target is 44 tall and the line adds no height; nothing runs off at 320 or at the largest text; a name can't inject HTML
// Run: node tests/race_line.mjs   (SHOTS=<dir> saves 393 pictures, dark and light)
import {wxShape} from "./wx_mock.mjs";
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
  race: {p: race(83), line: "River City Half · 83 days"},
  "long name": {p: race(83, {raceName: "Rock and Roll Washington DC Half Marathon"}), line: "Half marathon · 83 days", full: "Rock and Roll Washington DC Half Marathon"},
  "html name": {p: race(83, {raceName: "<img src=x>"}), line: "<img src=x> · 83 days", full: "<img src=x>"},
  "no goal time": {p: race(83, {goalSec: undefined}), line: "River City Half · 83 days", stat: "Predicted"},
  "50K": {p: race(83, {goal: "50k", raceName: "Pine Ridge 50K", goalSec: undefined}), line: "Pine Ridge 50K · 83 days", stat: "Predicted"},
  tomorrow: {p: race(1), line: "River City Half · 1 day"},
  "race day": {p: race(0), line: "River City Half · today"},
  triathlon: {p: race(83, {goal: "tri_oly", raceName: "Lake Tri", goalSec: undefined}), line: "Lake Tri · 83 days", noPace: true, raw: 1},
  "no race": {p: {...base, goal: "fitness"}, line: /^Week 4 · [A-Z][a-z]+$/, plan: 1},
  lifting: {p: {...HP.frProfile({kind: "lift", body: "gain", days: [0, 2, 4]}, base.start), start: base.start, built: base.start, name: "Lee"}, line: /^Week 4 · [A-Z][a-z]+$/, plan: 1},
};
const RK = Object.keys(HP.RACES || {}).find(k => HP.RACES[k].kind === "tri"); if (RK) SC.triathlon.p.goal = RK; else delete SC.triathlon;
const acts = p => { const pl = HP.buildPlan(p), o = []; for (let k = 1; k <= 21; k++){ const d = add(TODAY, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => { const l = s.type === "lift"; if (l || s.mi) o.push({id: "a" + d + i, date: d, type: l ? "strength" : "run", name: l ? "Strength" : "Morning run", mi: l ? 0 : s.mi, minutes: l ? 45 : Math.round(s.mi * 10.2), avg_hr: 135, source: "garmin"}); }); } return o; };
const done = p => { const pl = HP.buildPlan(p), o = []; for (let k = 1; k <= 21; k++){ const d = add(TODAY, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => o.push(d + "-" + i)); } return o; };
const health = [...Array(15)].map((_, i) => ({date: add(TODAY, i - 14), sleep_h: 7.4, rhr: 52, hrv: i === 14 ? 70 : 62, steps: 7000 + i * 90, source: "garmin"}));
const T = [...Array(72)].map((_, h) => 40 + (h % 24 > 12 && h % 24 < 18 ? 6 : 0)), z = v => T.map(() => v);
const FC = {current: {temperature_2m: 42, apparent_temperature: 42, dew_point_2m: 30, weather_code: 0}, daily: {temperature_2m_min: [34], temperature_2m_max: [48]}, hourly: {time: T.map((_, h) => add(TODAY, Math.floor(h / 24)) + "T" + String(h % 24).padStart(2, "0") + ":00"), temperature_2m: T, apparent_temperature: T, dew_point_2m: z(30), precipitation_probability: z(0), weather_code: z(0), wind_speed_10m: z(4)}};
const me = (p, metric) => ({user: {id: "u1", name: "Alex Test", email: "u1@t.test", created: base.start + "T06:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: p, activities: acts(p), done: done(p), lifts: [], features: {ask: true}, coach: true,
  ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: true}, health, food: [], devices: [], push: {key: "", devices: 0},
  settings: {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "17:00", lat: 40.7, lon: -74, place: "Test City", ...(metric ? {units_pref: "metric"} : {})}});
const b = await chromium.launch();
const shutAll = async p => { for (let i = 0; i < 5; i++){ if (!await p.evaluate(() => { const k = document.querySelector(".back:not(.out):not([data-gone])"); if (!k) return false; const x = k.querySelector('[data-act="close"],[aria-label="Close"],.x'); x ? x.click() : k.click(); return true; })) return; await p.waitForTimeout(500); } };
async function run(name, w, th, big, metric){
  const S = SC[name], tag = name + " " + w + " " + th + (big ? " large text" : "") + (metric ? " km" : ""), pic = SHOTS && w === 393 && !big && !metric;
  const ctx = await b.newContext({viewport: {width: w, height: 852}, deviceScaleFactor: pic ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: th, timezoneId: "America/New_York", locale: "en-US"}), p = await ctx.newPage();
  try {
    await ctx.clock.setFixedTime(new Date(TODAY + "T14:00:00Z")); p.on("pageerror", e => t(false, tag + ": page error " + e.message));
    await ctx.addInitScript(([th, css, big]) => { const s = localStorage; s.setItem("hp-token", "t"); s.setItem("hy-nask", String(Date.now())); s.setItem("hy-ftour", "1"); s.setItem("hy-nonew", "1"); s.setItem("hy-new", "9999"); s.setItem("hy-theme", th);
      document.addEventListener("DOMContentLoaded", () => { const e = document.createElement("style"); e.textContent = css + (big ? "html{font-size:175%!important}" : ""); document.head.appendChild(e); }); }, [th, FONT, big]);
    await p.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === O) return r.continue(); if (u.pathname === "/api/weather") return r.fulfill({json: wxShape(FC)});
      if (/workers\.dev$|^api\./.test(u.host)) return r.fulfill({json: u.pathname === "/api/me" ? me(S.p, metric) : u.pathname === "/api/founding" ? {left: 48, max: 100, members: 52} : {}}); return r.abort(); });
    const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 47, bottom: 34, left: 0, right: 0}}).catch(() => {});
    await p.goto(O + "/"); await p.waitForSelector(".tdy.t6", {timeout: 20000}); await p.waitForTimeout(1500); await shutAll(p); if (pic) await p.waitForTimeout(3500);
    const snap = async k => { if (!pic) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name.replace(/ /g, "-") + "-" + k + "-" + th + ".png")}); };
    await snap("today");
    const v = await p.evaluate(() => { const e = document.querySelector(".t6ln"), h = document.querySelector(".t6head"), r = e && e.getBoundingClientRect(); if (!e) return {txt: ""}; const pf = document.querySelector(".t6head .pfav, .ibar .pfav").getBoundingClientRect(), s = e.querySelector("span").getBoundingClientRect();
      return {txt: e.querySelector("span").textContent, h: r.height, hit: r.right > pf.left && s.bottom > pf.top && s.top < pf.bottom, tall: h.getBoundingClientRect().height, side: document.documentElement.scrollWidth > innerWidth + 1, img: !!h.querySelector("img[src=x]"), tap: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest(".t6ln") === e}; });
    t(S.line instanceof RegExp ? S.line.test(v.txt) : v.txt === S.line, tag + ": the line reads " + JSON.stringify(v.txt));
    t(v.h >= 44 && v.tap && !v.side && !v.hit && !v.img, tag + ": 44 tall, tappable, nothing off the edge or under the profile button " + JSON.stringify(v));
    if (w === 393 && !big) t(v.tall < 80, tag + ": the line adds no height (" + v.tall + ")");
    if (!v.txt) return;
    await p.tap(".t6ln"); await p.waitForTimeout(900); await snap("tap");
    if (S.plan){ t(await p.evaluate(() => !!document.querySelector(".pv6-wk") && !document.querySelector(".back:not(.out)")), tag + ": a tap opens this week in Plan"); return; }
    const g = await p.evaluate(() => { const s = document.querySelector(".back:not(.out) .sheet.rpg"); if (!s) return null; const over = [...s.querySelectorAll("*")].filter(e => !e.closest("svg") && e.clientWidth && !e.matches(".rghd") && e.scrollWidth > e.clientWidth + 1).map(e => e.className + ":" + e.textContent.slice(0, 30)), sr = s.getBoundingClientRect();
      return {txt: s.innerText, h2: s.querySelector("h2").textContent, over, out: [...s.querySelectorAll("b,p,button,span")].some(e => e.getBoundingClientRect().right > sr.right + 1), bars: s.querySelectorAll(".pblk-b").length, img: !!s.querySelector("img"), scroll: s.scrollHeight > s.clientHeight + 1, bottom: sr.bottom}; });
    t(!!g, tag + ": the race page opens"); if (!g) return;
    t(!g.over.length && !g.out && !g.img && !/NaN|undefined|null|Infinity/.test(g.txt), tag + ": the race page fits and has no blanks " + JSON.stringify(g.over) + g.out);
    t(g.h2 === (S.full || S.p.raceName), tag + ": full race name on the page");
    t(name === "race day" ? /Race day/.test(g.txt) : /days? to go/.test(g.txt), tag + ": countdown"); t(/Race fueling and hydration/.test(g.txt), tag + ": race fueling row");
    if (S.noPace) t(!/Race pace|\d (mi|km)\b/.test(g.txt), tag + ": no made-up pace"); else t(new RegExp(S.stat || "Goal").test(g.txt) && (metric ? /\/km/ : /\/mi/).test(g.txt), tag + ": goal and race pace");
    if (name === "race" && w === 393 && !big){ t(g.bars === 15, tag + ": one bar per week (" + g.bars + ")"); t(!g.scroll, tag + ": the page fits without scrolling");
      await p.tap('.rpg [data-act="close"]'); await p.waitForTimeout(700); t(await p.evaluate(() => !document.querySelector(".back:not(.out)")), tag + ": close works");
      await p.tap(".t6ln"); await p.waitForTimeout(700); await p.tap('[data-act="racefuel"]'); await p.waitForTimeout(900);
      t(await p.evaluate(() => /Race fueling/.test(document.querySelector("#app").innerText) && !document.querySelector(".back:not(.out)")), tag + ": race fueling opens"); }
  } catch (e){ t(false, tag + ": " + e.message.split("\n")[0]); } finally { await ctx.close(); }
}
const jobs = []; for (const k of Object.keys(SC)) for (const th of ["dark", "light"]) jobs.push([k, 393, th]);
for (const k of ["race", "long name", "no race"]) for (const w of [320, 430]) for (const big of [false, true]) jobs.push([k, w, "dark", big]);
jobs.push(["race", 393, "dark", true], ["race", 393, "dark", false, true]);
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await run(...jobs.shift()); }));
await b.close(); srv.close(); console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " race line checks passed"); process.exit(bad ? 1 : 0);
